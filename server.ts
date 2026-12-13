import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { db, generateTrackingId, seedDemoData } from './server/db.ts';
import {
  hashPassword,
  verifyPassword,
  signSessionToken,
  optionalAuth,
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  detectCircularDependencies,
  recomputeComplaintWorkflow,
  computeBottlenecks,
  logActivity,
  createNotification,
} from './server/workflow.ts';
import { analyzeComplaintWithGemini } from './server/gemini.ts';

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DEMO_AUTH_ENABLED = process.env.ENABLE_DEMO_AUTH !== 'false';

function parseJsonSafe<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function getUserSessionData(userId: string) {
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.role, u.department_id, u.phone, u.is_active,
              d.code as department_code, d.name as department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = ?`
    )
    .get(userId) as
    | {
        id: string;
        email: string;
        full_name: string;
        role: 'admin' | 'officer' | 'citizen';
        department_id: string | null;
        phone: string;
        is_active: number;
        department_code: string | null;
        department_name: string | null;
      }
    | undefined;
  return row;
}

function saveBase64Upload(
  dataUrl: string,
  originalName: string
): { filePath: string; publicUrl: string; mimeType: string; safeName: string } {
  const match = /^data:(image\/jpeg|image\/png|image\/webp|application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/.exec(
    dataUrl.trim()
  );
  if (!match) {
    throw new Error('Unsupported file format. Only JPG, PNG, WEBP, and PDF files are allowed.');
  }
  const mimeType = match[1];
  const base64Body = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length > 4 * 1024 * 1024) {
    throw new Error('Uploaded file exceeds the 4 MB limit.');
  }
  const extMap: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'application/pdf': '.pdf',
  };
  const ext = extMap[mimeType] || '.bin';
  const fileName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, fileName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload path.');
  }
  fs.writeFileSync(resolved, buffer);
  const safeName = (originalName || fileName).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  return {
    filePath: resolved,
    publicUrl: `/api/uploads/${fileName}`,
    mimeType,
    safeName,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  // =========================================================================
  // HEALTH & SAFE STATIC UPLOAD SERVING
  // =========================================================================
  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      status: 'ok',
      database: 'sqlite-persistent',
      geminiConfigured,
      demoAuthEnabled: DEMO_AUTH_ENABLED,
    });
  });

  app.get('/api/uploads/:filename', (req, res) => {
    const raw = path.basename(String(req.params.filename || ''));
    if (!/^[a-zA-Z0-9._-]+$/.test(raw)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const target = path.resolve(UPLOADS_DIR, raw);
    if (!target.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(target)) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(target);
  });

  // =========================================================================
  // AUTHENTICATION & ROLE-BASED ACCESS CONTROL
  // =========================================================================
  app.get('/api/auth/demo-accounts', (_req, res) => {
    if (!DEMO_AUTH_ENABLED) {
      res.json({ enabled: false, accounts: [] });
      return;
    }
    const accounts = db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.role, d.code as department_code, d.name as department_name
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         WHERE u.is_demo = 1 AND u.is_active = 1
         ORDER BY CASE u.role WHEN 'admin' THEN 1 WHEN 'officer' THEN 2 ELSE 3 END, d.name ASC`
      )
      .all();
    res.json({ enabled: true, accounts });
  });

  // Single-hop bootstrap endpoint: returns available perspectives + default admin session in 1 request
  app.get('/api/auth/bootstrap', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!DEMO_AUTH_ENABLED) {
      res.json({ enabled: false, accounts: [], token: null, user: null });
      return;
    }
    const queryAccounts = () =>
      db
        .prepare(
          `SELECT u.id, u.email, u.full_name, u.role, u.department_id,
                  d.code as department_code, d.name as department_name
           FROM users u
           LEFT JOIN departments d ON d.id = u.department_id
           WHERE u.is_demo = 1 AND u.is_active = 1
           ORDER BY CASE u.role WHEN 'admin' THEN 1 WHEN 'officer' THEN 2 ELSE 3 END, d.name ASC`
        )
        .all() as Array<{
        id: string;
        email: string;
        full_name: string;
        role: 'admin' | 'officer' | 'citizen';
        department_id: string | null;
        department_code: string | null;
        department_name: string | null;
      }>;

    let accounts = queryAccounts();
    if (accounts.length === 0) {
      seedDemoData(false);
      accounts = queryAccounts();
    }

    const defaultAccount = accounts.find((a) => a.role === 'admin') || accounts[0];
    if (!defaultAccount) {
      res.json({ enabled: true, accounts: [], token: null, user: null });
      return;
    }

    const token = signSessionToken({
      userId: defaultAccount.id,
      email: defaultAccount.email,
      fullName: defaultAccount.full_name,
      role: defaultAccount.role,
      departmentId: defaultAccount.department_id,
      departmentCode: defaultAccount.department_code,
      departmentName: defaultAccount.department_name,
    });

    res.json({
      enabled: true,
      accounts: accounts.map((a) => ({
        id: a.id,
        email: a.email,
        full_name: a.full_name,
        role: a.role,
        department_code: a.department_code,
        department_name: a.department_name,
      })),
      token,
      user: {
        id: defaultAccount.id,
        email: defaultAccount.email,
        fullName: defaultAccount.full_name,
        role: defaultAccount.role,
        departmentId: defaultAccount.department_id,
        departmentCode: defaultAccount.department_code,
        departmentName: defaultAccount.department_name,
      },
    });
  });

  app.post('/api/auth/demo-login', (req, res) => {
    if (!DEMO_AUTH_ENABLED) {
      res.status(403).json({ error: 'Demonstration quick-access login is disabled in this environment.' });
      return;
    }
    const { userId } = req.body as { userId?: string };
    if (!userId || typeof userId !== 'string') {
      res.status(400).json({ error: 'Demo user ID is required.' });
      return;
    }
    const row = db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.role, u.department_id, u.is_active, u.is_demo,
                d.code as department_code, d.name as department_name
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         WHERE u.id = ? AND u.is_demo = 1`
      )
      .get(userId) as
      | {
          id: string;
          email: string;
          full_name: string;
          role: 'admin' | 'officer' | 'citizen';
          department_id: string | null;
          is_active: number;
          is_demo: number;
          department_code: string | null;
          department_name: string | null;
        }
      | undefined;

    if (!row || !row.is_active) {
      res.status(404).json({ error: 'Demo account not available.' });
      return;
    }

    const token = signSessionToken({
      userId: row.id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      departmentId: row.department_id,
      departmentCode: row.department_code,
      departmentName: row.department_name,
    });

    res.json({
      token,
      user: {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        role: row.role,
        departmentId: row.department_id,
        departmentCode: row.department_code,
        departmentName: row.department_name,
      },
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const row = db
      .prepare(
        `SELECT u.id, u.email, u.password_hash, u.full_name, u.role, u.department_id, u.is_active,
                d.code as department_code, d.name as department_name
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         WHERE LOWER(u.email) = ?`
      )
      .get(cleanEmail) as
      | {
          id: string;
          email: string;
          password_hash: string;
          full_name: string;
          role: 'admin' | 'officer' | 'citizen';
          department_id: string | null;
          is_active: number;
          department_code: string | null;
          department_name: string | null;
        }
      | undefined;

    if (!row || !row.is_active || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signSessionToken({
      userId: row.id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      departmentId: row.department_id,
      departmentCode: row.department_code,
      departmentName: row.department_name,
    });

    res.json({
      token,
      user: {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        role: row.role,
        departmentId: row.department_id,
        departmentCode: row.department_code,
        departmentName: row.department_name,
      },
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const { fullName, email, password, phone } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      phone?: string;
    };
    if (!fullName || !email || !password) {
      res.status(400).json({ error: 'Full name, email, and password are required.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const id = `user-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    // Self-registration is strictly scoped to the citizen role
    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, role, department_id, phone, is_active, is_demo, created_at)
       VALUES (?, ?, ?, ?, 'citizen', NULL, ?, 1, 0, ?)`
    ).run(id, cleanEmail, hashPassword(password), fullName.trim().slice(0, 120), (phone || '').trim().slice(0, 30), now);

    const token = signSessionToken({
      userId: id,
      email: cleanEmail,
      fullName: fullName.trim().slice(0, 120),
      role: 'citizen',
      departmentId: null,
      departmentCode: null,
      departmentName: null,
    });

    res.status(201).json({
      token,
      user: {
        id,
        email: cleanEmail,
        fullName: fullName.trim().slice(0, 120),
        role: 'citizen',
        departmentId: null,
        departmentCode: null,
        departmentName: null,
      },
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const u = getUserSessionData(req.user!.userId);
    if (!u || !u.is_active) {
      res.status(401).json({ error: 'Account inactive or not found.' });
      return;
    }
    res.json({
      user: {
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: u.role,
        departmentId: u.department_id,
        departmentCode: u.department_code,
        departmentName: u.department_name,
        phone: u.phone,
      },
    });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const { fullName, phone, newPassword } = req.body as {
      fullName?: string;
      phone?: string;
      newPassword?: string;
    };
    const userId = req.user!.userId;
    if (fullName && fullName.trim().length >= 2) {
      db.prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?').run(
        fullName.trim().slice(0, 120),
        (phone || '').trim().slice(0, 30),
        userId
      );
    }
    if (newPassword) {
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), userId);
    }
    const updated = getUserSessionData(userId);
    res.json({
      user: updated
        ? {
            id: updated.id,
            email: updated.email,
            fullName: updated.full_name,
            role: updated.role,
            departmentId: updated.department_id,
            departmentCode: updated.department_code,
            departmentName: updated.department_name,
            phone: updated.phone,
          }
        : null,
    });
  });

  // =========================================================================
  // SAFE GEOCODING PROXY (OPENSTREETMAP NOMINATIM — FIXED HOST, NO SSRF)
  // =========================================================================
  app.get('/api/geocode', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 3 || q.length > 200) {
      res.status(400).json({ error: 'Location query must be between 3 and 200 characters.' });
      return;
    }
    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('q', q);
      url.searchParams.set('format', 'json');
      url.searchParams.set('limit', '1');
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const response = await fetch(url.toString(), {
        headers: { 'User-Agent': 'CoordiAI-CivicPlatform/1.0' },
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (!response.ok) {
        res.json({ verified: false, latitude: null, longitude: null, displayName: q });
        return;
      }
      const results = (await response.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      if (results.length > 0) {
        res.json({
          verified: true,
          latitude: Number(results[0].lat),
          longitude: Number(results[0].lon),
          displayName: results[0].display_name,
        });
      } else {
        res.json({ verified: false, latitude: null, longitude: null, displayName: q });
      }
    } catch {
      res.json({ verified: false, latitude: null, longitude: null, displayName: q });
    }
  });

  // =========================================================================
  // PUBLIC SUMMARY & TRACKING ENDPOINTS
  // =========================================================================
  app.get('/api/public/stats', (_req, res) => {
    const totals = db
      .prepare(
        `SELECT
           COUNT(*) as total_complaints,
           SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END) as resolved_complaints,
           SUM(CASE WHEN status NOT IN ('Resolved', 'Rejected') THEN 1 ELSE 0 END) as active_complaints
         FROM complaints`
      )
      .get() as { total_complaints: number; resolved_complaints: number; active_complaints: number };
    const deptCount = (db.prepare('SELECT COUNT(*) as cnt FROM departments').get() as { cnt: number }).cnt;
    const depCount = (db.prepare('SELECT COUNT(*) as cnt FROM task_dependencies').get() as { cnt: number }).cnt;
    const sampleTrackIds = db
      .prepare(
        `SELECT tracking_id, title, status, urgency, is_demo
         FROM complaints
         ORDER BY created_at DESC
         LIMIT 6`
      )
      .all();
    res.json({
      totalComplaints: totals.total_complaints || 0,
      resolvedComplaints: totals.resolved_complaints || 0,
      activeComplaints: totals.active_complaints || 0,
      totalDepartments: deptCount,
      trackedDependencies: depCount,
      recentTrackingIds: sampleTrackIds,
    });
  });

  app.get('/api/track/:trackingId', (req, res) => {
    const trackingId = String(req.params.trackingId || '').trim().toUpperCase();
    if (!trackingId) {
      res.status(400).json({ error: 'Tracking ID is required.' });
      return;
    }
    const complaint = db
      .prepare(
        `SELECT id, tracking_id, title, description, location, latitude, longitude, location_verified,
                category, urgency, status, detected_language, is_demo, created_at, updated_at, resolved_at
         FROM complaints
         WHERE UPPER(tracking_id) = ?`
      )
      .get(trackingId) as Record<string, unknown> | undefined;

    if (!complaint) {
      res.status(404).json({ error: `No complaint found matching Tracking ID "${trackingId}".` });
      return;
    }

    // Only expose safe public task progress (NEVER private internal progress_notes!)
    const tasks = db
      .prepare(
        `SELECT t.id, t.sequence_order, t.title, t.priority, t.status, t.deadline, t.started_at, t.completed_at,
                d.name as department_name, d.code as department_code
         FROM tasks t
         JOIN departments d ON d.id = t.department_id
         WHERE t.complaint_id = ?
         ORDER BY t.sequence_order ASC`
      )
      .all(complaint.id as string) as Array<Record<string, unknown>>;

    const dependencies = db
      .prepare('SELECT task_id, depends_on_task_id, reason FROM task_dependencies WHERE complaint_id = ?')
      .all(complaint.id as string);

    // Strictly filter activity logs to is_public = 1 so private departmental notes are NEVER exposed to citizens!
    const publicActivities = db
      .prepare(
        `SELECT id, actor_role, action, details, created_at
         FROM activity_logs
         WHERE complaint_id = ? AND is_public = 1
         ORDER BY created_at DESC`
      )
      .all(complaint.id as string);

    const assignedDepartments = Array.from(
      new Map(
        tasks.map((t) => [
          t.department_code as string,
          { code: t.department_code, name: t.department_name },
        ])
      ).values()
    );

    const completedCount = tasks.filter((t) => t.status === 'Completed').length;
    const progressPercent = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;
    const latestDeadline = tasks.reduce<string | null>((acc, t) => {
      const dl = String(t.deadline || '');
      if (!dl) return acc;
      if (!acc || new Date(dl).getTime() > new Date(acc).getTime()) return dl;
      return acc;
    }, null);

    res.json({
      complaint,
      assignedDepartments,
      tasks,
      dependencies,
      publicActivities,
      progress: {
        completedTasks: completedCount,
        totalTasks: tasks.length,
        percent: progressPercent,
        estimatedCompletion: latestDeadline,
      },
    });
  });

  // =========================================================================
  // CITIZEN COMPLAINT SUBMISSION + REAL GEMINI AI ANALYSIS
  // =========================================================================
  app.post('/api/complaints', optionalAuth, async (req: AuthenticatedRequest, res) => {
    const {
      citizenName,
      contactNumber,
      title,
      description,
      location,
      latitude,
      longitude,
      locationVerified,
      category,
      urgency,
      imageDataUrl,
      imageFileName,
    } = req.body as {
      citizenName?: string;
      contactNumber?: string;
      title?: string;
      description?: string;
      location?: string;
      latitude?: number | null;
      longitude?: number | null;
      locationVerified?: boolean;
      category?: string;
      urgency?: string;
      imageDataUrl?: string;
      imageFileName?: string;
    };

    if (!citizenName?.trim() || !contactNumber?.trim() || !title?.trim() || !description?.trim() || !location?.trim()) {
      res.status(400).json({
        error: 'Full name, contact number, complaint title, detailed description, and location are required.',
      });
      return;
    }

    const validCategories = [
      'Water Supply',
      'Road Maintenance',
      'Drainage',
      'Electricity',
      'Sanitation',
      'Public Safety',
      'Other',
    ];
    const safeCategory = validCategories.includes(category || '') ? category! : 'Other';
    const validUrgencies = ['Low', 'Medium', 'High', 'Critical'];
    const safeUrgency = (validUrgencies.includes(urgency || '') ? urgency : 'Medium') as
      | 'Low'
      | 'Medium'
      | 'High'
      | 'Critical';

    let savedUpload: ReturnType<typeof saveBase64Upload> | null = null;
    if (imageDataUrl) {
      try {
        savedUpload = saveBase64Upload(imageDataUrl, imageFileName || 'complaint-photo.jpg');
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid image upload.' });
        return;
      }
    }

    // Attempt server-side geocoding if coordinates were not explicitly pinned
    let finalLat = typeof latitude === 'number' && Number.isFinite(latitude) ? latitude : null;
    let finalLng = typeof longitude === 'number' && Number.isFinite(longitude) ? longitude : null;
    let finalVerified = Boolean(locationVerified && finalLat !== null && finalLng !== null);

    if (finalLat === null || finalLng === null) {
      try {
        const geoUrl = new URL('https://nominatim.openstreetmap.org/search');
        geoUrl.searchParams.set('q', location.trim());
        geoUrl.searchParams.set('format', 'json');
        geoUrl.searchParams.set('limit', '1');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const geoRes = await fetch(geoUrl.toString(), {
          headers: { 'User-Agent': 'CoordiAI-CivicPlatform/1.0' },
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (geoRes.ok) {
          const arr = (await geoRes.json()) as Array<{ lat: string; lon: string }>;
          if (arr.length > 0) {
            finalLat = Number(arr[0].lat);
            finalLng = Number(arr[0].lon);
            finalVerified = true;
          }
        }
      } catch {
        // Leave unverified gracefully
      }
    }

    const complaintId = `cmp-${crypto.randomUUID().slice(0, 10)}`;
    const trackingId = generateTrackingId();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO complaints (
        id, tracking_id, citizen_id, citizen_name, contact_number, title, description,
        location, latitude, longitude, location_verified, category, urgency, status,
        detected_language, is_demo, created_at, updated_at, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', 'English', 0, ?, ?, NULL)`
    ).run(
      complaintId,
      trackingId,
      req.user?.userId ?? null,
      citizenName.trim().slice(0, 120),
      contactNumber.trim().slice(0, 32),
      title.trim().slice(0, 200),
      description.trim().slice(0, 3000),
      location.trim().slice(0, 240),
      finalLat,
      finalLng,
      finalVerified ? 1 : 0,
      safeCategory,
      safeUrgency,
      now,
      now
    );

    if (savedUpload) {
      db.prepare(
        `INSERT INTO complaint_attachments (id, complaint_id, task_id, uploaded_by, file_name, mime_type, file_path, attachment_type, created_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, 'complaint_photo', ?)`
      ).run(
        `att-${crypto.randomUUID().slice(0, 10)}`,
        complaintId,
        req.user?.userId ?? null,
        savedUpload.safeName,
        savedUpload.mimeType,
        savedUpload.publicUrl,
        now
      );
    }

    logActivity({
      complaintId,
      userId: req.user?.userId ?? null,
      actorName: citizenName.trim(),
      actorRole: 'citizen',
      action: 'Complaint Submitted',
      details: `New public complaint ${trackingId} submitted for location "${location.trim()}".`,
      isPublic: true,
    });

    // Trigger real Gemini AI analysis on the server
    let aiAnalysis: Record<string, unknown> | null = null;
    let aiError: string | null = null;

    try {
      const analysis = await analyzeComplaintWithGemini({
        title: title.trim(),
        description: description.trim(),
        location: location.trim(),
        category: safeCategory,
        urgency: safeUrgency,
        imagePath: savedUpload?.filePath ?? null,
        imageMimeType: savedUpload?.mimeType ?? null,
      });

      const analysisId = `ai-${crypto.randomUUID().slice(0, 10)}`;
      const nextStatus = analysis.requires_manual_review ? 'Pending Review' : 'AI Analyzed';

      db.prepare(
        `INSERT INTO ai_analyses (
          id, complaint_id, complaint_summary, detected_language, primary_category, urgency, location,
          affected_infrastructure_json, recommended_departments_json, department_reasons_json,
          recommended_tasks_json, dependencies_json, suggested_deadlines_json, confidence,
          requires_manual_review, validation_notes_json, approval_status, reviewed_by, reviewed_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, ?)`
      ).run(
        analysisId,
        complaintId,
        analysis.complaint_summary,
        analysis.detected_language,
        analysis.primary_category,
        analysis.urgency,
        analysis.location,
        JSON.stringify(analysis.affected_infrastructure),
        JSON.stringify(analysis.recommended_departments),
        JSON.stringify(analysis.department_reasons),
        JSON.stringify(analysis.recommended_tasks),
        JSON.stringify(analysis.dependencies),
        JSON.stringify(analysis.suggested_deadlines),
        analysis.confidence,
        analysis.requires_manual_review ? 1 : 0,
        JSON.stringify(analysis.validation_notes),
        new Date().toISOString()
      );

      db.prepare(
        'UPDATE complaints SET status = ?, detected_language = ?, urgency = ?, updated_at = ? WHERE id = ?'
      ).run(nextStatus, analysis.detected_language, analysis.urgency, new Date().toISOString(), complaintId);

      logActivity({
        complaintId,
        actorName: 'CoordiAI Intelligence',
        actorRole: 'system',
        action: 'AI Analysis Completed',
        details: `Gemini analyzed ${trackingId} (${analysis.detected_language}, ${Math.round(analysis.confidence * 100)}% confidence) and recommended ${analysis.recommended_departments.join(', ')}. Pending administrator approval.`,
        isPublic: true,
      });

      createNotification({
        targetRole: 'admin',
        complaintId,
        severity: analysis.requires_manual_review ? 'warning' : 'info',
        title: analysis.requires_manual_review
          ? 'Manual Review Requested for New Complaint'
          : 'New AI Workflow Ready for Approval',
        message: `${trackingId}: "${title.trim()}" analyzed (${Math.round(analysis.confidence * 100)}% confidence). Recommended departments: ${analysis.recommended_departments.join(', ')}.`,
      });

      aiAnalysis = { id: analysisId, ...analysis, approval_status: 'pending' };
    } catch (err) {
      aiError = err instanceof Error ? err.message : 'Gemini AI analysis failed.';
      db.prepare('UPDATE complaints SET status = ?, updated_at = ? WHERE id = ?').run(
        'Pending Review',
        new Date().toISOString(),
        complaintId
      );
      createNotification({
        targetRole: 'admin',
        complaintId,
        severity: 'warning',
        title: 'Complaint Requires Manual AI Retry / Review',
        message: `${trackingId} was saved, but automatic Gemini analysis encountered an error: ${aiError}`,
      });
    }

    res.status(201).json({
      complaint: {
        id: complaintId,
        tracking_id: trackingId,
        title: title.trim(),
        location: location.trim(),
        location_verified: finalVerified,
        status: aiAnalysis ? (aiAnalysis.requires_manual_review ? 'Pending Review' : 'AI Analyzed') : 'Pending Review',
      },
      aiAnalysis,
      aiError,
    });
  });

  // =========================================================================
  // COMPLAINTS LIST & DETAILS (ROLE-SCOPED)
  // =========================================================================
  app.get('/api/complaints', requireAuth, (req: AuthenticatedRequest, res) => {
    const role = req.user!.role;
    const status = String(req.query.status || '').trim();
    const urgency = String(req.query.urgency || '').trim();
    const category = String(req.query.category || '').trim();
    const demoFilter = String(req.query.dataset || 'all');
    const search = String(req.query.search || '').trim().toLowerCase();

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (role === 'citizen') {
      conditions.push('c.citizen_id = ?');
      params.push(req.user!.userId);
    } else if (role === 'officer') {
      conditions.push('EXISTS (SELECT 1 FROM tasks t WHERE t.complaint_id = c.id AND t.department_id = ?)');
      params.push(req.user!.departmentId || '');
    }

    if (status && status !== 'all') {
      conditions.push('c.status = ?');
      params.push(status);
    }
    if (urgency && urgency !== 'all') {
      conditions.push('c.urgency = ?');
      params.push(urgency);
    }
    if (category && category !== 'all') {
      conditions.push('c.category = ?');
      params.push(category);
    }
    if (demoFilter === 'live') {
      conditions.push('c.is_demo = 0');
    } else if (demoFilter === 'demo') {
      conditions.push('c.is_demo = 1');
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT c.*,
                a.confidence as ai_confidence,
                a.approval_status as ai_approval_status,
                a.requires_manual_review as ai_manual_review,
                (SELECT COUNT(*) FROM tasks t WHERE t.complaint_id = c.id) as total_tasks,
                (SELECT COUNT(*) FROM tasks t WHERE t.complaint_id = c.id AND t.status = 'Completed') as completed_tasks,
                (SELECT COUNT(*) FROM tasks t WHERE t.complaint_id = c.id AND t.status = 'Blocked') as blocked_tasks,
                (SELECT COUNT(*) FROM tasks t WHERE t.complaint_id = c.id AND t.status != 'Completed' AND t.deadline < ?) as overdue_tasks
         FROM complaints c
         LEFT JOIN ai_analyses a ON a.complaint_id = c.id
         ${where}
         ORDER BY c.created_at DESC`
      )
      .all(new Date().toISOString(), ...params) as Array<Record<string, unknown>>;

    const filtered = search
      ? rows.filter(
          (r) =>
            String(r.tracking_id).toLowerCase().includes(search) ||
            String(r.title).toLowerCase().includes(search) ||
            String(r.location).toLowerCase().includes(search) ||
            String(r.citizen_name).toLowerCase().includes(search)
        )
      : rows;

    res.json({ complaints: filtered });
  });

  app.get('/api/complaints/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const complaintId = String(req.params.id);
    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(complaintId) as
      | Record<string, unknown>
      | undefined;

    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    // Strict RBAC check
    if (req.user!.role === 'citizen' && complaint.citizen_id !== req.user!.userId) {
      res.status(403).json({ error: 'Access denied. Citizens can only view their own complaints or use public tracking.' });
      return;
    }
    if (req.user!.role === 'officer') {
      const assigned = db
        .prepare('SELECT 1 FROM tasks WHERE complaint_id = ? AND department_id = ?')
        .get(complaintId, req.user!.departmentId || '');
      if (!assigned) {
        res.status(403).json({ error: 'Access denied. This complaint is not assigned to your department.' });
        return;
      }
    }

    const aiRow = db.prepare('SELECT * FROM ai_analyses WHERE complaint_id = ?').get(complaintId) as
      | Record<string, unknown>
      | undefined;

    const aiAnalysis = aiRow
      ? {
          id: aiRow.id,
          complaint_id: aiRow.complaint_id,
          complaint_summary: aiRow.complaint_summary,
          detected_language: aiRow.detected_language,
          primary_category: aiRow.primary_category,
          urgency: aiRow.urgency,
          location: aiRow.location,
          affected_infrastructure: parseJsonSafe<string[]>(aiRow.affected_infrastructure_json as string, []),
          recommended_departments: parseJsonSafe<string[]>(aiRow.recommended_departments_json as string, []),
          department_reasons: parseJsonSafe(aiRow.department_reasons_json as string, []),
          recommended_tasks: parseJsonSafe(aiRow.recommended_tasks_json as string, []),
          dependencies: parseJsonSafe(aiRow.dependencies_json as string, []),
          suggested_deadlines: parseJsonSafe(aiRow.suggested_deadlines_json as string, []),
          confidence: aiRow.confidence,
          requires_manual_review: Boolean(aiRow.requires_manual_review),
          validation_notes: parseJsonSafe<string[]>(aiRow.validation_notes_json as string, []),
          approval_status: aiRow.approval_status,
          reviewed_by: aiRow.reviewed_by,
          reviewed_at: aiRow.reviewed_at,
          created_at: aiRow.created_at,
        }
      : null;

    const tasks = db
      .prepare(
        `SELECT t.*, d.name as department_name, d.code as department_code, u.full_name as officer_name
         FROM tasks t
         JOIN departments d ON d.id = t.department_id
         LEFT JOIN users u ON u.id = t.assigned_officer_id
         WHERE t.complaint_id = ?
         ORDER BY t.sequence_order ASC, t.created_at ASC`
      )
      .all(complaintId);

    const dependencies = db
      .prepare('SELECT * FROM task_dependencies WHERE complaint_id = ?')
      .all(complaintId);

    const logs =
      req.user!.role === 'citizen'
        ? db
            .prepare('SELECT * FROM activity_logs WHERE complaint_id = ? AND is_public = 1 ORDER BY created_at DESC')
            .all(complaintId)
        : db.prepare('SELECT * FROM activity_logs WHERE complaint_id = ? ORDER BY created_at DESC').all(complaintId);

    const attachments = db
      .prepare('SELECT * FROM complaint_attachments WHERE complaint_id = ? ORDER BY created_at DESC')
      .all(complaintId);

    res.json({
      complaint,
      aiAnalysis,
      tasks,
      dependencies,
      activityLogs: logs,
      attachments,
    });
  });

  // Admin: Re-run Gemini AI Analysis on a complaint
  app.post('/api/complaints/:id/analyze', requireAuth, requireRole('admin'), async (req: AuthenticatedRequest, res) => {
    const complaintId = String(req.params.id);
    const complaint = db.prepare('SELECT * FROM complaints WHERE id = ?').get(complaintId) as
      | {
          id: string;
          tracking_id: string;
          title: string;
          description: string;
          location: string;
          category: string;
          urgency: string;
        }
      | undefined;

    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const photo = db
      .prepare(
        `SELECT file_path, mime_type FROM complaint_attachments
         WHERE complaint_id = ? AND attachment_type = 'complaint_photo'
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(complaintId) as { file_path: string; mime_type: string } | undefined;

    let diskPath: string | null = null;
    if (photo?.file_path?.startsWith('/api/uploads/')) {
      const candidate = path.resolve(UPLOADS_DIR, path.basename(photo.file_path));
      if (candidate.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(candidate)) {
        diskPath = candidate;
      }
    }

    try {
      const analysis = await analyzeComplaintWithGemini({
        title: complaint.title,
        description: complaint.description,
        location: complaint.location,
        category: complaint.category,
        urgency: complaint.urgency,
        imagePath: diskPath,
        imageMimeType: photo?.mime_type ?? null,
      });

      const now = new Date().toISOString();
      const existing = db.prepare('SELECT id FROM ai_analyses WHERE complaint_id = ?').get(complaintId) as
        | { id: string }
        | undefined;

      if (existing) {
        db.prepare(
          `UPDATE ai_analyses SET
            complaint_summary = ?, detected_language = ?, primary_category = ?, urgency = ?, location = ?,
            affected_infrastructure_json = ?, recommended_departments_json = ?, department_reasons_json = ?,
            recommended_tasks_json = ?, dependencies_json = ?, suggested_deadlines_json = ?, confidence = ?,
            requires_manual_review = ?, validation_notes_json = ?, approval_status = 'pending',
            reviewed_by = NULL, reviewed_at = NULL, created_at = ?
           WHERE id = ?`
        ).run(
          analysis.complaint_summary,
          analysis.detected_language,
          analysis.primary_category,
          analysis.urgency,
          analysis.location,
          JSON.stringify(analysis.affected_infrastructure),
          JSON.stringify(analysis.recommended_departments),
          JSON.stringify(analysis.department_reasons),
          JSON.stringify(analysis.recommended_tasks),
          JSON.stringify(analysis.dependencies),
          JSON.stringify(analysis.suggested_deadlines),
          analysis.confidence,
          analysis.requires_manual_review ? 1 : 0,
          JSON.stringify(analysis.validation_notes),
          now,
          existing.id
        );
      } else {
        db.prepare(
          `INSERT INTO ai_analyses (
            id, complaint_id, complaint_summary, detected_language, primary_category, urgency, location,
            affected_infrastructure_json, recommended_departments_json, department_reasons_json,
            recommended_tasks_json, dependencies_json, suggested_deadlines_json, confidence,
            requires_manual_review, validation_notes_json, approval_status, reviewed_by, reviewed_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, NULL, ?)`
        ).run(
          `ai-${crypto.randomUUID().slice(0, 10)}`,
          complaintId,
          analysis.complaint_summary,
          analysis.detected_language,
          analysis.primary_category,
          analysis.urgency,
          analysis.location,
          JSON.stringify(analysis.affected_infrastructure),
          JSON.stringify(analysis.recommended_departments),
          JSON.stringify(analysis.department_reasons),
          JSON.stringify(analysis.recommended_tasks),
          JSON.stringify(analysis.dependencies),
          JSON.stringify(analysis.suggested_deadlines),
          analysis.confidence,
          analysis.requires_manual_review ? 1 : 0,
          JSON.stringify(analysis.validation_notes),
          now
        );
      }

      db.prepare('UPDATE complaints SET status = ?, detected_language = ?, updated_at = ? WHERE id = ?').run(
        analysis.requires_manual_review ? 'Pending Review' : 'AI Analyzed',
        analysis.detected_language,
        now,
        complaintId
      );

      logActivity({
        complaintId,
        userId: req.user!.userId,
        actorName: req.user!.fullName,
        actorRole: 'admin',
        action: 'AI Re-Analysis Triggered',
        details: `Admin ran Gemini analysis (${Math.round(analysis.confidence * 100)}% confidence, departments: ${analysis.recommended_departments.join(', ')}).`,
        isPublic: false,
      });

      res.json({ analysis });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini AI analysis failed.',
      });
    }
  });

  // =========================================================================
  // ADMIN WORKFLOW APPROVAL (TURNS AI RECOMMENDATION INTO OFFICIAL DAG TASKS)
  // =========================================================================
  app.post('/api/complaints/:id/approve-workflow', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const complaintId = String(req.params.id);
    const complaint = db.prepare('SELECT id, tracking_id, title FROM complaints WHERE id = ?').get(complaintId) as
      | { id: string; tracking_id: string; title: string }
      | undefined;

    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const { tasks, dependencies, modified } = req.body as {
      tasks?: Array<{
        step_key: string;
        department_code: string;
        title: string;
        description: string;
        priority: 'Low' | 'Medium' | 'High' | 'Critical';
        deadline_hours: number;
      }>;
      dependencies?: Array<{
        task_step_key: string;
        depends_on_step_key: string;
        reason?: string;
      }>;
      modified?: boolean;
    };

    if (!Array.isArray(tasks) || tasks.length === 0) {
      res.status(400).json({ error: 'At least one departmental task is required to approve a workflow.' });
      return;
    }

    const depList = Array.isArray(dependencies) ? dependencies : [];
    const stepKeys = tasks.map((t) => t.step_key);

    // Reject circular dependencies BEFORE committing!
    const cycle = detectCircularDependencies(
      stepKeys,
      depList.map((d) => ({ taskId: d.task_step_key, dependsOnTaskId: d.depends_on_step_key }))
    );
    if (cycle.hasCycle) {
      res.status(400).json({
        error: `Circular dependency detected in workflow (${cycle.cyclePath.join(' -> ')}). Remove the loop before approving.`,
      });
      return;
    }

    const deptRows = db.prepare('SELECT id, code, name FROM departments').all() as Array<{
      id: string;
      code: string;
      name: string;
    }>;
    const deptByCode = new Map(deptRows.map((d) => [d.code.toUpperCase(), d]));

    // Validate all department codes
    for (const t of tasks) {
      if (!deptByCode.has(String(t.department_code).toUpperCase())) {
        res.status(400).json({ error: `Unknown department code: "${t.department_code}".` });
        return;
      }
    }

    const now = new Date().toISOString();
    const stepKeyToTaskId = new Map<string, string>();
    const createdTasks: Array<{ id: string; department_id: string; department_name: string; title: string }> = [];

    // Clear previous unstarted tasks only if re-approving a fresh workflow
    const existingTasksCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM tasks WHERE complaint_id = ?').get(complaintId) as { cnt: number }
    ).cnt;
    if (existingTasksCount > 0) {
      res.status(409).json({
        error: 'Tasks have already been assigned for this complaint. Use the Task or DAG editor to modify active tasks.',
      });
      return;
    }

    const insertTask = db.prepare(`
      INSERT INTO tasks (
        id, complaint_id, department_id, assigned_officer_id, sequence_order, title, description,
        priority, status, deadline, progress_notes, completion_report, evidence_url,
        started_at, completed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, '', '', '', NULL, NULL, ?, ?)
    `);

    const findOfficer = db.prepare(
      `SELECT id FROM users WHERE role = 'officer' AND department_id = ? AND is_active = 1 LIMIT 1`
    );

    tasks.forEach((t, idx) => {
      const dept = deptByCode.get(String(t.department_code).toUpperCase())!;
      const taskId = `task-${crypto.randomUUID().slice(0, 10)}`;
      stepKeyToTaskId.set(t.step_key, taskId);
      const officer = findOfficer.get(dept.id) as { id: string } | undefined;
      const hours = Math.max(1, Math.min(720, Number(t.deadline_hours) || 24));
      const deadline = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      const priority = ['Low', 'Medium', 'High', 'Critical'].includes(t.priority) ? t.priority : 'Medium';

      insertTask.run(
        taskId,
        complaintId,
        dept.id,
        officer?.id ?? null,
        idx + 1,
        t.title.trim().slice(0, 200),
        (t.description || '').trim().slice(0, 1000),
        priority,
        deadline,
        now,
        now
      );
      createdTasks.push({ id: taskId, department_id: dept.id, department_name: dept.name, title: t.title.trim() });
    });

    const insertDep = db.prepare(`
      INSERT INTO task_dependencies (id, complaint_id, task_id, depends_on_task_id, reason, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    for (const d of depList) {
      const taskId = stepKeyToTaskId.get(d.task_step_key);
      const prereqId = stepKeyToTaskId.get(d.depends_on_step_key);
      if (taskId && prereqId && taskId !== prereqId) {
        insertDep.run(
          `dep-${crypto.randomUUID().slice(0, 10)}`,
          complaintId,
          taskId,
          prereqId,
          (d.reason || 'Sequential operational prerequisite').slice(0, 300),
          now
        );
      }
    }

    // Mark AI analysis as approved
    db.prepare(
      `UPDATE ai_analyses SET approval_status = ?, reviewed_by = ?, reviewed_at = ? WHERE complaint_id = ?`
    ).run(modified ? 'modified_and_approved' : 'approved', req.user!.userId, now, complaintId);

    // Compute initial Blocked vs Pending states from real DAG dependencies
    recomputeComplaintWorkflow(complaintId, req.user!.fullName, 'admin');

    const deptNames = Array.from(new Set(createdTasks.map((t) => t.department_name)));

    logActivity({
      complaintId,
      userId: req.user!.userId,
      actorName: req.user!.fullName,
      actorRole: 'admin',
      action: modified ? 'Workflow Modified & Approved' : 'AI Workflow Approved',
      details: `Approved ${createdTasks.length} tasks across ${deptNames.join(', ')} with ${depList.length} dependency rule(s).`,
      isPublic: true,
    });

    // Notify each assigned department
    const notifiedDepts = new Set<string>();
    for (const ct of createdTasks) {
      if (notifiedDepts.has(ct.department_id)) continue;
      notifiedDepts.add(ct.department_id);
      createNotification({
        targetRole: 'officer',
        departmentId: ct.department_id,
        complaintId,
        taskId: ct.id,
        severity: 'info',
        title: `New Workflow Assigned: ${complaint.tracking_id}`,
        message: `Admin approved interdepartmental workflow for "${complaint.title}". Check your department dashboard for active and dependency-sequenced tasks.`,
      });
    }

    res.json({
      success: true,
      createdTasksCount: createdTasks.length,
      dependenciesCount: depList.length,
    });
  });

  // Admin: Reject AI Recommendation or Complaint
  app.post('/api/complaints/:id/reject', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const complaintId = String(req.params.id);
    const { reason, rejectComplaint } = req.body as { reason?: string; rejectComplaint?: boolean };
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE ai_analyses SET approval_status = 'rejected', reviewed_by = ?, reviewed_at = ? WHERE complaint_id = ?`
    ).run(req.user!.userId, now, complaintId);

    const newStatus = rejectComplaint ? 'Rejected' : 'Pending Review';
    db.prepare('UPDATE complaints SET status = ?, updated_at = ? WHERE id = ?').run(newStatus, now, complaintId);

    logActivity({
      complaintId,
      userId: req.user!.userId,
      actorName: req.user!.fullName,
      actorRole: 'admin',
      action: rejectComplaint ? 'Complaint Rejected' : 'AI Recommendation Rejected',
      details: reason?.trim() || 'Administrator requested manual workflow adjustment.',
      isPublic: Boolean(rejectComplaint),
    });

    res.json({ success: true, status: newStatus });
  });

  // Admin: Authorized Closure (ONLY allowed when all required tasks are Completed!)
  app.post('/api/complaints/:id/authorize-closure', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const complaintId = String(req.params.id);
    const { closureNotes } = req.body as { closureNotes?: string };
    const complaint = db.prepare('SELECT id, tracking_id, title, citizen_id FROM complaints WHERE id = ?').get(complaintId) as
      | { id: string; tracking_id: string; title: string; citizen_id: string | null }
      | undefined;

    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const tasks = db.prepare('SELECT id, status FROM tasks WHERE complaint_id = ?').all(complaintId) as Array<{
      id: string;
      status: string;
    }>;

    if (tasks.length === 0) {
      res.status(400).json({ error: 'Cannot close a complaint before tasks have been assigned and completed.' });
      return;
    }

    const incomplete = tasks.filter((t) => t.status !== 'Completed');
    if (incomplete.length > 0) {
      res.status(400).json({
        error: `Closure denied: ${incomplete.length} required task(s) are still incomplete.`,
      });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE complaints SET status = ?, resolved_at = ?, updated_at = ? WHERE id = ?').run(
      'Resolved',
      now,
      now,
      complaintId
    );

    logActivity({
      complaintId,
      userId: req.user!.userId,
      actorName: req.user!.fullName,
      actorRole: 'admin',
      action: 'Authorized Closure Approved',
      details:
        closureNotes?.trim() ||
        `Administrator verified all ${tasks.length} departmental tasks and marked ${complaint.tracking_id} officially Resolved.`,
      isPublic: true,
    });

    createNotification({
      userId: complaint.citizen_id,
      targetRole: 'citizen',
      complaintId,
      severity: 'info',
      title: `Complaint ${complaint.tracking_id} Resolved`,
      message: `All assigned civic departments completed their work and administrative closure has been approved for "${complaint.title}".`,
    });

    res.json({ success: true, status: 'Resolved', resolved_at: now });
  });

  // =========================================================================
  // TASKS & DEPENDENCY ENGINE ENDPOINTS
  // =========================================================================
  app.get('/api/tasks', requireAuth, requireRole('admin', 'officer'), (req: AuthenticatedRequest, res) => {
    const isOfficer = req.user!.role === 'officer';
    const status = String(req.query.status || 'all');
    const departmentId = isOfficer ? req.user!.departmentId || '' : String(req.query.departmentId || 'all');
    const demoFilter = String(req.query.dataset || 'all');

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (departmentId && departmentId !== 'all') {
      conditions.push('t.department_id = ?');
      params.push(departmentId);
    }
    if (status && status !== 'all' && status !== 'Overdue') {
      conditions.push('t.status = ?');
      params.push(status);
    }
    if (status === 'Overdue') {
      conditions.push("t.status != 'Completed' AND t.deadline < ?");
      params.push(new Date().toISOString());
    }
    if (demoFilter === 'live') {
      conditions.push('c.is_demo = 0');
    } else if (demoFilter === 'demo') {
      conditions.push('c.is_demo = 1');
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const tasks = db
      .prepare(
        `SELECT t.*, d.name as department_name, d.code as department_code,
                c.tracking_id, c.title as complaint_title, c.location as complaint_location,
                c.urgency as complaint_urgency, c.is_demo,
                u.full_name as officer_name
         FROM tasks t
         JOIN departments d ON d.id = t.department_id
         JOIN complaints c ON c.id = t.complaint_id
         LEFT JOIN users u ON u.id = t.assigned_officer_id
         ${where}
         ORDER BY
           CASE t.status WHEN 'In Progress' THEN 1 WHEN 'Accepted' THEN 2 WHEN 'Pending' THEN 3 WHEN 'Blocked' THEN 4 ELSE 5 END,
           t.deadline ASC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    // Attach prerequisite info for every task so officers see exactly what is blocking them
    const allDeps = db
      .prepare(
        `SELECT td.task_id, td.depends_on_task_id, td.reason,
                pt.title as prereq_title, pt.status as prereq_status, pd.name as prereq_department_name
         FROM task_dependencies td
         JOIN tasks pt ON pt.id = td.depends_on_task_id
         JOIN departments pd ON pd.id = pt.department_id`
      )
      .all() as Array<{
      task_id: string;
      depends_on_task_id: string;
      reason: string;
      prereq_title: string;
      prereq_status: string;
      prereq_department_name: string;
    }>;

    const prereqMap = new Map<string, typeof allDeps>();
    for (const d of allDeps) {
      const list = prereqMap.get(d.task_id) || [];
      list.push(d);
      prereqMap.set(d.task_id, list);
    }

    const nowMs = Date.now();
    const enriched = tasks.map((t) => ({
      ...t,
      is_overdue: t.status !== 'Completed' && new Date(String(t.deadline)).getTime() < nowMs,
      prerequisites: prereqMap.get(String(t.id)) || [],
    }));

    res.json({ tasks: enriched });
  });

  // Admin: Create manual task inside an existing complaint
  app.post('/api/tasks', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const { complaintId, departmentId, title, description, priority, deadline, dependsOnTaskIds } = req.body as {
      complaintId?: string;
      departmentId?: string;
      title?: string;
      description?: string;
      priority?: string;
      deadline?: string;
      dependsOnTaskIds?: string[];
    };

    if (!complaintId || !departmentId || !title?.trim()) {
      res.status(400).json({ error: 'Complaint, department, and task title are required.' });
      return;
    }

    const existingTasks = db
      .prepare('SELECT id, sequence_order FROM tasks WHERE complaint_id = ?')
      .all(complaintId) as Array<{ id: string; sequence_order: number }>;
    const maxOrder = existingTasks.reduce((m, t) => Math.max(m, t.sequence_order), 0);

    const taskId = `task-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const officer = db
      .prepare(`SELECT id FROM users WHERE role = 'officer' AND department_id = ? AND is_active = 1 LIMIT 1`)
      .get(departmentId) as { id: string } | undefined;

    const safePriority = ['Low', 'Medium', 'High', 'Critical'].includes(priority || '') ? priority! : 'Medium';
    const safeDeadline =
      deadline && !Number.isNaN(Date.parse(deadline))
        ? new Date(deadline).toISOString()
        : new Date(Date.now() + 48 * 3600 * 1000).toISOString();

    db.prepare(
      `INSERT INTO tasks (
        id, complaint_id, department_id, assigned_officer_id, sequence_order, title, description,
        priority, status, deadline, progress_notes, completion_report, evidence_url,
        started_at, completed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, '', '', '', NULL, NULL, ?, ?)`
    ).run(
      taskId,
      complaintId,
      departmentId,
      officer?.id ?? null,
      maxOrder + 1,
      title.trim().slice(0, 200),
      (description || '').trim().slice(0, 1000),
      safePriority,
      safeDeadline,
      now,
      now
    );

    if (Array.isArray(dependsOnTaskIds)) {
      const insertDep = db.prepare(
        `INSERT OR IGNORE INTO task_dependencies (id, complaint_id, task_id, depends_on_task_id, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const prereqId of dependsOnTaskIds) {
        if (prereqId && prereqId !== taskId) {
          insertDep.run(
            `dep-${crypto.randomUUID().slice(0, 10)}`,
            complaintId,
            taskId,
            prereqId,
            'Administrator assigned prerequisite',
            now
          );
        }
      }
    }

    recomputeComplaintWorkflow(complaintId, req.user!.fullName, 'admin');

    logActivity({
      complaintId,
      taskId,
      userId: req.user!.userId,
      actorName: req.user!.fullName,
      actorRole: 'admin',
      action: 'Task Assigned',
      details: `Administrator assigned task "${title.trim()}".`,
      isPublic: true,
    });

    createNotification({
      targetRole: 'officer',
      departmentId,
      complaintId,
      taskId,
      severity: 'info',
      title: 'New Task Assigned',
      message: `Your department has been assigned: "${title.trim()}".`,
    });

    res.status(201).json({ id: taskId });
  });

  // Officer & Admin: Update task progress, accept, upload evidence, complete (enforcing DAG blocking!)
  app.patch('/api/tasks/:id', requireAuth, requireRole('admin', 'officer'), (req: AuthenticatedRequest, res) => {
    const taskId = String(req.params.id);
    const task = db
      .prepare(
        `SELECT t.*, d.name as department_name, c.tracking_id
         FROM tasks t
         JOIN departments d ON d.id = t.department_id
         JOIN complaints c ON c.id = t.complaint_id
         WHERE t.id = ?`
      )
      .get(taskId) as
      | {
          id: string;
          complaint_id: string;
          department_id: string;
          department_name: string;
          tracking_id: string;
          title: string;
          status: string;
          deadline: string;
          progress_notes: string;
          completion_report: string;
          evidence_url: string;
          started_at: string | null;
        }
      | undefined;

    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    // Strict Officer scope enforcement
    if (req.user!.role === 'officer' && task.department_id !== req.user!.departmentId) {
      res.status(403).json({
        error: 'Access denied. Department officers can only update tasks assigned to their own department.',
      });
      return;
    }

    const {
      status,
      progressNotes,
      completionReport,
      evidenceDataUrl,
      evidenceFileName,
      deadline,
      priority,
      isPublicNote,
    } = req.body as {
      status?: string;
      progressNotes?: string;
      completionReport?: string;
      evidenceDataUrl?: string;
      evidenceFileName?: string;
      deadline?: string;
      priority?: string;
      isPublicNote?: boolean;
    };

    // Enforce dependency blocking server-side: a Blocked task CANNOT be accepted, started, or completed!
    if (status && status !== task.status) {
      const unfinishedPrereqs = db
        .prepare(
          `SELECT pt.id, pt.title, pd.name as department_name, pt.status
           FROM task_dependencies td
           JOIN tasks pt ON pt.id = td.depends_on_task_id
           JOIN departments pd ON pd.id = pt.department_id
           WHERE td.task_id = ? AND pt.status != 'Completed'`
        )
        .all(taskId) as Array<{ id: string; title: string; department_name: string; status: string }>;

      if (unfinishedPrereqs.length > 0 && ['Accepted', 'In Progress', 'Completed'].includes(status)) {
        res.status(409).json({
          error: `Dependency lock active: "${task.title}" cannot transition to "${status}" until prerequisite task "${unfinishedPrereqs[0].title}" (${unfinishedPrereqs[0].department_name}) is Completed.`,
          blockedBy: unfinishedPrereqs,
        });
        return;
      }
    }

    let evidenceUrl = task.evidence_url || '';
    const now = new Date().toISOString();

    if (evidenceDataUrl) {
      try {
        const uploaded = saveBase64Upload(evidenceDataUrl, evidenceFileName || 'task-evidence.jpg');
        evidenceUrl = uploaded.publicUrl;
        db.prepare(
          `INSERT INTO complaint_attachments (id, complaint_id, task_id, uploaded_by, file_name, mime_type, file_path, attachment_type, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'task_evidence', ?)`
        ).run(
          `att-${crypto.randomUUID().slice(0, 10)}`,
          task.complaint_id,
          task.id,
          req.user!.userId,
          uploaded.safeName,
          uploaded.mimeType,
          uploaded.publicUrl,
          now
        );
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid evidence file.' });
        return;
      }
    }

    const allowedStatuses = ['Pending', 'Blocked', 'Accepted', 'In Progress', 'Completed'];
    const nextStatus = status && allowedStatuses.includes(status) ? status : task.status;
    const nextStartedAt =
      task.started_at || (['Accepted', 'In Progress', 'Completed'].includes(nextStatus) ? now : null);
    const nextCompletedAt = nextStatus === 'Completed' ? now : null;
    const nextNotes = typeof progressNotes === 'string' ? progressNotes.slice(0, 2000) : task.progress_notes;
    const nextReport =
      typeof completionReport === 'string' ? completionReport.slice(0, 2000) : task.completion_report;

    // Only Admin can alter deadlines or priority
    const nextDeadline =
      req.user!.role === 'admin' && deadline && !Number.isNaN(Date.parse(deadline))
        ? new Date(deadline).toISOString()
        : task.deadline;
    const nextPriority =
      req.user!.role === 'admin' && priority && ['Low', 'Medium', 'High', 'Critical'].includes(priority)
        ? priority
        : undefined;

    if (nextPriority) {
      db.prepare(
        `UPDATE tasks SET status = ?, progress_notes = ?, completion_report = ?, evidence_url = ?,
         started_at = ?, completed_at = ?, deadline = ?, priority = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        nextStatus,
        nextNotes,
        nextReport,
        evidenceUrl,
        nextStartedAt,
        nextCompletedAt,
        nextDeadline,
        nextPriority,
        now,
        taskId
      );
    } else {
      db.prepare(
        `UPDATE tasks SET status = ?, progress_notes = ?, completion_report = ?, evidence_url = ?,
         started_at = ?, completed_at = ?, deadline = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        nextStatus,
        nextNotes,
        nextReport,
        evidenceUrl,
        nextStartedAt,
        nextCompletedAt,
        nextDeadline,
        now,
        taskId
      );
    }

    // Log update (note whether departmental progress note is internal or public milestone)
    const statusChanged = nextStatus !== task.status;
    logActivity({
      complaintId: task.complaint_id,
      taskId: task.id,
      userId: req.user!.userId,
      actorName: req.user!.fullName,
      actorRole: req.user!.role,
      action: statusChanged ? `Task ${nextStatus}` : 'Task Progress Updated',
      details:
        nextStatus === 'Completed'
          ? `${task.department_name} completed "${task.title}". ${nextReport ? `Report: ${nextReport}` : ''}`
          : statusChanged
            ? `${task.department_name} moved "${task.title}" to ${nextStatus}.`
            : `${task.department_name} updated internal notes on "${task.title}": ${nextNotes}`,
      isPublic: statusChanged ? true : Boolean(isPublicNote),
    });

    // Recompute DAG -> automatically unlocks downstream tasks if this task is now Completed!
    const workflowResult = recomputeComplaintWorkflow(
      task.complaint_id,
      req.user!.fullName,
      req.user!.role
    );

    res.json({
      success: true,
      status: nextStatus,
      unlockedTaskIds: workflowResult.unlockedTaskIds,
      complaintStatus: workflowResult.complaintStatus,
    });
  });

  // Admin: Add dependency edge (with strict circular dependency detection!)
  app.post('/api/dependencies', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const { complaintId, taskId, dependsOnTaskId, reason } = req.body as {
      complaintId?: string;
      taskId?: string;
      dependsOnTaskId?: string;
      reason?: string;
    };

    if (!complaintId || !taskId || !dependsOnTaskId) {
      res.status(400).json({ error: 'complaintId, taskId, and dependsOnTaskId are required.' });
      return;
    }
    if (taskId === dependsOnTaskId) {
      res.status(400).json({ error: 'A task cannot depend on itself (self-loop rejected).' });
      return;
    }

    const tasks = db
      .prepare('SELECT id, title FROM tasks WHERE complaint_id = ?')
      .all(complaintId) as Array<{ id: string; title: string }>;
    const taskTitleById = new Map(tasks.map((t) => [t.id, t.title]));

    if (!taskTitleById.has(taskId) || !taskTitleById.has(dependsOnTaskId)) {
      res.status(400).json({ error: 'Both tasks must belong to the same complaint workflow.' });
      return;
    }

    const existingEdges = db
      .prepare('SELECT task_id, depends_on_task_id FROM task_dependencies WHERE complaint_id = ?')
      .all(complaintId) as Array<{ task_id: string; depends_on_task_id: string }>;

    const candidateEdges = [
      ...existingEdges.map((e) => ({ taskId: e.task_id, dependsOnTaskId: e.depends_on_task_id })),
      { taskId, dependsOnTaskId },
    ];

    const cycleCheck = detectCircularDependencies(
      tasks.map((t) => t.id),
      candidateEdges
    );

    if (cycleCheck.hasCycle) {
      const readableCycle = cycleCheck.cyclePath.map((id) => taskTitleById.get(id) || id).join(' → ');
      res.status(400).json({
        error: `Circular dependency rejected by DAG Engine: ${readableCycle}`,
        cyclePath: cycleCheck.cyclePath,
      });
      return;
    }

    const id = `dep-${crypto.randomUUID().slice(0, 10)}`;
    try {
      db.prepare(
        `INSERT INTO task_dependencies (id, complaint_id, task_id, depends_on_task_id, reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        complaintId,
        taskId,
        dependsOnTaskId,
        (reason || 'Manual administrative dependency').slice(0, 300),
        new Date().toISOString()
      );
    } catch {
      res.status(409).json({ error: 'This dependency relationship already exists.' });
      return;
    }

    recomputeComplaintWorkflow(complaintId, req.user!.fullName, 'admin');
    logActivity({
      complaintId,
      taskId,
      userId: req.user!.userId,
      actorName: req.user!.fullName,
      actorRole: 'admin',
      action: 'Dependency Added',
      details: `"${taskTitleById.get(taskId)}" now depends on "${taskTitleById.get(dependsOnTaskId)}".`,
      isPublic: false,
    });

    res.status(201).json({ id });
  });

  app.delete('/api/dependencies/:id', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const depId = String(req.params.id);
    const dep = db
      .prepare('SELECT id, complaint_id FROM task_dependencies WHERE id = ?')
      .get(depId) as { id: string; complaint_id: string } | undefined;

    if (!dep) {
      res.status(404).json({ error: 'Dependency not found.' });
      return;
    }

    db.prepare('DELETE FROM task_dependencies WHERE id = ?').run(depId);
    const result = recomputeComplaintWorkflow(dep.complaint_id, req.user!.fullName, 'admin');

    logActivity({
      complaintId: dep.complaint_id,
      userId: req.user!.userId,
      actorName: req.user!.fullName,
      actorRole: 'admin',
      action: 'Dependency Removed',
      details: 'Administrator removed a task dependency link and recomputed workflow locks.',
      isPublic: false,
    });

    res.json({ success: true, unlockedTaskIds: result.unlockedTaskIds });
  });

  // =========================================================================
  // ADMIN ANALYTICS, BOTTLENECKS & MAP INTELLIGENCE (100% REAL DB DATA)
  // =========================================================================
  app.get('/api/analytics', requireAuth, requireRole('admin'), (req, res) => {
    const dataset = (req.query.dataset === 'live' || req.query.dataset === 'demo' ? req.query.dataset : 'all') as
      | 'all'
      | 'live'
      | 'demo';
    const cmpWhere = dataset === 'live' ? 'WHERE is_demo = 0' : dataset === 'demo' ? 'WHERE is_demo = 1' : '';
    const cmpJoinWhere =
      dataset === 'live' ? 'WHERE c.is_demo = 0' : dataset === 'demo' ? 'WHERE c.is_demo = 1' : '';

    const kpis = db
      .prepare(
        `SELECT
           COUNT(*) as totalComplaints,
           SUM(CASE WHEN status NOT IN ('Resolved', 'Rejected') THEN 1 ELSE 0 END) as pendingComplaints,
           SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END) as resolvedComplaints,
           SUM(CASE WHEN status IN ('Submitted', 'AI Analyzed', 'Pending Review') THEN 1 ELSE 0 END) as awaitingApproval,
           SUM(CASE WHEN status = 'Pending Closure' THEN 1 ELSE 0 END) as pendingClosure
         FROM complaints ${cmpWhere}`
      )
      .get() as Record<string, number>;

    const taskKpis = db
      .prepare(
        `SELECT
           COUNT(*) as totalTasks,
           SUM(CASE WHEN t.status IN ('Pending', 'Accepted', 'In Progress') THEN 1 ELSE 0 END) as activeTasks,
           SUM(CASE WHEN t.status = 'Blocked' THEN 1 ELSE 0 END) as blockedTasks,
           SUM(CASE WHEN t.status = 'Completed' THEN 1 ELSE 0 END) as completedTasks,
           SUM(CASE WHEN t.status != 'Completed' AND t.deadline < ? THEN 1 ELSE 0 END) as overdueTasks
         FROM tasks t
         JOIN complaints c ON c.id = t.complaint_id
         ${cmpJoinWhere}`
      )
      .get(new Date().toISOString()) as Record<string, number>;

    const totalDepartments = (db.prepare('SELECT COUNT(*) as cnt FROM departments').get() as { cnt: number }).cnt;
    const bottlenecks = computeBottlenecks(dataset);

    const byCategory = db
      .prepare(
        `SELECT category as name, COUNT(*) as count
         FROM complaints ${cmpWhere}
         GROUP BY category
         ORDER BY count DESC`
      )
      .all();

    const byDepartment = db
      .prepare(
        `SELECT d.code, d.name,
                COUNT(DISTINCT t.complaint_id) as complaints,
                COUNT(t.id) as totalTasks,
                SUM(CASE WHEN t.status = 'Completed' THEN 1 ELSE 0 END) as completed,
                SUM(CASE WHEN t.status IN ('Pending', 'Accepted', 'In Progress') THEN 1 ELSE 0 END) as active,
                SUM(CASE WHEN t.status = 'Blocked' THEN 1 ELSE 0 END) as blocked,
                SUM(CASE WHEN t.status != 'Completed' AND t.deadline < ? THEN 1 ELSE 0 END) as overdue
         FROM departments d
         LEFT JOIN tasks t ON t.department_id = d.id
         LEFT JOIN complaints c ON c.id = t.complaint_id
         ${dataset === 'all' ? '' : dataset === 'live' ? 'WHERE c.is_demo = 0 OR t.id IS NULL' : 'WHERE c.is_demo = 1 OR t.id IS NULL'}
         GROUP BY d.id
         ORDER BY totalTasks DESC`
      )
      .all(new Date().toISOString());

    // Build monthly complaint trends from actual created_at timestamps
    const allComplaintsForTrend = db
      .prepare(`SELECT created_at, status, resolved_at FROM complaints ${cmpWhere} ORDER BY created_at ASC`)
      .all() as Array<{ created_at: string; status: string; resolved_at: string | null }>;

    const monthMap = new Map<string, { month: string; submitted: number; resolved: number }>();
    for (const c of allComplaintsForTrend) {
      const dt = new Date(c.created_at);
      const label = dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      const entry = monthMap.get(label) || { month: label, submitted: 0, resolved: 0 };
      entry.submitted += 1;
      if (c.status === 'Resolved') entry.resolved += 1;
      monthMap.set(label, entry);
    }

    const byStatus = db
      .prepare(`SELECT status as name, COUNT(*) as value FROM complaints ${cmpWhere} GROUP BY status`)
      .all();

    const recentComplaints = db
      .prepare(
        `SELECT c.id, c.tracking_id, c.title, c.location, c.category, c.urgency, c.status, c.detected_language,
                c.is_demo, c.created_at, a.confidence as ai_confidence, a.approval_status as ai_approval_status
         FROM complaints c
         LEFT JOIN ai_analyses a ON a.complaint_id = c.id
         ${cmpJoinWhere}
         ORDER BY c.created_at DESC LIMIT 8`
      )
      .all();

    const urgentComplaints = db
      .prepare(
        `SELECT c.id, c.tracking_id, c.title, c.location, c.urgency, c.status, c.is_demo, c.created_at
         FROM complaints c
         ${cmpJoinWhere ? `${cmpJoinWhere} AND` : 'WHERE'} c.urgency IN ('Critical', 'High') AND c.status NOT IN ('Resolved', 'Rejected')
         ORDER BY CASE c.urgency WHEN 'Critical' THEN 1 ELSE 2 END, c.created_at DESC LIMIT 6`
      )
      .all();

    const recentActivity = db
      .prepare(
        `SELECT l.*, c.tracking_id
         FROM activity_logs l
         LEFT JOIN complaints c ON c.id = l.complaint_id
         ORDER BY l.created_at DESC LIMIT 15`
      )
      .all();

    const mapComplaints = db
      .prepare(
        `SELECT c.id, c.tracking_id, c.title, c.location, c.latitude, c.longitude, c.location_verified,
                c.category, c.urgency, c.status, c.is_demo, c.created_at,
                GROUP_CONCAT(DISTINCT d.code) as department_codes,
                GROUP_CONCAT(DISTINCT d.name) as department_names
         FROM complaints c
         LEFT JOIN tasks t ON t.complaint_id = c.id
         LEFT JOIN departments d ON d.id = t.department_id
         ${cmpJoinWhere}
         GROUP BY c.id
         ORDER BY c.created_at DESC`
      )
      .all();

    res.json({
      kpis: {
        totalComplaints: kpis.totalComplaints || 0,
        pendingComplaints: kpis.pendingComplaints || 0,
        resolvedComplaints: kpis.resolvedComplaints || 0,
        awaitingApproval: kpis.awaitingApproval || 0,
        pendingClosure: kpis.pendingClosure || 0,
        activeTasks: taskKpis.activeTasks || 0,
        overdueTasks: taskKpis.overdueTasks || 0,
        blockedTasks: taskKpis.blockedTasks || 0,
        completedTasks: taskKpis.completedTasks || 0,
        totalDepartments,
        activeBottlenecks: bottlenecks.departmentBottlenecks.length,
      },
      charts: {
        byCategory,
        byDepartment,
        monthlyTrends: Array.from(monthMap.values()),
        byStatus,
      },
      bottlenecks,
      recentComplaints,
      urgentComplaints,
      recentActivity,
      mapComplaints,
    });
  });

  // =========================================================================
  // DEPARTMENTS CRUD (READ FOR AUTHED, WRITE FOR ADMIN ONLY)
  // =========================================================================
  app.get('/api/departments', optionalAuth, (_req, res) => {
    const now = new Date().toISOString();
    const rows = db
      .prepare(
        `SELECT d.*,
                (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id) as total_tasks,
                (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.status = 'Completed') as completed_tasks,
                (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.status = 'Blocked') as blocked_tasks,
                (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.status != 'Completed' AND t.deadline < ?) as overdue_tasks,
                (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id AND u.role = 'officer') as officer_count
         FROM departments d
         ORDER BY d.name ASC`
      )
      .all(now) as Array<Record<string, unknown>>;

    res.json({
      departments: rows.map((r) => ({
        ...r,
        responsibilities: parseJsonSafe<string[]>(r.responsibilities_json as string, []),
      })),
    });
  });

  app.post('/api/departments', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
    const { code, name, description, responsibilities, headOfficerName, contactEmail, slaHours } = req.body as {
      code?: string;
      name?: string;
      description?: string;
      responsibilities?: string[];
      headOfficerName?: string;
      contactEmail?: string;
      slaHours?: number;
    };

    if (!code?.trim() || !name?.trim()) {
      res.status(400).json({ error: 'Department code and name are required.' });
      return;
    }

    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 12);
    const id = `dept-${crypto.randomUUID().slice(0, 8)}`;
    try {
      db.prepare(
        `INSERT INTO departments (id, code, name, description, responsibilities_json, head_officer_name, contact_email, sla_hours, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        cleanCode,
        name.trim().slice(0, 120),
        (description || '').trim().slice(0, 500),
        JSON.stringify(Array.isArray(responsibilities) ? responsibilities.filter(Boolean) : []),
        (headOfficerName || 'Unassigned').trim().slice(0, 120),
        (contactEmail || '').trim().slice(0, 120),
        Math.max(4, Math.min(336, Number(slaHours) || 48)),
        new Date().toISOString()
      );
      res.status(201).json({ id, code: cleanCode });
    } catch {
      res.status(409).json({ error: `Department code "${cleanCode}" already exists.` });
    }
  });

  app.patch('/api/departments/:id', requireAuth, requireRole('admin'), (req, res) => {
    const id = String(req.params.id);
    const { name, description, responsibilities, headOfficerName, contactEmail, slaHours } = req.body as {
      name?: string;
      description?: string;
      responsibilities?: string[];
      headOfficerName?: string;
      contactEmail?: string;
      slaHours?: number;
    };

    const existing = db.prepare('SELECT id FROM departments WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }

    db.prepare(
      `UPDATE departments
       SET name = COALESCE(?, name),
           description = COALESCE(?, description),
           responsibilities_json = COALESCE(?, responsibilities_json),
           head_officer_name = COALESCE(?, head_officer_name),
           contact_email = COALESCE(?, contact_email),
           sla_hours = COALESCE(?, sla_hours)
       WHERE id = ?`
    ).run(
      name?.trim() || null,
      typeof description === 'string' ? description.trim() : null,
      Array.isArray(responsibilities) ? JSON.stringify(responsibilities.filter(Boolean)) : null,
      headOfficerName?.trim() || null,
      contactEmail?.trim() || null,
      typeof slaHours === 'number' ? Math.max(4, Math.min(336, slaHours)) : null,
      id
    );

    res.json({ success: true });
  });

  // =========================================================================
  // USER MANAGEMENT (ADMIN ONLY)
  // =========================================================================
  app.get('/api/users', requireAuth, requireRole('admin'), (_req, res) => {
    const users = db
      .prepare(
        `SELECT u.id, u.email, u.full_name, u.role, u.department_id, u.phone, u.is_active, u.is_demo, u.created_at,
                d.name as department_name, d.code as department_code
         FROM users u
         LEFT JOIN departments d ON d.id = u.department_id
         ORDER BY u.created_at DESC`
      )
      .all();
    res.json({ users });
  });

  app.post('/api/users', requireAuth, requireRole('admin'), (req, res) => {
    const { fullName, email, password, role, departmentId, phone } = req.body as {
      fullName?: string;
      email?: string;
      password?: string;
      role?: string;
      departmentId?: string | null;
      phone?: string;
    };

    if (!fullName?.trim() || !email?.trim() || !password || password.length < 8) {
      res.status(400).json({ error: 'Full name, email, and a password of at least 8 characters are required.' });
      return;
    }
    const validRole = role === 'admin' || role === 'officer' || role === 'citizen' ? role : 'citizen';
    if (validRole === 'officer' && !departmentId) {
      res.status(400).json({ error: 'Department officers must be assigned to a department.' });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const id = `user-${crypto.randomUUID().slice(0, 10)}`;
    try {
      db.prepare(
        `INSERT INTO users (id, email, password_hash, full_name, role, department_id, phone, is_active, is_demo, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?)`
      ).run(
        id,
        cleanEmail,
        hashPassword(password),
        fullName.trim().slice(0, 120),
        validRole,
        validRole === 'officer' ? (departmentId ?? null) : null,
        (phone || '').trim().slice(0, 30),
        new Date().toISOString()
      );
      res.status(201).json({ id });
    } catch {
      res.status(409).json({ error: 'A user with this email already exists.' });
    }
  });

  app.patch('/api/users/:id', requireAuth, requireRole('admin'), (req, res) => {
    const id = String(req.params.id);
    const { role, departmentId, isActive } = req.body as {
      role?: string;
      departmentId?: string | null;
      isActive?: boolean;
    };

    const existing = db.prepare('SELECT id, role FROM users WHERE id = ?').get(id) as
      | { id: string; role: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const nextRole =
      role === 'admin' || role === 'officer' || role === 'citizen' ? role : existing.role;
    const nextDept = nextRole === 'officer' ? departmentId ?? null : null;

    db.prepare(
      `UPDATE users
       SET role = ?, department_id = ?, is_active = COALESCE(?, is_active)
       WHERE id = ?`
    ).run(nextRole, nextDept, typeof isActive === 'boolean' ? (isActive ? 1 : 0) : null, id);

    res.json({ success: true });
  });

  // =========================================================================
  // NOTIFICATIONS (ROLE-SCOPED)
  // =========================================================================
  app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const u = req.user!;
    let rows: unknown[] = [];

    if (u.role === 'admin') {
      rows = db
        .prepare(
          `SELECT n.*, c.tracking_id
           FROM notifications n
           LEFT JOIN complaints c ON c.id = n.complaint_id
           WHERE n.target_role IN ('admin', 'all') OR n.user_id = ?
           ORDER BY n.created_at DESC LIMIT 60`
        )
        .all(u.userId);
    } else if (u.role === 'officer') {
      rows = db
        .prepare(
          `SELECT n.*, c.tracking_id
           FROM notifications n
           LEFT JOIN complaints c ON c.id = n.complaint_id
           WHERE (n.target_role = 'officer' AND n.department_id = ?) OR n.user_id = ? OR n.target_role = 'all'
           ORDER BY n.created_at DESC LIMIT 60`
        )
        .all(u.departmentId || '', u.userId);
    } else {
      rows = db
        .prepare(
          `SELECT n.*, c.tracking_id
           FROM notifications n
           LEFT JOIN complaints c ON c.id = n.complaint_id
           WHERE n.user_id = ? OR n.target_role = 'all'
           ORDER BY n.created_at DESC LIMIT 60`
        )
        .all(u.userId);
    }

    res.json({ notifications: rows });
  });

  app.post('/api/notifications/mark-read', requireAuth, (req: AuthenticatedRequest, res) => {
    const { id, all } = req.body as { id?: string; all?: boolean };
    const u = req.user!;
    if (all) {
      if (u.role === 'admin') {
        db.prepare(`UPDATE notifications SET is_read = 1 WHERE target_role IN ('admin', 'all') OR user_id = ?`).run(
          u.userId
        );
      } else if (u.role === 'officer') {
        db.prepare(
          `UPDATE notifications SET is_read = 1 WHERE (target_role = 'officer' AND department_id = ?) OR user_id = ?`
        ).run(u.departmentId || '', u.userId);
      } else {
        db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(u.userId);
      }
    } else if (id) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(id);
    }
    res.json({ success: true });
  });

  // Admin: Reset Demonstration Dataset cleanly for judges
  app.post('/api/admin/reset-demo', requireAuth, requireRole('admin'), (_req, res) => {
    seedDemoData(true);
    res.json({ success: true, message: 'Demonstration dataset reset cleanly.' });
  });

  // =========================================================================
  // VITE MIDDLEWARE (DEV) / STATIC DIST (PROD)
  // =========================================================================
  let devVite: Awaited<ReturnType<typeof createViteServer>> | null = null;
  if (process.env.NODE_ENV !== 'production') {
    const assetsImagesDir = path.resolve(process.cwd(), 'src/assets/images');
    if (fs.existsSync(assetsImagesDir)) {
      app.use('/src/assets/images', express.static(assetsImagesDir, { maxAge: '7d', immutable: false }));
    }
    devVite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(devVite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        maxAge: '7d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CoordiAI server running on http://0.0.0.0:${PORT}`);
    if (devVite) {
      void devVite.warmupRequest('/src/main.tsx').catch(() => {});
      void devVite.warmupRequest('/src/index.css').catch(() => {});
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start CoordiAI server:', err);
  process.exit(1);
});
