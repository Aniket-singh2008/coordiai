export type UserRole = 'admin' | 'officer' | 'citizen';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  departmentId: string | null;
  departmentCode: string | null;
  departmentName: string | null;
  phone?: string;
}

export interface DemoAccount {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  department_code: string | null;
  department_name: string | null;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  description: string;
  responsibilities: string[];
  head_officer_name: string;
  contact_email: string;
  sla_hours: number;
  total_tasks?: number;
  completed_tasks?: number;
  blocked_tasks?: number;
  overdue_tasks?: number;
  officer_count?: number;
  created_at?: string;
}

export interface ComplaintSummary {
  id: string;
  tracking_id: string;
  citizen_id: string | null;
  citizen_name: string;
  contact_number: string;
  title: string;
  description: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  location_verified: number;
  category: string;
  urgency: 'Low' | 'Medium' | 'High' | 'Critical';
  status: string;
  detected_language: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  ai_confidence?: number | null;
  ai_approval_status?: string | null;
  ai_manual_review?: number | null;
  total_tasks?: number;
  completed_tasks?: number;
  blocked_tasks?: number;
  overdue_tasks?: number;
}

export interface AiAnalysis {
  id: string;
  complaint_id: string;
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
  approval_status: 'pending' | 'approved' | 'modified_and_approved' | 'rejected';
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at?: string;
}

export interface TaskPrerequisite {
  task_id: string;
  depends_on_task_id: string;
  reason: string;
  prereq_title: string;
  prereq_status: string;
  prereq_department_name: string;
}

export interface WorkflowTask {
  id: string;
  complaint_id: string;
  department_id: string;
  department_name: string;
  department_code: string;
  assigned_officer_id: string | null;
  officer_name?: string | null;
  sequence_order: number;
  title: string;
  description: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  status: 'Pending' | 'Blocked' | 'Accepted' | 'In Progress' | 'Completed';
  deadline: string;
  progress_notes: string;
  completion_report: string;
  evidence_url: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  tracking_id?: string;
  complaint_title?: string;
  complaint_location?: string;
  complaint_urgency?: string;
  is_demo?: number;
  is_overdue?: boolean;
  prerequisites?: TaskPrerequisite[];
}

export interface TaskDependency {
  id: string;
  complaint_id: string;
  task_id: string;
  depends_on_task_id: string;
  reason: string;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  complaint_id: string | null;
  task_id: string | null;
  tracking_id?: string | null;
  actor_name?: string;
  actor_role: string;
  action: string;
  details: string;
  is_public?: number;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  target_role: string;
  department_id: string | null;
  complaint_id: string | null;
  task_id: string | null;
  tracking_id?: string | null;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface ComplaintAttachment {
  id: string;
  complaint_id: string;
  task_id: string | null;
  file_name: string;
  mime_type: string;
  file_path: string;
  attachment_type: 'complaint_photo' | 'task_evidence';
  created_at: string;
}

export interface AnalyticsResponse {
  kpis: {
    totalComplaints: number;
    pendingComplaints: number;
    resolvedComplaints: number;
    awaitingApproval: number;
    pendingClosure: number;
    activeTasks: number;
    overdueTasks: number;
    blockedTasks: number;
    completedTasks: number;
    totalDepartments: number;
    activeBottlenecks: number;
  };
  charts: {
    byCategory: Array<{ name: string; count: number }>;
    byDepartment: Array<{
      code: string;
      name: string;
      complaints: number;
      totalTasks: number;
      completed: number;
      active: number;
      blocked: number;
      overdue: number;
    }>;
    monthlyTrends: Array<{ month: string; submitted: number; resolved: number }>;
    byStatus: Array<{ name: string; value: number }>;
  };
  bottlenecks: {
    overdueTasks: Array<{
      id: string;
      title: string;
      complaint_id: string;
      tracking_id: string;
      complaint_title: string;
      department_id: string;
      department_name: string;
      department_code: string;
      status: string;
      priority: string;
      deadline: string;
      hours_overdue: number;
      blocking_count: number;
    }>;
    blockedTasks: Array<{
      id: string;
      title: string;
      complaint_id: string;
      tracking_id: string;
      department_name: string;
      department_code: string;
      deadline: string;
      blocked_by: Array<{
        task_id: string;
        title: string;
        department_name: string;
        status: string;
        is_overdue: boolean;
      }>;
    }>;
    departmentBottlenecks: Array<{
      department_id: string;
      department_name: string;
      department_code: string;
      overdue_count: number;
      blocking_downstream_count: number;
      severity: 'warning' | 'critical';
      reason: string;
    }>;
    delayedComplaints: Array<{
      complaint_id: string;
      tracking_id: string;
      title: string;
      urgency: string;
      overdue_tasks: number;
      blocked_tasks: number;
      primary_blocker_department: string;
    }>;
  };
  recentComplaints: ComplaintSummary[];
  urgentComplaints: ComplaintSummary[];
  recentActivity: ActivityLog[];
  mapComplaints: Array<{
    id: string;
    tracking_id: string;
    title: string;
    location: string;
    latitude: number | null;
    longitude: number | null;
    location_verified: number;
    category: string;
    urgency: 'Low' | 'Medium' | 'High' | 'Critical';
    status: string;
    is_demo: number;
    created_at: string;
    department_codes: string | null;
    department_names: string | null;
  }>;
}
