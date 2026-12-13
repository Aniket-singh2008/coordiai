import fs from 'node:fs';
import { GoogleGenAI, Type } from '@google/genai';
import { db } from './db.ts';
import { detectCircularDependencies } from './workflow.ts';

export interface StructuredComplaintAnalysis {
  complaint_summary: string;
  detected_language: string;
  primary_category: string;
  urgency: 'Low' | 'Medium' | 'High' | 'Critical';
  location: string;
  affected_infrastructure: string[];
  recommended_departments: string[];
  department_reasons: Array<{
    department_code: string;
    department_name: string;
    reason: string;
    matched_responsibilities: string[];
  }>;
  recommended_tasks: Array<{
    step_key: string;
    department_code: string;
    title: string;
    description: string;
    priority: 'Low' | 'Medium' | 'High' | 'Critical';
    suggested_deadline_hours: number;
  }>;
  dependencies: Array<{
    task_step_key: string;
    depends_on_step_key: string;
    reason: string;
  }>;
  suggested_deadlines: Array<{
    step_key: string;
    hours: number;
    rationale: string;
  }>;
  confidence: number;
  requires_manual_review: boolean;
  validation_notes: string[];
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please add a valid Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function analyzeComplaintWithGemini(input: {
  title: string;
  description: string;
  location: string;
  category: string;
  urgency: string;
  imagePath?: string | null;
  imageMimeType?: string | null;
}): Promise<StructuredComplaintAnalysis> {
  const ai = createGeminiClient();

  const departments = db
    .prepare('SELECT id, code, name, description, responsibilities_json, sla_hours FROM departments ORDER BY code ASC')
    .all() as Array<{
    id: string;
    code: string;
    name: string;
    description: string;
    responsibilities_json: string;
    sla_hours: number;
  }>;

  const deptCatalog = departments.map((d) => ({
    code: d.code,
    name: d.name,
    sla_hours: d.sla_hours,
    responsibilities: JSON.parse(d.responsibilities_json) as string[],
  }));

  const validDeptByCode = new Map(deptCatalog.map((d) => [d.code.toUpperCase(), d]));

  const systemInstruction = `You are CoordiAI, a civic governance and interdepartmental coordination intelligence engine.
Your job is to analyze public civic complaints written in English, Bengali (বাংলা), or mixed Bengali-English (Banglish) and recommend a structured, dependency-aware multi-department resolution workflow.

IMPORTANT GOVERNANCE RULES:
1. You ONLY recommend workflows — an authorized municipal administrator will review and approve them before execution.
2. You MUST strictly choose department codes from the Official Department Responsibility Registry provided below.
3. Think carefully about real civil engineering execution order and dependencies:
   - Underground utility leaks (WATER) MUST be inspected and repaired BEFORE road resurfacing (ROAD) can begin.
   - Public safety hazard barricading (SAFETY) should precede excavation or live electrical repairs when safety risk exists.
   - Solid waste clearance (SANIT) should precede storm drain flushing (DRAIN) when waste blocks drains.
   - Drainage dewatering (DRAIN) should precede electrical fixture repairs in flooded subways/underpasses (ELEC).
4. Dependencies MUST form a Directed Acyclic Graph (DAG) with zero cycles. Use step keys T1, T2, T3, etc.
5. Set realistic suggested_deadline_hours aligned with each department's SLA hours and urgency.
6. Set confidence between 0.0 and 1.0 honestly — use lower confidence (< 0.72) if the complaint description is vague, ambiguous, or lacks clear infrastructure details.
7. Always respond in clear English for the structured workflow fields while preserving the detected_language accurately (e.g., "Bengali", "English", or "Bengali/English").`;

  const promptText = `OFFICIAL DEPARTMENT RESPONSIBILITY REGISTRY:
${JSON.stringify(deptCatalog, null, 2)}

CITIZEN COMPLAINT TO ANALYZE:
- Title: ${input.title}
- Description: ${input.description}
- Reported Location: ${input.location}
- Citizen Selected Category: ${input.category}
- Citizen Reported Urgency: ${input.urgency}

Analyze the complaint thoroughly, identify all impacted civic infrastructure and responsible departments from the registry, explain why each department is needed, generate an ordered sequence of concrete tasks (T1, T2, ...), and specify exact task dependencies (where task_step_key depends on depends_on_step_key).`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (input.imagePath && input.imageMimeType && fs.existsSync(input.imagePath)) {
    const allowedInlineMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (allowedInlineMimes.has(input.imageMimeType)) {
      const base64 = fs.readFileSync(input.imagePath).toString('base64');
      parts.push({
        inlineData: {
          mimeType: input.imageMimeType,
          data: base64,
        },
      });
    }
  }
  parts.push({ text: promptText });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          complaint_summary: { type: Type.STRING, description: 'Concise 1-2 sentence technical summary of the civic issue.' },
          detected_language: { type: Type.STRING, description: 'Detected language such as English, Bengali, or Bengali/English.' },
          primary_category: {
            type: Type.STRING,
            description: 'One of: Water Supply, Road Maintenance, Drainage, Electricity, Sanitation, Public Safety, Other',
          },
          urgency: {
            type: Type.STRING,
            description: 'One of: Low, Medium, High, Critical',
          },
          location: { type: Type.STRING, description: 'Extracted or normalized civic location string.' },
          affected_infrastructure: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'List of affected civic infrastructure assets.',
          },
          recommended_departments: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Array of valid department codes from the Official Registry (e.g., WATER, ROAD, DRAIN, ELEC, SANIT, SAFETY).',
          },
          department_reasons: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                department_code: { type: Type.STRING },
                department_name: { type: Type.STRING },
                reason: { type: Type.STRING },
                matched_responsibilities: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['department_code', 'department_name', 'reason', 'matched_responsibilities'],
            },
          },
          recommended_tasks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                step_key: { type: Type.STRING, description: 'Unique task key like T1, T2, T3.' },
                department_code: { type: Type.STRING, description: 'Valid department code from the registry.' },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                priority: { type: Type.STRING, description: 'One of: Low, Medium, High, Critical' },
                suggested_deadline_hours: { type: Type.INTEGER },
              },
              required: ['step_key', 'department_code', 'title', 'description', 'priority', 'suggested_deadline_hours'],
            },
          },
          dependencies: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                task_step_key: { type: Type.STRING, description: 'The dependent task that must wait.' },
                depends_on_step_key: { type: Type.STRING, description: 'The prerequisite task that must complete first.' },
                reason: { type: Type.STRING },
              },
              required: ['task_step_key', 'depends_on_step_key', 'reason'],
            },
          },
          suggested_deadlines: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                step_key: { type: Type.STRING },
                hours: { type: Type.INTEGER },
                rationale: { type: Type.STRING },
              },
              required: ['step_key', 'hours', 'rationale'],
            },
          },
          confidence: { type: Type.NUMBER, description: 'Confidence score between 0.0 and 1.0.' },
        },
        required: [
          'complaint_summary',
          'detected_language',
          'primary_category',
          'urgency',
          'location',
          'affected_infrastructure',
          'recommended_departments',
          'department_reasons',
          'recommended_tasks',
          'dependencies',
          'suggested_deadlines',
          'confidence',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini API returned an empty analysis payload.');
  }

  let parsed: Omit<StructuredComplaintAnalysis, 'requires_manual_review' | 'validation_notes'>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Failed to parse structured JSON from Gemini response.');
  }

  // Validate against predefined department responsibility database
  const validationNotes: string[] = [];
  let requiresManualReview = false;

  const normalizedUrgency = (['Low', 'Medium', 'High', 'Critical'].includes(parsed.urgency)
    ? parsed.urgency
    : 'Medium') as 'Low' | 'Medium' | 'High' | 'Critical';

  const validRecommendedDepts: string[] = [];
  for (const codeRaw of parsed.recommended_departments || []) {
    const code = String(codeRaw).toUpperCase().trim();
    if (validDeptByCode.has(code)) {
      if (!validRecommendedDepts.includes(code)) validRecommendedDepts.push(code);
    } else {
      validationNotes.push(`Filtered unrecognized department code "${codeRaw}" not in official registry.`);
      requiresManualReview = true;
    }
  }

  // Validate tasks against valid departments
  const validTasks: StructuredComplaintAnalysis['recommended_tasks'] = [];
  const stepKeys = new Set<string>();
  for (const t of parsed.recommended_tasks || []) {
    const code = String(t.department_code).toUpperCase().trim();
    const dept = validDeptByCode.get(code);
    if (!dept) {
      validationNotes.push(`Skipped AI task "${t.title}" targeting unknown department "${t.department_code}".`);
      requiresManualReview = true;
      continue;
    }
    const key = String(t.step_key || `T${validTasks.length + 1}`).trim();
    stepKeys.add(key);
    const priority = (['Low', 'Medium', 'High', 'Critical'].includes(t.priority)
      ? t.priority
      : normalizedUrgency) as 'Low' | 'Medium' | 'High' | 'Critical';
    const deadlineHours = Math.max(2, Math.min(336, Number(t.suggested_deadline_hours) || dept.sla_hours));

    validTasks.push({
      step_key: key,
      department_code: code,
      title: String(t.title || 'Department inspection').slice(0, 180),
      description: String(t.description || '').slice(0, 600),
      priority,
      suggested_deadline_hours: deadlineHours,
    });
    if (!validRecommendedDepts.includes(code)) {
      validRecommendedDepts.push(code);
    }
  }

  // Validate department_reasons against official registry
  const validReasons = (parsed.department_reasons || [])
    .filter((r) => validDeptByCode.has(String(r.department_code).toUpperCase().trim()))
    .map((r) => {
      const code = String(r.department_code).toUpperCase().trim();
      const dept = validDeptByCode.get(code)!;
      return {
        department_code: code,
        department_name: dept.name,
        reason: String(r.reason || ''),
        matched_responsibilities: Array.isArray(r.matched_responsibilities) ? r.matched_responsibilities : [],
      };
    });

  // Validate dependencies & guarantee acyclicity (DAG)
  let validDeps = (parsed.dependencies || []).filter(
    (d) =>
      stepKeys.has(d.task_step_key) &&
      stepKeys.has(d.depends_on_step_key) &&
      d.task_step_key !== d.depends_on_step_key
  );

  const cycleCheck = detectCircularDependencies(
    Array.from(stepKeys),
    validDeps.map((d) => ({ taskId: d.task_step_key, dependsOnTaskId: d.depends_on_step_key }))
  );

  if (cycleCheck.hasCycle) {
    validationNotes.push(
      `Circular dependency detected in AI proposal (${cycleCheck.cyclePath.join(' -> ')}); flagged for manual admin review.`
    );
    requiresManualReview = true;
    // Strip the last edge in the cycle so the proposed draft remains safe until admin edits it
    const lastA = cycleCheck.cyclePath[cycleCheck.cyclePath.length - 2];
    const lastB = cycleCheck.cyclePath[cycleCheck.cyclePath.length - 1];
    validDeps = validDeps.filter((d) => !(d.depends_on_step_key === lastA && d.task_step_key === lastB));
  } else {
    validationNotes.push(`DAG verified acyclic (${validTasks.length} tasks, ${validDeps.length} dependencies).`);
  }

  const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0.5));
  if (confidence < 0.72) {
    requiresManualReview = true;
    validationNotes.push(
      `AI confidence (${Math.round(confidence * 100)}%) is below the 72% threshold; manual administrative review is required.`
    );
  } else {
    validationNotes.push(
      `All ${validRecommendedDepts.length} recommended department(s) validated against official responsibility registry.`
    );
  }

  return {
    complaint_summary: String(parsed.complaint_summary || input.title),
    detected_language: String(parsed.detected_language || 'English'),
    primary_category: String(parsed.primary_category || input.category),
    urgency: normalizedUrgency,
    location: String(parsed.location || input.location),
    affected_infrastructure: Array.isArray(parsed.affected_infrastructure) ? parsed.affected_infrastructure : [],
    recommended_departments: validRecommendedDepts,
    department_reasons: validReasons,
    recommended_tasks: validTasks,
    dependencies: validDeps,
    suggested_deadlines: Array.isArray(parsed.suggested_deadlines) ? parsed.suggested_deadlines : [],
    confidence,
    requires_manual_review: requiresManualReview,
    validation_notes: validationNotes,
  };
}
