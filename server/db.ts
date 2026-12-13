import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';

const DB_PATH = path.resolve(process.cwd(), process.env.COORDIAI_DB_PATH || 'data/coordiai.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      responsibilities_json TEXT NOT NULL,
      head_officer_name TEXT NOT NULL,
      contact_email TEXT NOT NULL,
      sla_hours INTEGER NOT NULL DEFAULT 48,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'officer', 'citizen')),
      department_id TEXT REFERENCES departments(id) ON DELETE SET NULL,
      phone TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id TEXT PRIMARY KEY,
      tracking_id TEXT NOT NULL UNIQUE,
      citizen_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      citizen_name TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      location TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      location_verified INTEGER NOT NULL DEFAULT 0,
      category TEXT NOT NULL,
      urgency TEXT NOT NULL CHECK (urgency IN ('Low', 'Medium', 'High', 'Critical')),
      status TEXT NOT NULL CHECK (
        status IN (
          'Submitted',
          'AI Analyzed',
          'Pending Review',
          'Approved & Assigned',
          'In Progress',
          'Pending Closure',
          'Resolved',
          'Rejected'
        )
      ),
      detected_language TEXT NOT NULL DEFAULT 'English',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS ai_analyses (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL UNIQUE REFERENCES complaints(id) ON DELETE CASCADE,
      complaint_summary TEXT NOT NULL,
      detected_language TEXT NOT NULL,
      primary_category TEXT NOT NULL,
      urgency TEXT NOT NULL,
      location TEXT NOT NULL,
      affected_infrastructure_json TEXT NOT NULL,
      recommended_departments_json TEXT NOT NULL,
      department_reasons_json TEXT NOT NULL,
      recommended_tasks_json TEXT NOT NULL,
      dependencies_json TEXT NOT NULL,
      suggested_deadlines_json TEXT NOT NULL,
      confidence REAL NOT NULL,
      requires_manual_review INTEGER NOT NULL DEFAULT 0,
      validation_notes_json TEXT NOT NULL,
      approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (
        approval_status IN ('pending', 'approved', 'modified_and_approved', 'rejected')
      ),
      reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      assigned_officer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      sequence_order INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High', 'Critical')),
      status TEXT NOT NULL CHECK (
        status IN ('Pending', 'Blocked', 'Accepted', 'In Progress', 'Completed')
      ),
      deadline TEXT NOT NULL,
      progress_notes TEXT NOT NULL DEFAULT '',
      completion_report TEXT NOT NULL DEFAULT '',
      evidence_url TEXT DEFAULT '',
      started_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS task_dependencies (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      depends_on_task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(task_id, depends_on_task_id)
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      complaint_id TEXT REFERENCES complaints(id) ON DELETE CASCADE,
      task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      target_role TEXT NOT NULL CHECK (target_role IN ('admin', 'officer', 'citizen', 'all')),
      department_id TEXT REFERENCES departments(id) ON DELETE CASCADE,
      complaint_id TEXT REFERENCES complaints(id) ON DELETE CASCADE,
      task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
      severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS complaint_attachments (
      id TEXT PRIMARY KEY,
      complaint_id TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
      uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_path TEXT NOT NULL,
      attachment_type TEXT NOT NULL CHECK (attachment_type IN ('complaint_photo', 'task_evidence')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
    CREATE INDEX IF NOT EXISTS idx_complaints_tracking ON complaints(tracking_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_complaint ON tasks(complaint_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_department ON tasks(department_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_deps_task ON task_dependencies(task_id);
    CREATE INDEX IF NOT EXISTS idx_deps_prereq ON task_dependencies(depends_on_task_id);
    CREATE INDEX IF NOT EXISTS idx_logs_complaint ON activity_logs(complaint_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_role ON notifications(target_role, department_id);
  `);
}

export const DEFAULT_DEPARTMENTS = [
  {
    id: 'dept-water',
    code: 'WATER',
    name: 'Water Supply Department',
    description: 'Potable water distribution mains, underground pipelines, pressure valves, and water quality testing.',
    responsibilities: [
      'Pipeline leakage',
      'Underground water pipe burst',
      'Water contamination',
      'Water supply interruption',
      'Low water pressure',
      'Distribution valve maintenance',
    ],
    head_officer_name: 'Eng. Debashis Mukherjee',
    contact_email: 'water@coordiai.gov',
    sla_hours: 24,
  },
  {
    id: 'dept-road',
    code: 'ROAD',
    name: 'Road Maintenance Department',
    description: 'Urban asphalt resurfacing, pothole repair, pavement restoration, and structural roadbase rehabilitation.',
    responsibilities: [
      'Damaged roads',
      'Potholes',
      'Road restoration',
      'Asphalt resurfacing',
      'Road subsidence and sinkholes',
      'Sidewalk and kerb repair',
    ],
    head_officer_name: 'Eng. Ananya Chatterjee',
    contact_email: 'road@coordiai.gov',
    sla_hours: 48,
  },
  {
    id: 'dept-drain',
    code: 'DRAIN',
    name: 'Drainage Department',
    description: 'Stormwater drainage canals, sewer mains, silt clearance, manholes, and urban waterlogging mitigation.',
    responsibilities: [
      'Blocked drains',
      'Waterlogging',
      'Drainage infrastructure inspection',
      'Manhole repair and covers',
      'Stormwater culvert clearing',
      'Sewer seepage',
    ],
    head_officer_name: 'Eng. Subhajit Banerjee',
    contact_email: 'drainage@coordiai.gov',
    sla_hours: 36,
  },
  {
    id: 'dept-elec',
    code: 'ELEC',
    name: 'Electricity Department',
    description: 'Public streetlighting networks, feeder pillars, overhead power lines, and electrical safety.',
    responsibilities: [
      'Streetlight failure',
      'Power infrastructure complaints',
      'Exposed electrical cables',
      'Utility pole leaning or damage',
      'Transformer and feeder pillar faults',
    ],
    head_officer_name: 'Eng. Rituparna Sen',
    contact_email: 'electricity@coordiai.gov',
    sla_hours: 24,
  },
  {
    id: 'dept-sanit',
    code: 'SANIT',
    name: 'Sanitation Department',
    description: 'Solid waste collection, municipal sweeping, debris clearance, and public hygiene enforcement.',
    responsibilities: [
      'Garbage collection',
      'Waste disposal',
      'Illegal dumping clearance',
      'Post-construction debris removal',
      'Public hygiene and bio-sanitation',
    ],
    head_officer_name: 'Dr. Kaushik Roy',
    contact_email: 'sanitation@coordiai.gov',
    sla_hours: 24,
  },
  {
    id: 'dept-safety',
    code: 'SAFETY',
    name: 'Public Safety Department',
    description: 'Emergency traffic barricading, hazard perimeter control, structural risk cordoning, and flood warnings.',
    responsibilities: [
      'Emergency traffic barricading',
      'Public safety hazard cordoning',
      'Collapsed structure perimeter control',
      'Flooded underpass safety signage',
      'School and hospital zone hazard response',
    ],
    head_officer_name: 'Insp. Soumya Ghosh',
    contact_email: 'safety@coordiai.gov',
    sla_hours: 12,
  },
];

function isoOffset(hoursOffset: number): string {
  return new Date(Date.now() + hoursOffset * 3600 * 1000).toISOString();
}

export function generateTrackingId(): string {
  const year = new Date().getFullYear();
  const row = db
    .prepare('SELECT COUNT(*) as cnt FROM complaints')
    .get() as { cnt: number };
  const seq = String((row?.cnt ?? 0) + 1).padStart(4, '0');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `CRD-${year}-${seq}-${suffix}`;
}

export function seedDemoData(forceReset = false): void {
  if (forceReset) {
    db.exec(`
      DELETE FROM complaint_attachments;
      DELETE FROM notifications;
      DELETE FROM activity_logs;
      DELETE FROM task_dependencies;
      DELETE FROM tasks;
      DELETE FROM ai_analyses;
      DELETE FROM complaints;
      DELETE FROM users WHERE is_demo = 1;
      DELETE FROM departments;
    `);
  }

  const deptCount = (db.prepare('SELECT COUNT(*) as cnt FROM departments').get() as { cnt: number }).cnt;
  const now = new Date().toISOString();

  if (deptCount === 0) {
    const insertDept = db.prepare(`
      INSERT INTO departments (id, code, name, description, responsibilities_json, head_officer_name, contact_email, sla_hours, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const d of DEFAULT_DEPARTMENTS) {
      insertDept.run(
        d.id,
        d.code,
        d.name,
        d.description,
        JSON.stringify(d.responsibilities),
        d.head_officer_name,
        d.contact_email,
        d.sla_hours,
        now
      );
    }
  }

  const userCount = (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt;
  if (userCount === 0) {
    // Generate non-hardcoded random password hashes for demo accounts when DEMO_ADMIN_PASSCODE is unset;
    // Demo users sign in via the explicit server-side Demo Access endpoint (disabled when ENABLE_DEMO_AUTH=false)
    // or with DEMO_ADMIN_PASSCODE if configured by the operator.
    const adminSecret = process.env.DEMO_ADMIN_PASSCODE || crypto.randomBytes(24).toString('hex');
    const demoUsers = [
      {
        id: 'user-admin',
        email: 'admin@coordiai.gov',
        full_name: 'Arindam Chakraborty',
        role: 'admin',
        department_id: null,
        phone: '+91-98300-10001',
        password_hash: hashPassword(adminSecret),
      },
      {
        id: 'user-water',
        email: 'water@coordiai.gov',
        full_name: 'Eng. Debashis Mukherjee',
        role: 'officer',
        department_id: 'dept-water',
        phone: '+91-98300-10002',
        password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
      },
      {
        id: 'user-road',
        email: 'road@coordiai.gov',
        full_name: 'Eng. Ananya Chatterjee',
        role: 'officer',
        department_id: 'dept-road',
        phone: '+91-98300-10003',
        password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
      },
      {
        id: 'user-drain',
        email: 'drainage@coordiai.gov',
        full_name: 'Eng. Subhajit Banerjee',
        role: 'officer',
        department_id: 'dept-drain',
        phone: '+91-98300-10004',
        password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
      },
      {
        id: 'user-elec',
        email: 'electricity@coordiai.gov',
        full_name: 'Eng. Rituparna Sen',
        role: 'officer',
        department_id: 'dept-elec',
        phone: '+91-98300-10005',
        password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
      },
      {
        id: 'user-sanit',
        email: 'sanitation@coordiai.gov',
        full_name: 'Dr. Kaushik Roy',
        role: 'officer',
        department_id: 'dept-sanit',
        phone: '+91-98300-10006',
        password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
      },
      {
        id: 'user-safety',
        email: 'safety@coordiai.gov',
        full_name: 'Insp. Soumya Ghosh',
        role: 'officer',
        department_id: 'dept-safety',
        phone: '+91-98300-10007',
        password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
      },
      {
        id: 'user-citizen',
        email: 'citizen@coordiai.gov',
        full_name: 'Priya Dasgupta',
        role: 'citizen',
        department_id: null,
        phone: '+91-98300-20099',
        password_hash: hashPassword(crypto.randomBytes(24).toString('hex')),
      },
    ];

    const insertUser = db.prepare(`
      INSERT INTO users (id, email, password_hash, full_name, role, department_id, phone, is_active, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
    `);
    for (const u of demoUsers) {
      insertUser.run(u.id, u.email, u.password_hash, u.full_name, u.role, u.department_id, u.phone, now);
    }
  }

  const complaintCount = (db.prepare('SELECT COUNT(*) as cnt FROM complaints').get() as { cnt: number }).cnt;
  if (complaintCount > 0) return;

  // 10 clearly labelled Demo Complaints across multiple departments, languages, statuses, blocked & overdue tasks
  const complaints = [
    {
      id: 'cmp-demo-01',
      tracking_id: 'CRD-2026-0101',
      citizen_id: 'user-citizen',
      citizen_name: 'Priya Dasgupta',
      contact_number: '+91-98300-20099',
      title: 'Underground pipeline leakage damaging arterial road',
      description:
        'Water is leaking continuously from an underground pipeline near Salt Lake Sector V Block EP, causing asphalt collapse and pothole formation across two lanes.',
      location: 'Salt Lake Sector V, Block EP, Kolkata',
      latitude: 22.5726,
      longitude: 88.4312,
      location_verified: 1,
      category: 'Water Supply',
      urgency: 'Critical',
      status: 'In Progress',
      detected_language: 'English',
      created_at: isoOffset(-72),
      updated_at: isoOffset(-4),
      resolved_at: null,
    },
    {
      id: 'cmp-demo-02',
      tracking_id: 'CRD-2026-0102',
      citizen_id: null,
      citizen_name: 'Suman Bhattacharya',
      contact_number: '+91-98311-44521',
      title: 'রাস্তার নিচে জলের পাইপ ফেটে জল জমে আছে (Pipeline burst & drainage waterlogging)',
      description:
        'আমাদের বালিগঞ্জ প্লেসের রাস্তার নিচে জলের পাইপ ফেটে গেছে এবং নর্দমা বন্ধ হয়ে পুরো রাস্তায় জল জমে আছে। যানবাহন চলাচল বিপজ্জনক হয়ে পড়েছে।',
      location: 'Ballygunge Place, Ward 68, Kolkata',
      latitude: 22.5262,
      longitude: 88.3663,
      location_verified: 1,
      category: 'Water Supply',
      urgency: 'Critical',
      status: 'In Progress',
      detected_language: 'Bengali',
      created_at: isoOffset(-96),
      updated_at: isoOffset(-10),
      resolved_at: null,
    },
    {
      id: 'cmp-demo-03',
      tracking_id: 'CRD-2026-0103',
      citizen_id: null,
      citizen_name: 'Rajib Sen',
      contact_number: '+91-98312-77810',
      title: 'Streetlight outage and exposed feeder cable near school crossing',
      description:
        'Six consecutive streetlights on Diamond Harbour Road near Behala Chowrasta have been dead for 5 days, and a feeder pillar door is broken with exposed live wiring.',
      location: 'Behala Chowrasta, Diamond Harbour Rd, Kolkata',
      latitude: 22.4981,
      longitude: 88.3106,
      location_verified: 1,
      category: 'Electricity',
      urgency: 'High',
      status: 'In Progress',
      detected_language: 'English',
      created_at: isoOffset(-64),
      updated_at: isoOffset(-6),
      resolved_at: null,
    },
    {
      id: 'cmp-demo-04',
      tracking_id: 'CRD-2026-0104',
      citizen_id: null,
      citizen_name: 'Mousumi Roy',
      contact_number: '+91-98304-61209',
      title: 'Blocked storm drain overflowing with uncollected solid waste',
      description:
        'Uncollected garbage piles around Gariahat Market lane have choked the roadside storm drain inlets, creating severe foul odor and stagnant water.',
      location: 'Gariahat Market East Lane, Kolkata',
      latitude: 22.5186,
      longitude: 88.3652,
      location_verified: 1,
      category: 'Drainage',
      urgency: 'High',
      status: 'Pending Closure',
      detected_language: 'English',
      created_at: isoOffset(-120),
      updated_at: isoOffset(-2),
      resolved_at: null,
    },
    {
      id: 'cmp-demo-05',
      tracking_id: 'CRD-2026-0105',
      citizen_id: 'user-citizen',
      citizen_name: 'Priya Dasgupta',
      contact_number: '+91-98300-20099',
      title: 'Deep sinkhole near collapsed manhole cover on Park Street connector',
      description:
        'A brick drainage manhole has caved in near Park Street crossing, creating a deep road cavity right in the commuter lane.',
      location: 'Park Street Crossing, Central Kolkata',
      latitude: 22.5535,
      longitude: 88.3526,
      location_verified: 1,
      category: 'Road Maintenance',
      urgency: 'Critical',
      status: 'AI Analyzed',
      detected_language: 'English',
      created_at: isoOffset(-5),
      updated_at: isoOffset(-5),
      resolved_at: null,
    },
    {
      id: 'cmp-demo-06',
      tracking_id: 'CRD-2026-0106',
      citizen_id: null,
      citizen_name: 'Tanmoy Mondal',
      contact_number: '+91-98307-33490',
      title: 'ডামডাম স্টেশন রোডে রাস্তার আলো খারাপ ও আবর্জনা জমে আছে',
      description:
        'দমদম স্টেশন রোডের পাশে তিন দিন ধরে আবর্জনা পরিষ্কার হয়নি এবং রাস্তার দুটি ল্যাম্পপোস্ট জ্বলছে না। রাতে পথচারীদের খুব অসুবিধা হচ্ছে।',
      location: 'Dum Dum Station Road, North Kolkata',
      latitude: 22.6224,
      longitude: 88.4012,
      location_verified: 1,
      category: 'Sanitation',
      urgency: 'Medium',
      status: 'Resolved',
      detected_language: 'Bengali',
      created_at: isoOffset(-240),
      updated_at: isoOffset(-140),
      resolved_at: isoOffset(-140),
    },
    {
      id: 'cmp-demo-07',
      tracking_id: 'CRD-2026-0107',
      citizen_id: null,
      citizen_name: 'Nandita Bose',
      contact_number: '+91-98301-88912',
      title: 'Contaminated drinking water pressure drop after road excavation',
      description:
        'Residents in Jadavpur 8B Bus Stand lane are receiving muddy tap water with low pressure ever since a utility trench was dug last week.',
      location: 'Jadavpur 8B Bus Stand Lane, Kolkata',
      latitude: 22.4989,
      longitude: 88.3714,
      location_verified: 1,
      category: 'Water Supply',
      urgency: 'High',
      status: 'Resolved',
      detected_language: 'English',
      created_at: isoOffset(-310),
      updated_at: isoOffset(-190),
      resolved_at: isoOffset(-190),
    },
    {
      id: 'cmp-demo-08',
      tracking_id: 'CRD-2026-0108',
      citizen_id: null,
      citizen_name: 'Arka Dey',
      contact_number: '+91-98308-90211',
      title: 'Flooded pedestrian subway with malfunctioning drainage pumps',
      description:
        'Heavy waterlogging inside New Town Action Area 1 pedestrian underpass along with flickering electrical lighting fixtures.',
      location: 'New Town Action Area 1, Major Arterial Road',
      latitude: 22.5808,
      longitude: 88.4596,
      location_verified: 1,
      category: 'Drainage',
      urgency: 'High',
      status: 'Approved & Assigned',
      detected_language: 'English',
      created_at: isoOffset(-36),
      updated_at: isoOffset(-28),
      resolved_at: null,
    },
    {
      id: 'cmp-demo-09',
      tracking_id: 'CRD-2026-0109',
      citizen_id: null,
      citizen_name: 'Sohini Mitra',
      contact_number: '+91-98309-55418',
      title: 'Potholed bus corridor and debris pile after culvert repair',
      description:
        'Leftover concrete rubble and deep potholes along Tollygunge Phari junction are slowing ambulances and public buses.',
      location: 'Tollygunge Phari Junction, Kolkata',
      latitude: 22.4997,
      longitude: 88.3455,
      location_verified: 1,
      category: 'Road Maintenance',
      urgency: 'Medium',
      status: 'Resolved',
      detected_language: 'English',
      created_at: isoOffset(-420),
      updated_at: isoOffset(-290),
      resolved_at: isoOffset(-290),
    },
    {
      id: 'cmp-demo-10',
      tracking_id: 'CRD-2026-0110',
      citizen_id: null,
      citizen_name: 'Dipankar Pal',
      contact_number: '+91-98315-66742',
      title: 'Leaning utility pole next to leaking roadside hydrant',
      description:
        'Soil erosion from a leaking fire hydrant near Howrah Maidan approach has caused an electrical utility pole to tilt dangerously toward traffic.',
      location: 'Howrah Maidan Approach Road',
      latitude: 22.5839,
      longitude: 88.3292,
      location_verified: 1,
      category: 'Public Safety',
      urgency: 'Critical',
      status: 'In Progress',
      detected_language: 'English',
      created_at: isoOffset(-54),
      updated_at: isoOffset(-8),
      resolved_at: null,
    },
  ];

  const insertComplaint = db.prepare(`
    INSERT INTO complaints (
      id, tracking_id, citizen_id, citizen_name, contact_number, title, description,
      location, latitude, longitude, location_verified, category, urgency, status,
      detected_language, is_demo, created_at, updated_at, resolved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);

  for (const c of complaints) {
    insertComplaint.run(
      c.id,
      c.tracking_id,
      c.citizen_id,
      c.citizen_name,
      c.contact_number,
      c.title,
      c.description,
      c.location,
      c.latitude,
      c.longitude,
      c.location_verified,
      c.category,
      c.urgency,
      c.status,
      c.detected_language,
      c.created_at,
      c.updated_at,
      c.resolved_at
    );
  }

  // AI Analyses for demo complaints (especially cmp-demo-05 pending Admin review & cmp-demo-01 approved)
  const insertAnalysis = db.prepare(`
    INSERT INTO ai_analyses (
      id, complaint_id, complaint_summary, detected_language, primary_category, urgency, location,
      affected_infrastructure_json, recommended_departments_json, department_reasons_json,
      recommended_tasks_json, dependencies_json, suggested_deadlines_json, confidence,
      requires_manual_review, validation_notes_json, approval_status, reviewed_by, reviewed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertAnalysis.run(
    'ai-demo-01',
    'cmp-demo-01',
    'Underground water main rupture beneath Salt Lake Sector V Block EP causing continuous seepage and asphalt roadbase failure.',
    'English',
    'Water Supply',
    'Critical',
    'Salt Lake Sector V, Block EP, Kolkata',
    JSON.stringify(['Underground potable water pipeline', 'Two-lane asphalt roadway', 'Roadside storm drainage sub-base']),
    JSON.stringify(['WATER', 'DRAIN', 'ROAD']),
    JSON.stringify([
      {
        department_code: 'WATER',
        department_name: 'Water Supply Department',
        reason: 'Must isolate valves, excavate, and seal the leaking underground pipeline before any surface work.',
        matched_responsibilities: ['Pipeline leakage', 'Underground water pipe burst'],
      },
      {
        department_code: 'DRAIN',
        department_name: 'Drainage Department',
        reason: 'Inspect adjacent storm culverts for washout or silt intrusion caused by continuous seepage.',
        matched_responsibilities: ['Drainage infrastructure inspection'],
      },
      {
        department_code: 'ROAD',
        department_name: 'Road Maintenance Department',
        reason: 'Compact roadbase and resurface damaged asphalt lanes strictly after pipeline integrity is confirmed.',
        matched_responsibilities: ['Damaged roads', 'Road restoration'],
      },
    ]),
    JSON.stringify([
      { step_key: 'T1', department_code: 'WATER', title: 'Inspect underground water main & isolate pressure', description: 'Conduct acoustic leak localization and isolate sector valve.', priority: 'Critical', suggested_deadline_hours: 12 },
      { step_key: 'T2', department_code: 'WATER', title: 'Repair leaking underground pipeline & pressure-test', description: 'Replace fractured pipe collar and perform 24-bar hydrostatic check.', priority: 'Critical', suggested_deadline_hours: 24 },
      { step_key: 'T3', department_code: 'DRAIN', title: 'Inspect nearby storm drainage culvert', description: 'Verify sub-base drainage integrity and clear washed silt.', priority: 'High', suggested_deadline_hours: 36 },
      { step_key: 'T4', department_code: 'ROAD', title: 'Restore sub-base and resurface damaged road', description: 'Backfill compacted aggregate and lay hot-mix asphalt.', priority: 'High', suggested_deadline_hours: 60 },
    ]),
    JSON.stringify([
      { task_step_key: 'T2', depends_on_step_key: 'T1', reason: 'Leak source must be isolated before pipe replacement.' },
      { task_step_key: 'T4', depends_on_step_key: 'T2', reason: 'Road resurfacing cannot start until underground pipeline repair is complete.' },
      { task_step_key: 'T4', depends_on_step_key: 'T3', reason: 'Drainage stability must be verified prior to permanent paving.' },
    ]),
    JSON.stringify([
      { step_key: 'T1', hours: 12, rationale: 'Emergency containment SLA' },
      { step_key: 'T2', hours: 24, rationale: 'Critical water utility SLA' },
      { step_key: 'T3', hours: 36, rationale: 'Parallel drainage verification' },
      { step_key: 'T4', hours: 60, rationale: 'Post-utility road restoration window' },
    ]),
    0.94,
    0,
    JSON.stringify(['All 3 recommended departments matched predefined responsibility registry.', 'DAG verified acyclic (4 nodes, 3 edges).']),
    'approved',
    'user-admin',
    isoOffset(-70),
    isoOffset(-71)
  );

  // Pending admin review AI analysis for cmp-demo-05 so judges immediately see an approval-ready recommendation!
  insertAnalysis.run(
    'ai-demo-05',
    'cmp-demo-05',
    'Collapsed brick drainage manhole on Park Street connector creating an open road cavity and commuter traffic hazard.',
    'English',
    'Road Maintenance',
    'Critical',
    'Park Street Crossing, Central Kolkata',
    JSON.stringify(['Brick stormwater manhole chamber', 'Arterial road pavement', 'Commuter traffic lane']),
    JSON.stringify(['SAFETY', 'DRAIN', 'ROAD']),
    JSON.stringify([
      {
        department_code: 'SAFETY',
        department_name: 'Public Safety Department',
        reason: 'Deploy immediate hazard barricades and reflective traffic diversion signage around the cavity.',
        matched_responsibilities: ['Emergency traffic barricading', 'Public safety hazard cordoning'],
      },
      {
        department_code: 'DRAIN',
        department_name: 'Drainage Department',
        reason: 'Rebuild collapsed manhole collar and install heavy-duty cast-iron cover.',
        matched_responsibilities: ['Manhole repair and covers', 'Drainage infrastructure inspection'],
      },
      {
        department_code: 'ROAD',
        department_name: 'Road Maintenance Department',
        reason: 'Restore surrounding road surface and compact sub-base once manhole chamber cures.',
        matched_responsibilities: ['Road subsidence and sinkholes', 'Road restoration'],
      },
    ]),
    JSON.stringify([
      { step_key: 'T1', department_code: 'SAFETY', title: 'Barricade sinkhole perimeter and divert lane traffic', description: 'Install reflective cones, caution lighting, and traffic diversion signage.', priority: 'Critical', suggested_deadline_hours: 4 },
      { step_key: 'T2', department_code: 'DRAIN', title: 'Reconstruct collapsed manhole chamber and fit cover', description: 'Reinforce masonry shaft, seat heavy-duty frame, and clear debris from line.', priority: 'Critical', suggested_deadline_hours: 24 },
      { step_key: 'T3', department_code: 'ROAD', title: 'Compact cavity sub-base and resurface Park Street lane', description: 'Fill granular sub-base and restore flush asphalt surface around manhole.', priority: 'High', suggested_deadline_hours: 48 },
    ]),
    JSON.stringify([
      { task_step_key: 'T2', depends_on_step_key: 'T1', reason: 'Work zone must be safely barricaded before excavation begins.' },
      { task_step_key: 'T3', depends_on_step_key: 'T2', reason: 'Road resurfacing requires completed and cured manhole chamber.' },
    ]),
    JSON.stringify([
      { step_key: 'T1', hours: 4, rationale: 'Immediate public hazard containment' },
      { step_key: 'T2', hours: 24, rationale: 'Drainage structural restoration' },
      { step_key: 'T3', hours: 48, rationale: 'Surface reinstatement after curing' },
    ]),
    0.92,
    0,
    JSON.stringify(['All 3 recommended departments matched predefined responsibility registry.', 'DAG verified acyclic (3 nodes, 2 edges).']),
    'pending',
    null,
    null,
    isoOffset(-5)
  );

  // Tasks covering Completed, In Progress, Accepted, Pending, Blocked, and Overdue states!
  const insertTask = db.prepare(`
    INSERT INTO tasks (
      id, complaint_id, department_id, assigned_officer_id, sequence_order, title, description,
      priority, status, deadline, progress_notes, completion_report, evidence_url,
      started_at, completed_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tasks = [
    // Complaint 01: T1 Completed, T2 In Progress (OVERDUE), T3 Completed, T4 Blocked on T2!
    {
      id: 'task-d01-1',
      complaint_id: 'cmp-demo-01',
      department_id: 'dept-water',
      assigned_officer_id: 'user-water',
      sequence_order: 1,
      title: 'Inspect underground water main & isolate pressure',
      description: 'Conduct acoustic leak localization and isolate sector valve at Block EP.',
      priority: 'Critical',
      status: 'Completed',
      deadline: isoOffset(-48),
      progress_notes: 'Acoustic survey pinpointed 150mm CI pipe joint fracture at 1.4m depth.',
      completion_report: 'Sector valve isolated and excavation zone marked for repair crew.',
      evidence_url: '',
      started_at: isoOffset(-68),
      completed_at: isoOffset(-56),
      created_at: isoOffset(-70),
      updated_at: isoOffset(-56),
    },
    {
      id: 'task-d01-2',
      complaint_id: 'cmp-demo-01',
      department_id: 'dept-water',
      assigned_officer_id: 'user-water',
      sequence_order: 2,
      title: 'Repair leaking underground pipeline & pressure-test',
      description: 'Replace fractured pipe collar and perform hydrostatic pressure verification.',
      priority: 'Critical',
      status: 'In Progress',
      deadline: isoOffset(-12), // OVERDUE! Blocking Road Maintenance!
      progress_notes: 'Replacement DI sleeve installed; awaiting final pressure gauge hold test.',
      completion_report: '',
      evidence_url: '',
      started_at: isoOffset(-50),
      completed_at: null,
      created_at: isoOffset(-70),
      updated_at: isoOffset(-4),
    },
    {
      id: 'task-d01-3',
      complaint_id: 'cmp-demo-01',
      department_id: 'dept-drain',
      assigned_officer_id: 'user-drain',
      sequence_order: 3,
      title: 'Inspect nearby storm drainage culvert',
      description: 'Verify roadside culvert integrity and clear washed silt.',
      priority: 'High',
      status: 'Completed',
      deadline: isoOffset(-24),
      progress_notes: 'Cleared 180kg washed-in sand from storm inlet.',
      completion_report: 'Stormwater culvert inspected and confirmed structurally sound.',
      evidence_url: '',
      started_at: isoOffset(-44),
      completed_at: isoOffset(-30),
      created_at: isoOffset(-70),
      updated_at: isoOffset(-30),
    },
    {
      id: 'task-d01-4',
      complaint_id: 'cmp-demo-01',
      department_id: 'dept-road',
      assigned_officer_id: 'user-road',
      sequence_order: 4,
      title: 'Restore sub-base and resurface damaged road',
      description: 'Compact sub-base aggregate and resurface two lanes with hot-mix asphalt.',
      priority: 'High',
      status: 'Blocked', // BLOCKED by task-d01-2!
      deadline: isoOffset(36),
      progress_notes: 'Waiting on Water Supply pipeline pressure-test sign-off before compaction.',
      completion_report: '',
      evidence_url: '',
      started_at: null,
      completed_at: null,
      created_at: isoOffset(-70),
      updated_at: isoOffset(-30),
    },

    // Complaint 02 (Bengali): Water Supply OVERDUE blocking Drainage & Road!
    {
      id: 'task-d02-1',
      complaint_id: 'cmp-demo-02',
      department_id: 'dept-water',
      assigned_officer_id: 'user-water',
      sequence_order: 1,
      title: 'Stop burst water main at Ballygunge Place',
      description: 'Shut distribution line and clamp ruptured joint.',
      priority: 'Critical',
      status: 'Accepted',
      deadline: isoOffset(-18), // OVERDUE #2 for Water Supply -> Triggers Department Bottleneck!
      progress_notes: 'Crew mobilized with dewatering pump.',
      completion_report: '',
      evidence_url: '',
      started_at: null,
      completed_at: null,
      created_at: isoOffset(-92),
      updated_at: isoOffset(-10),
    },
    {
      id: 'task-d02-2',
      complaint_id: 'cmp-demo-02',
      department_id: 'dept-drain',
      assigned_officer_id: 'user-drain',
      sequence_order: 2,
      title: 'De-silt blocked ward 68 storm drain & pump waterlogging',
      description: 'Clear choked gully pits once potable water flow stops.',
      priority: 'High',
      status: 'Blocked',
      deadline: isoOffset(14),
      progress_notes: 'Jetting truck on standby pending water main shutdown.',
      completion_report: '',
      evidence_url: '',
      started_at: null,
      completed_at: null,
      created_at: isoOffset(-92),
      updated_at: isoOffset(-92),
    },
    {
      id: 'task-d02-3',
      complaint_id: 'cmp-demo-02',
      department_id: 'dept-road',
      assigned_officer_id: 'user-road',
      sequence_order: 3,
      title: 'Patch water-damaged carriageway',
      description: 'Restore bitumen wearing course after drainage clearance.',
      priority: 'Medium',
      status: 'Blocked',
      deadline: isoOffset(60),
      progress_notes: '',
      completion_report: '',
      evidence_url: '',
      started_at: null,
      completed_at: null,
      created_at: isoOffset(-92),
      updated_at: isoOffset(-92),
    },

    // Complaint 03: Electricity OVERDUE + Public Safety Completed
    {
      id: 'task-d03-1',
      complaint_id: 'cmp-demo-03',
      department_id: 'dept-safety',
      assigned_officer_id: 'user-safety',
      sequence_order: 1,
      title: 'Cordon exposed feeder pillar near Behala school crossing',
      description: 'Install insulated barrier and warning signs.',
      priority: 'Critical',
      status: 'Completed',
      deadline: isoOffset(-50),
      progress_notes: 'Insulated fencing installed.',
      completion_report: 'Perimeter secured and pedestrian crossing marshaled.',
      evidence_url: '',
      started_at: isoOffset(-62),
      completed_at: isoOffset(-58),
      created_at: isoOffset(-63),
      updated_at: isoOffset(-58),
    },
    {
      id: 'task-d03-2',
      complaint_id: 'cmp-demo-03',
      department_id: 'dept-elec',
      assigned_officer_id: 'user-elec',
      sequence_order: 2,
      title: 'Replace feeder pillar lock & restore 6 LED streetlights',
      description: 'Repair burnt busbar fuse, lock enclosure, and restore illumination.',
      priority: 'High',
      status: 'In Progress',
      deadline: isoOffset(-8), // OVERDUE!
      progress_notes: '4 of 6 luminaires restored; procuring replacement 100A fuse block.',
      completion_report: '',
      evidence_url: '',
      started_at: isoOffset(-48),
      completed_at: null,
      created_at: isoOffset(-63),
      updated_at: isoOffset(-6),
    },

    // Complaint 04: ALL tasks Completed -> Pending Authorized Closure!
    {
      id: 'task-d04-1',
      complaint_id: 'cmp-demo-04',
      department_id: 'dept-sanit',
      assigned_officer_id: 'user-sanit',
      sequence_order: 1,
      title: 'Clear accumulated municipal waste at Gariahat Market lane',
      description: 'Remove solid waste piles blocking roadside gully pits.',
      priority: 'High',
      status: 'Completed',
      deadline: isoOffset(-72),
      progress_notes: '2.4 metric tons waste cleared.',
      completion_report: 'Lane swept, sanitized, and compactor schedule reinforced.',
      evidence_url: '',
      started_at: isoOffset(-114),
      completed_at: isoOffset(-96),
      created_at: isoOffset(-118),
      updated_at: isoOffset(-96),
    },
    {
      id: 'task-d04-2',
      complaint_id: 'cmp-demo-04',
      department_id: 'dept-drain',
      assigned_officer_id: 'user-drain',
      sequence_order: 2,
      title: 'Flush choked storm inlets and verify runoff flow',
      description: 'High-pressure jetting of Gariahat east lane drainage channel.',
      priority: 'High',
      status: 'Completed',
      deadline: isoOffset(-24),
      progress_notes: 'All 5 catch basins cleared.',
      completion_report: 'Normal gravity flow restored; ready for authorized administrative closure.',
      evidence_url: '',
      started_at: isoOffset(-80),
      completed_at: isoOffset(-2),
      created_at: isoOffset(-118),
      updated_at: isoOffset(-2),
    },

    // Complaint 06 (Resolved Bengali)
    {
      id: 'task-d06-1',
      complaint_id: 'cmp-demo-06',
      department_id: 'dept-sanit',
      assigned_officer_id: 'user-sanit',
      sequence_order: 1,
      title: 'Clear roadside waste on Dum Dum Station Road',
      description: 'Complete waste haulage and disinfectant spray.',
      priority: 'Medium',
      status: 'Completed',
      deadline: isoOffset(-180),
      progress_notes: 'Cleared in morning shift.',
      completion_report: 'Site cleared and bin replaced.',
      evidence_url: '',
      started_at: isoOffset(-230),
      completed_at: isoOffset(-210),
      created_at: isoOffset(-235),
      updated_at: isoOffset(-210),
    },
    {
      id: 'task-d06-2',
      complaint_id: 'cmp-demo-06',
      department_id: 'dept-elec',
      assigned_officer_id: 'user-elec',
      sequence_order: 2,
      title: 'Repair two non-functional lamp posts on Station Road',
      description: 'Replace LED drivers and test evening dusk sensor.',
      priority: 'Medium',
      status: 'Completed',
      deadline: isoOffset(-150),
      progress_notes: 'Drivers replaced.',
      completion_report: 'Both streetlamps verified operational after sunset.',
      evidence_url: '',
      started_at: isoOffset(-200),
      completed_at: isoOffset(-160),
      created_at: isoOffset(-235),
      updated_at: isoOffset(-160),
    },

    // Complaint 07 (Resolved)
    {
      id: 'task-d07-1',
      complaint_id: 'cmp-demo-07',
      department_id: 'dept-water',
      assigned_officer_id: 'user-water',
      sequence_order: 1,
      title: 'Flush Jadavpur 8B feeder main and run turbidity test',
      description: 'Seal utility trench puncture and confirm WHO turbidity standards.',
      priority: 'High',
      status: 'Completed',
      deadline: isoOffset(-240),
      progress_notes: 'Sample tested at 0.8 NTU.',
      completion_report: 'Clean water pressure restored across all 42 households.',
      evidence_url: '',
      started_at: isoOffset(-300),
      completed_at: isoOffset(-200),
      created_at: isoOffset(-305),
      updated_at: isoOffset(-200),
    },

    // Complaint 08 (Approved & Assigned — Pending + Blocked)
    {
      id: 'task-d08-1',
      complaint_id: 'cmp-demo-08',
      department_id: 'dept-drain',
      assigned_officer_id: 'user-drain',
      sequence_order: 1,
      title: 'Service submersible pumps & drain New Town underpass',
      description: 'Restore dual sump pumps and clear floor grating.',
      priority: 'High',
      status: 'Pending',
      deadline: isoOffset(18),
      progress_notes: '',
      completion_report: '',
      evidence_url: '',
      started_at: null,
      completed_at: null,
      created_at: isoOffset(-28),
      updated_at: isoOffset(-28),
    },
    {
      id: 'task-d08-2',
      complaint_id: 'cmp-demo-08',
      department_id: 'dept-elec',
      assigned_officer_id: 'user-elec',
      sequence_order: 2,
      title: 'Inspect and waterproof underpass lighting circuit',
      description: 'Replace damp-affected fixtures once standing water is pumped out.',
      priority: 'Medium',
      status: 'Blocked',
      deadline: isoOffset(42),
      progress_notes: 'Electrical safety requires dry floor prior to live circuit work.',
      completion_report: '',
      evidence_url: '',
      started_at: null,
      completed_at: null,
      created_at: isoOffset(-28),
      updated_at: isoOffset(-28),
    },

    // Complaint 09 (Resolved)
    {
      id: 'task-d09-1',
      complaint_id: 'cmp-demo-09',
      department_id: 'dept-sanit',
      assigned_officer_id: 'user-sanit',
      sequence_order: 1,
      title: 'Haul construction rubble from Tollygunge Phari',
      description: 'Remove leftover concrete fragments.',
      priority: 'Medium',
      status: 'Completed',
      deadline: isoOffset(-360),
      progress_notes: 'Rubble removed.',
      completion_report: 'Carriageway cleared for paving.',
      evidence_url: '',
      started_at: isoOffset(-410),
      completed_at: isoOffset(-370),
      created_at: isoOffset(-415),
      updated_at: isoOffset(-370),
    },
    {
      id: 'task-d09-2',
      complaint_id: 'cmp-demo-09',
      department_id: 'dept-road',
      assigned_officer_id: 'user-road',
      sequence_order: 2,
      title: 'Fill bus corridor potholes at Tollygunge Phari',
      description: 'Apply mastic asphalt patching and roll flush.',
      priority: 'Medium',
      status: 'Completed',
      deadline: isoOffset(-300),
      progress_notes: 'Compacted and cured.',
      completion_report: 'Bus corridor reopened cleanly.',
      evidence_url: '',
      started_at: isoOffset(-365),
      completed_at: isoOffset(-305),
      created_at: isoOffset(-415),
      updated_at: isoOffset(-305),
    },

    // Complaint 10 (Multi-dept Critical: Safety done, Water Pending, Electricity Blocked)
    {
      id: 'task-d10-1',
      complaint_id: 'cmp-demo-10',
      department_id: 'dept-safety',
      assigned_officer_id: 'user-safety',
      sequence_order: 1,
      title: 'Barricade leaning utility pole zone at Howrah Maidan',
      description: 'Keep pedestrian and bus lane clear of tilt arc.',
      priority: 'Critical',
      status: 'Completed',
      deadline: isoOffset(-40),
      progress_notes: 'Cone perimeter placed.',
      completion_report: 'Safe diversion corridor established.',
      evidence_url: '',
      started_at: isoOffset(-52),
      completed_at: isoOffset(-48),
      created_at: isoOffset(-53),
      updated_at: isoOffset(-48),
    },
    {
      id: 'task-d10-2',
      complaint_id: 'cmp-demo-10',
      department_id: 'dept-water',
      assigned_officer_id: 'user-water',
      sequence_order: 2,
      title: 'Repair leaking roadside fire hydrant valve',
      description: 'Stop subsurface soil washout around utility pole foundation.',
      priority: 'Critical',
      status: 'Pending',
      deadline: isoOffset(6),
      progress_notes: '',
      completion_report: '',
      evidence_url: '',
      started_at: null,
      completed_at: null,
      created_at: isoOffset(-53),
      updated_at: isoOffset(-48),
    },
    {
      id: 'task-d10-3',
      complaint_id: 'cmp-demo-10',
      department_id: 'dept-elec',
      assigned_officer_id: 'user-elec',
      sequence_order: 3,
      title: 'Re-plumb and concrete-anchor leaning utility pole',
      description: 'De-energize feeder, straighten pole, and pour concrete footing after hydrant repair.',
      priority: 'Critical',
      status: 'Blocked',
      deadline: isoOffset(28),
      progress_notes: 'Waiting for Water Supply hydrant leak stop so concrete can cure dry.',
      completion_report: '',
      evidence_url: '',
      started_at: null,
      completed_at: null,
      created_at: isoOffset(-53),
      updated_at: isoOffset(-53),
    },
  ];

  for (const t of tasks) {
    insertTask.run(
      t.id,
      t.complaint_id,
      t.department_id,
      t.assigned_officer_id,
      t.sequence_order,
      t.title,
      t.description,
      t.priority,
      t.status,
      t.deadline,
      t.progress_notes,
      t.completion_report,
      t.evidence_url,
      t.started_at,
      t.completed_at,
      t.created_at,
      t.updated_at
    );
  }

  // Task Dependencies (Real DAG edges!)
  const insertDep = db.prepare(`
    INSERT INTO task_dependencies (id, complaint_id, task_id, depends_on_task_id, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const deps = [
    ['dep-01-a', 'cmp-demo-01', 'task-d01-2', 'task-d01-1', 'Pressure must be isolated before pipe repair.', isoOffset(-70)],
    ['dep-01-b', 'cmp-demo-01', 'task-d01-4', 'task-d01-2', 'Road restoration cannot start until underground pipeline is repaired.', isoOffset(-70)],
    ['dep-01-c', 'cmp-demo-01', 'task-d01-4', 'task-d01-3', 'Drainage inspection must verify sub-base stability before paving.', isoOffset(-70)],
    ['dep-02-a', 'cmp-demo-02', 'task-d02-2', 'task-d02-1', 'Storm drain pumping requires burst water main shutoff first.', isoOffset(-92)],
    ['dep-02-b', 'cmp-demo-02', 'task-d02-3', 'task-d02-2', 'Road patching follows complete dewatering of carriageway.', isoOffset(-92)],
    ['dep-03-a', 'cmp-demo-03', 'task-d03-2', 'task-d03-1', 'Live electrical enclosure repair requires public safety perimeter.', isoOffset(-63)],
    ['dep-04-a', 'cmp-demo-04', 'task-d04-2', 'task-d04-1', 'Drainage jetting starts after solid waste clearance.', isoOffset(-118)],
    ['dep-08-a', 'cmp-demo-08', 'task-d08-2', 'task-d08-1', 'Electrical fixtures cannot be serviced while underpass is flooded.', isoOffset(-28)],
    ['dep-09-a', 'cmp-demo-09', 'task-d09-2', 'task-d09-1', 'Debris must be cleared before asphalt patching.', isoOffset(-415)],
    ['dep-10-a', 'cmp-demo-10', 'task-d10-2', 'task-d10-1', 'Safety perimeter must be active before hydrant work.', isoOffset(-53)],
    ['dep-10-b', 'cmp-demo-10', 'task-d10-3', 'task-d10-2', 'Utility pole concrete anchor requires hydrant leakage stopped.', isoOffset(-53)],
  ];
  for (const d of deps) {
    insertDep.run(d[0], d[1], d[2], d[3], d[4], d[5]);
  }

  // Activity Logs (mix of public citizen-visible logs and private departmental notes!)
  const insertLog = db.prepare(`
    INSERT INTO activity_logs (id, complaint_id, task_id, user_id, actor_name, actor_role, action, details, is_public, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const logs = [
    ['log-01', 'cmp-demo-01', null, 'user-citizen', 'Priya Dasgupta', 'citizen', 'Complaint Submitted', 'Citizen submitted complaint CRD-2026-0101 regarding underground pipeline leakage and road damage.', 1, isoOffset(-72)],
    ['log-02', 'cmp-demo-01', null, 'user-admin', 'Arindam Chakraborty', 'admin', 'Workflow Approved', 'Admin approved 3-department DAG workflow (Water Supply -> Drainage -> Road Maintenance).', 1, isoOffset(-70)],
    ['log-03', 'cmp-demo-01', 'task-d01-1', 'user-water', 'Eng. Debashis Mukherjee', 'officer', 'Task Completed', 'Pipeline leak localized and sector valve isolated. Downstream repair task unlocked.', 1, isoOffset(-56)],
    ['log-04', 'cmp-demo-01', 'task-d01-2', 'user-water', 'Eng. Debashis Mukherjee', 'officer', 'Internal Crew Note', 'Waiting on extra 150mm flange bolts from Salt Lake depot; overtime approved.', 0, isoOffset(-6)],
    ['log-05', 'cmp-demo-04', 'task-d04-2', 'user-drain', 'Eng. Subhajit Banerjee', 'officer', 'All Tasks Completed', 'Drainage clearance completed. Complaint moved to Pending Closure for Admin authorization.', 1, isoOffset(-2)],
    ['log-06', 'cmp-demo-05', null, null, 'CoordiAI Intelligence', 'system', 'AI Analysis Completed', 'Gemini structured analysis identified Public Safety, Drainage, and Road Maintenance (92% confidence). Awaiting Admin approval.', 1, isoOffset(-5)],
    ['log-07', 'cmp-demo-02', 'task-d02-1', 'user-water', 'Eng. Debashis Mukherjee', 'officer', 'Task Accepted', 'Water Supply team accepted Ballygunge Place water main repair.', 1, isoOffset(-10)],
    ['log-08', 'cmp-demo-10', 'task-d10-1', 'user-safety', 'Insp. Soumya Ghosh', 'officer', 'Task Completed', 'Hazard perimeter barricaded; Water Supply hydrant task automatically unlocked.', 1, isoOffset(-48)],
  ];
  for (const l of logs) {
    insertLog.run(l[0], l[1], l[2], l[3], l[4], l[5], l[6], l[7], l[8], l[9]);
  }

  // Initial Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, target_role, department_id, complaint_id, task_id, severity, title, message, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);
  const notifs = [
    ['notif-01', null, 'admin', null, 'cmp-demo-05', null, 'info', 'AI Workflow Ready for Approval', 'CRD-2026-0105 (Park Street sinkhole) analyzed by Gemini with 92% confidence. Review and approve 3-department DAG.', isoOffset(-5)],
    ['notif-02', null, 'admin', null, 'cmp-demo-04', null, 'info', 'Complaint Ready for Authorized Closure', 'All departmental tasks for CRD-2026-0104 (Gariahat drain & waste) are completed. Admin closure sign-off required.', isoOffset(-2)],
    ['notif-03', null, 'admin', null, 'cmp-demo-01', 'task-d01-2', 'critical', 'Bottleneck Detected: Water Supply Overdue', 'Water Supply Department has 2 overdue tasks blocking downstream Road Maintenance and Drainage workflows.', isoOffset(-3)],
    ['notif-04', null, 'officer', 'dept-water', 'cmp-demo-01', 'task-d01-2', 'critical', 'Overdue Task Blocking Road Maintenance', 'Pipeline repair for CRD-2026-0101 is past deadline and blocking Road Maintenance resurfacing.', isoOffset(-3)],
    ['notif-05', null, 'officer', 'dept-road', 'cmp-demo-01', 'task-d01-4', 'warning', 'Task Waiting on Prerequisite', 'Road restoration for CRD-2026-0101 remains blocked until Water Supply completes pipeline repair.', isoOffset(-12)],
    ['notif-06', null, 'officer', 'dept-elec', 'cmp-demo-03', 'task-d03-2', 'warning', 'Task Deadline Exceeded', 'Behala Chowrasta streetlight restoration (CRD-2026-0103) has exceeded its SLA deadline.', isoOffset(-4)],
  ];
  for (const n of notifs) {
    insertNotif.run(n[0], n[1], n[2], n[3], n[4], n[5], n[6], n[7], n[8], n[9]);
  }
}

initSchema();
seedDemoData(false);
