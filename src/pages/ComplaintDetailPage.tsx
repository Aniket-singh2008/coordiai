import { useEffect, useState, useCallback } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  RefreshCw,
  ShieldCheck,
  MapPin,
  FileImage,
  XCircle,
  Loader2,
} from 'lucide-react';
import {
  apiRequest,
  formatDateTime,
  formatRelativeDeadline,
  getStatusTextClass,
  getUrgencyTextClass,
} from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { DagVisualizer } from '../components/DagVisualizer';
import type {
  ComplaintSummary,
  AiAnalysis,
  WorkflowTask,
  TaskDependency,
  ActivityLog,
  ComplaintAttachment,
  Department,
} from '../types';

interface ComplaintDetailPageProps {
  complaintId: string;
  onNavigate: (route: string) => void;
}

interface ComplaintDetailResponse {
  complaint: ComplaintSummary;
  aiAnalysis: AiAnalysis | null;
  tasks: WorkflowTask[];
  dependencies: TaskDependency[];
  activityLogs: ActivityLog[];
  attachments: ComplaintAttachment[];
}

interface DraftTask {
  step_key: string;
  department_code: string;
  title: string;
  description: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  deadline_hours: number;
}

interface DraftDependency {
  task_step_key: string;
  depends_on_step_key: string;
  reason: string;
}

export function ComplaintDetailPage({ complaintId, onNavigate }: ComplaintDetailPageProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [data, setData] = useState<ComplaintDetailResponse | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Editable workflow draft state (populated from Gemini AI analysis, customizable by Admin)
  const [draftTasks, setDraftTasks] = useState<DraftTask[]>([]);
  const [draftDeps, setDraftDeps] = useState<DraftDependency[]>([]);
  const [draftModified, setDraftModified] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [closureNotes, setClosureNotes] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, deptRes] = await Promise.all([
        apiRequest<ComplaintDetailResponse>(`/api/complaints/${encodeURIComponent(complaintId)}`),
        apiRequest<{ departments: Department[] }>('/api/departments'),
      ]);
      setData(detail);
      setDepartments(deptRes.departments || []);

      if (detail.aiAnalysis && detail.tasks.length === 0) {
        setDraftTasks(
          detail.aiAnalysis.recommended_tasks.map((t) => ({
            step_key: t.step_key,
            department_code: t.department_code,
            title: t.title,
            description: t.description,
            priority: t.priority,
            deadline_hours: t.suggested_deadline_hours,
          }))
        );
        setDraftDeps(
          detail.aiAnalysis.dependencies.map((d) => ({
            task_step_key: d.task_step_key,
            depends_on_step_key: d.depends_on_step_key,
            reason: d.reason,
          }))
        );
        setDraftModified(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load complaint details.');
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleRerunGemini = async () => {
    setBusyAction('analyze');
    setActionError(null);
    setActionMessage(null);
    try {
      await apiRequest(`/api/complaints/${encodeURIComponent(complaintId)}/analyze`, {
        method: 'POST',
      });
      setActionMessage('Gemini AI re-analysis completed. Review the updated workflow below.');
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gemini re-analysis failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveWorkflow = async () => {
    setBusyAction('approve');
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await apiRequest<{ createdTasksCount: number; dependenciesCount: number }>(
        `/api/complaints/${encodeURIComponent(complaintId)}/approve-workflow`,
        {
          method: 'POST',
          body: {
            tasks: draftTasks,
            dependencies: draftDeps,
            modified: draftModified,
          },
        }
      );
      setActionMessage(
        `Workflow approved! Dispatched ${res.createdTasksCount} departmental tasks with ${res.dependenciesCount} dependency rule(s).`
      );
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Workflow approval failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRejectRecommendation = async (rejectComplaint = false) => {
    setBusyAction('reject');
    setActionError(null);
    setActionMessage(null);
    try {
      await apiRequest(`/api/complaints/${encodeURIComponent(complaintId)}/reject`, {
        method: 'POST',
        body: {
          rejectComplaint,
          reason: rejectComplaint
            ? 'Complaint rejected during administrative verification.'
            : 'AI recommendation rejected; manual task editing requested.',
        },
      });
      setActionMessage(
        rejectComplaint ? 'Complaint marked Rejected.' : 'AI recommendation rejected for manual workflow revision.'
      );
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAuthorizeClosure = async () => {
    setBusyAction('close');
    setActionError(null);
    setActionMessage(null);
    try {
      await apiRequest(`/api/complaints/${encodeURIComponent(complaintId)}/authorize-closure`, {
        method: 'POST',
        body: { closureNotes },
      });
      setActionMessage('Authorized closure completed! Complaint is now officially Resolved and citizen notified.');
      await loadDetail();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Closure failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const addDraftTask = () => {
    const nextIdx = draftTasks.length + 1;
    setDraftTasks([
      ...draftTasks,
      {
        step_key: `T${nextIdx}`,
        department_code: departments[0]?.code || 'WATER',
        title: '',
        description: '',
        priority: 'Medium',
        deadline_hours: 24,
      },
    ]);
    setDraftModified(true);
  };

  const removeDraftTask = (stepKey: string) => {
    setDraftTasks(draftTasks.filter((t) => t.step_key !== stepKey));
    setDraftDeps(draftDeps.filter((d) => d.task_step_key !== stepKey && d.depends_on_step_key !== stepKey));
    setDraftModified(true);
  };

  const addDraftDep = () => {
    if (draftTasks.length < 2) return;
    setDraftDeps([
      ...draftDeps,
      {
        task_step_key: draftTasks[draftTasks.length - 1].step_key,
        depends_on_step_key: draftTasks[0].step_key,
        reason: 'Sequential prerequisite',
      },
    ]);
    setDraftModified(true);
  };

  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        Loading complaint intelligence record...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => onNavigate(isAdmin ? '/admin' : '/officer')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </button>
        <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error || 'Complaint record not found.'}
        </div>
      </div>
    );
  }

  const { complaint, aiAnalysis, tasks, dependencies, activityLogs, attachments } = data;
  const allTasksCompleted = tasks.length > 0 && tasks.every((t) => t.status === 'Completed');
  const canApproveWorkflow = isAdmin && tasks.length === 0 && complaint.status !== 'Rejected';

  return (
    <div className="space-y-6">
      {/* Breadcrumb Back Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onNavigate(isAdmin ? '/admin' : '/officer')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {isAdmin ? 'Admin Dashboard' : 'Department Queue'}
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate(`/track?id=${encodeURIComponent(complaint.tracking_id)}`)}
            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            Public Tracking View
          </button>
          {isAdmin && tasks.length === 0 && (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleRerunGemini}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
            >
              {busyAction === 'analyze' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {aiAnalysis ? 'Re-run Gemini Analysis' : 'Run Gemini Analysis'}
            </button>
          )}
        </div>
      </div>

      {actionMessage && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{actionMessage}</span>
        </div>
      )}
      {actionError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Complaint Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
              <span className="font-semibold text-slate-900">{complaint.tracking_id}</span>
              <span>·</span>
              <span>{complaint.category}</span>
              <span>·</span>
              <span className={getUrgencyTextClass(complaint.urgency)}>{complaint.urgency} Urgency</span>
              <span>·</span>
              <span>Language: {complaint.detected_language}</span>
              {complaint.is_demo === 1 && (
                <>
                  <span>·</span>
                  <span>Demo Sample</span>
                </>
              )}
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-slate-900">{complaint.title}</h1>
            <p className="mt-2.5 text-sm text-slate-700 leading-relaxed max-w-4xl">{complaint.description}</p>
          </div>

          <div className="lg:text-right shrink-0">
            <p className="text-xs text-slate-500">Workflow Status</p>
            <p className={`mt-0.5 font-display text-lg ${getStatusTextClass(complaint.status)}`}>
              {complaint.status}
            </p>
            <p className="mt-1 text-xs text-slate-500">Submitted {formatDateTime(complaint.created_at)}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-slate-600">
          <div>
            <span className="text-slate-400 block">Reported By</span>
            <span className="font-medium text-slate-900">
              {complaint.citizen_name} ({complaint.contact_number})
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Location</span>
            <span className="font-medium text-slate-900 inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-slate-400" />
              {complaint.location}
              {complaint.location_verified ? ' · Verified GPS' : ' · Unverified'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Coordinates</span>
            <span className="font-mono text-slate-700">
              {complaint.latitude !== null && complaint.longitude !== null
                ? `${complaint.latitude.toFixed(5)}, ${complaint.longitude.toFixed(5)}`
                : 'Not geocoded'}
            </span>
          </div>
        </div>

        {attachments.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-700 mb-2 flex items-center gap-1.5">
              <FileImage className="w-3.5 h-3.5 text-slate-500" />
              Uploaded Evidence & Photos ({attachments.length})
            </p>
            <div className="flex flex-wrap gap-3">
              {attachments.map((att) => (
                <a
                  key={att.id}
                  href={att.file_path}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-blue-700 bg-slate-50 border border-slate-200 hover:border-blue-300 rounded-md"
                >
                  {att.file_name} ({att.attachment_type === 'complaint_photo' ? 'Citizen Photo' : 'Officer Evidence'})
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Authorized Closure Banner (when all tasks completed and not yet Resolved) */}
      {isAdmin && allTasksCompleted && complaint.status !== 'Resolved' && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-emerald-950 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-700" />
                All Departmental Tasks Completed — Authorized Closure Required
              </h2>
              <p className="text-xs text-emerald-900 mt-1">
                Every assigned department has submitted completion reports. Verify outcomes and authorize official closure.
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={closureNotes}
              onChange={(e) => setClosureNotes(e.target.value)}
              placeholder="Optional official closure verification note..."
              className="flex-1 px-3.5 py-2 text-sm bg-white border border-emerald-300 rounded-lg"
            />
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleAuthorizeClosure}
              className="px-5 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              {busyAction === 'close' ? 'Authorizing...' : 'Approve Authorized Closure'}
            </button>
          </div>
        </div>
      )}

      {/* Gemini AI Intelligence Analysis Section */}
      {aiAnalysis && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Gemini Smart Complaint Intelligence
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Validated against the official municipal department responsibility database.
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-xs text-slate-500 tabular-nums">
                Confidence: <span className="font-semibold text-slate-900">{Math.round(aiAnalysis.confidence * 100)}%</span>
                {' · '}
                Status: <span className={getStatusTextClass(aiAnalysis.approval_status)}>{aiAnalysis.approval_status}</span>
              </p>
              {aiAnalysis.requires_manual_review && (
                <p className="text-xs text-amber-700 font-semibold mt-1">
                  Manual administrative review flagged
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-500">AI Problem Summary</p>
                <p className="mt-1 text-sm text-slate-800 leading-relaxed">{aiAnalysis.complaint_summary}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">Affected Civic Infrastructure</p>
                <p className="mt-1 text-sm text-slate-800">
                  {aiAnalysis.affected_infrastructure.join(' · ') || 'None specified'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500">Registry & DAG Validation Checks</p>
                <ul className="mt-1 space-y-1 text-xs text-slate-600">
                  {aiAnalysis.validation_notes.map((note, idx) => (
                    <li key={idx}>• {note}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-3">
              <p className="text-xs font-semibold text-slate-500">
                Department Responsibility Matching ({aiAnalysis.department_reasons.length})
              </p>
              {aiAnalysis.department_reasons.map((dr) => (
                <div key={dr.department_code} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{dr.department_name}</span>
                    <span className="font-mono text-xs text-blue-700">{dr.department_code}</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{dr.reason}</p>
                  {dr.matched_responsibilities.length > 0 && (
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Matched scope: {dr.matched_responsibilities.join(' · ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Admin Interactive Workflow Approval & Customization Editor (before dispatch) */}
      {canApproveWorkflow && (
        <div className="bg-white border border-blue-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Administrator Workflow Review & Dispatch
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Review or modify Gemini&apos;s recommended departmental tasks and DAG dependencies before official assignment.
              </p>
            </div>
            <button
              type="button"
              onClick={addDraftTask}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Task Step
            </button>
          </div>

          <div className="space-y-3">
            {draftTasks.map((dt, index) => (
              <div
                key={dt.step_key}
                className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 grid grid-cols-1 md:grid-cols-12 gap-3 items-start"
              >
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Step & Dept</label>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-blue-700">{dt.step_key}</span>
                    <select
                      value={dt.department_code}
                      onChange={(e) => {
                        const copy = [...draftTasks];
                        copy[index] = { ...copy[index], department_code: e.target.value };
                        setDraftTasks(copy);
                        setDraftModified(true);
                      }}
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      {departments.map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.code} — {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="md:col-span-5">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Task Title & Instructions</label>
                  <input
                    type="text"
                    value={dt.title}
                    onChange={(e) => {
                      const copy = [...draftTasks];
                      copy[index] = { ...copy[index], title: e.target.value };
                      setDraftTasks(copy);
                      setDraftModified(true);
                    }}
                    placeholder="Department task title"
                    className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md"
                  />
                  <input
                    type="text"
                    value={dt.description}
                    onChange={(e) => {
                      const copy = [...draftTasks];
                      copy[index] = { ...copy[index], description: e.target.value };
                      setDraftTasks(copy);
                      setDraftModified(true);
                    }}
                    placeholder="Execution details"
                    className="mt-1.5 w-full px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-600"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Priority</label>
                  <select
                    value={dt.priority}
                    onChange={(e) => {
                      const copy = [...draftTasks];
                      copy[index] = { ...copy[index], priority: e.target.value as DraftTask['priority'] };
                      setDraftTasks(copy);
                      setDraftModified(true);
                    }}
                    className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Critical">Critical</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Deadline (Hours)</label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={dt.deadline_hours}
                    onChange={(e) => {
                      const copy = [...draftTasks];
                      copy[index] = { ...copy[index], deadline_hours: Number(e.target.value) || 24 };
                      setDraftTasks(copy);
                      setDraftModified(true);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                  />
                </div>

                <div className="md:col-span-1 flex justify-end pt-5">
                  <button
                    type="button"
                    onClick={() => removeDraftTask(dt.step_key)}
                    className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                    title="Remove step"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Dependency Rules Editor */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">
                Task Dependencies (DAG Prerequisite Locks)
              </p>
              <button
                type="button"
                disabled={draftTasks.length < 2}
                onClick={addDraftDep}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Dependency Link
              </button>
            </div>

            {draftDeps.length === 0 ? (
              <p className="text-xs text-slate-500">
                No dependencies defined yet — all tasks will start in parallel.
              </p>
            ) : (
              <div className="space-y-2">
                {draftDeps.map((dep, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                  >
                    <select
                      value={dep.task_step_key}
                      onChange={(e) => {
                        const copy = [...draftDeps];
                        copy[idx] = { ...copy[idx], task_step_key: e.target.value };
                        setDraftDeps(copy);
                        setDraftModified(true);
                      }}
                      className="px-2 py-1 bg-white border border-slate-300 rounded font-mono"
                    >
                      {draftTasks.map((t) => (
                        <option key={t.step_key} value={t.step_key}>
                          {t.step_key} ({t.department_code})
                        </option>
                      ))}
                    </select>
                    <span className="text-slate-600 font-medium">must wait for</span>
                    <select
                      value={dep.depends_on_step_key}
                      onChange={(e) => {
                        const copy = [...draftDeps];
                        copy[idx] = { ...copy[idx], depends_on_step_key: e.target.value };
                        setDraftDeps(copy);
                        setDraftModified(true);
                      }}
                      className="px-2 py-1 bg-white border border-slate-300 rounded font-mono"
                    >
                      {draftTasks.map((t) => (
                        <option key={t.step_key} value={t.step_key}>
                          {t.step_key} ({t.department_code})
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={dep.reason}
                      onChange={(e) => {
                        const copy = [...draftDeps];
                        copy[idx] = { ...copy[idx], reason: e.target.value };
                        setDraftDeps(copy);
                        setDraftModified(true);
                      }}
                      placeholder="Operational rationale"
                      className="flex-1 min-w-[180px] px-2.5 py-1 bg-white border border-slate-200 rounded"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setDraftDeps(draftDeps.filter((_, i) => i !== idx));
                        setDraftModified(true);
                      }}
                      className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleRejectRecommendation(false)}
                className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Flag for Manual Revision
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleRejectRecommendation(true)}
                className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                Reject Complaint
              </button>
            </div>

            <button
              type="button"
              disabled={busyAction !== null || draftTasks.length === 0}
              onClick={handleApproveWorkflow}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {busyAction === 'approve'
                ? 'Dispatching Tasks...'
                : draftModified
                  ? 'Approve Modified Workflow & Dispatch'
                  : 'Approve AI Workflow & Dispatch Tasks'}
            </button>
          </div>
        </div>
      )}

      {/* Active DAG Visualization & Dispatched Tasks */}
      {tasks.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Active Dependency Workflow Graph (DAG)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Real-time task sequence and prerequisite locks across assigned departments.
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate(`/admin/workflows?complaintId=${encodeURIComponent(complaint.id)}`)}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Open Full DAG Editor →
              </button>
            )}
          </div>

          <DagVisualizer tasks={tasks} dependencies={dependencies} />

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Step</th>
                  <th className="py-2.5 px-4">Task & Department</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Deadline</th>
                  <th className="py-2.5 px-4">Progress / Completion Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tasks.map((t) => {
                  const dl = formatRelativeDeadline(t.deadline, t.status === 'Completed');
                  return (
                    <tr key={t.id}>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">#{t.sequence_order}</td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{t.title}</p>
                        <p className="text-xs text-slate-500">
                          {t.department_name} · {t.priority}
                        </p>
                      </td>
                      <td className={`py-3 px-4 text-xs whitespace-nowrap ${getStatusTextClass(t.status)}`}>
                        {t.status}
                      </td>
                      <td
                        className={`py-3 px-4 font-mono text-xs whitespace-nowrap ${
                          dl.isOverdue ? 'text-red-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {dl.label}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-sm">
                        {t.completion_report ? (
                          <p className="text-emerald-800">{t.completion_report}</p>
                        ) : t.progress_notes ? (
                          <p>{t.progress_notes}</p>
                        ) : (
                          <span className="text-slate-400">No notes yet</span>
                        )}
                        {t.evidence_url && (
                          <a
                            href={t.evidence_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-block mt-1 text-blue-700 hover:underline font-medium"
                          >
                            View Uploaded Evidence →
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audit Activity History */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-200">
          Complete Audit & Activity History
        </h2>
        <div className="mt-3 space-y-3">
          {activityLogs.map((log) => (
            <div key={log.id} className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs border-b last:border-b-0 border-slate-100 pb-2.5 last:pb-0">
              <div>
                <span className="font-semibold text-slate-900">{log.action}</span>
                <span className="text-slate-400 mx-1.5">·</span>
                <span className="text-slate-600">{log.actor_name || log.actor_role}</span>
                {log.is_public === 0 && (
                  <>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-amber-700 font-medium">Internal Note (Hidden from Citizen)</span>
                  </>
                )}
                <p className="text-slate-600 mt-0.5">{log.details}</p>
              </div>
              <span className="font-mono text-slate-400 whitespace-nowrap shrink-0">
                {formatDateTime(log.created_at)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
