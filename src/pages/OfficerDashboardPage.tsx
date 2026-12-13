import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  Lock,
  Upload,
  AlertTriangle,
  RefreshCw,
  FileText,
  ArrowRight,
} from 'lucide-react';
import {
  apiRequest,
  formatRelativeDeadline,
  getStatusTextClass,
  getUrgencyTextClass,
} from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { WorkflowTask } from '../types';

interface OfficerDashboardPageProps {
  onNavigate: (route: string) => void;
}

export function OfficerDashboardPage({ onNavigate }: OfficerDashboardPageProps) {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<WorkflowTask[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [selectedTask, setSelectedTask] = useState<WorkflowTask | null>(null);

  const [progressNotes, setProgressNotes] = useState('');
  const [completionReport, setCompletionReport] = useState('');
  const [isPublicNote, setIsPublicNote] = useState(false);
  const [evidenceDataUrl, setEvidenceDataUrl] = useState<string | null>(null);
  const [evidenceFileName, setEvidenceFileName] = useState('');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ tasks: WorkflowTask[] }>('/api/tasks');
      setTasks(res.tasks || []);
      if (selectedTask) {
        const refreshed = (res.tasks || []).find((t) => t.id === selectedTask.id) || null;
        setSelectedTask(refreshed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load department tasks.');
    } finally {
      setLoading(false);
    }
  }, [selectedTask?.id]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const openTaskDrawer = (task: WorkflowTask) => {
    setSelectedTask(task);
    setProgressNotes(task.progress_notes || '');
    setCompletionReport(task.completion_report || '');
    setEvidenceDataUrl(null);
    setEvidenceFileName('');
    setFeedback(null);
    setError(null);
  };

  const handleEvidenceFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Evidence file exceeds 4 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setEvidenceDataUrl(String(reader.result || ''));
      setEvidenceFileName(file.name);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const updateTask = async (nextStatus?: WorkflowTask['status']) => {
    if (!selectedTask) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        status: string;
        unlockedTaskIds: string[];
        complaintStatus: string;
      }>(`/api/tasks/${encodeURIComponent(selectedTask.id)}`, {
        method: 'PATCH',
        body: {
          status: nextStatus || selectedTask.status,
          progressNotes,
          completionReport,
          isPublicNote,
          evidenceDataUrl: evidenceDataUrl || undefined,
          evidenceFileName: evidenceFileName || undefined,
        },
      });

      const unlockMsg =
        res.unlockedTaskIds.length > 0
          ? ` Automatically unlocked ${res.unlockedTaskIds.length} dependent downstream task(s)!`
          : '';
      const closureMsg =
        res.complaintStatus === 'Pending Closure'
          ? ' All complaint tasks complete — forwarded to Administrator for Authorized Closure.'
          : '';
      setFeedback(`Saved (${res.status}).${unlockMsg}${closureMsg}`);
      setEvidenceDataUrl(null);
      setEvidenceFileName('');
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Task update failed.');
    } finally {
      setSaving(false);
    }
  };

  const counts = {
    total: tasks.length,
    pending: tasks.filter((t) => t.status === 'Pending').length,
    inProgress: tasks.filter((t) => t.status === 'Accepted' || t.status === 'In Progress').length,
    completed: tasks.filter((t) => t.status === 'Completed').length,
    blocked: tasks.filter((t) => t.status === 'Blocked').length,
    overdue: tasks.filter((t) => t.is_overdue).length,
  };

  const filteredTasks = tasks.filter((t) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'Overdue') return Boolean(t.is_overdue);
    if (statusFilter === 'In Progress') return t.status === 'Accepted' || t.status === 'In Progress';
    return t.status === statusFilter;
  });

  return (
    <div className="space-y-6">
      <section className="rounded-2xl civic-command-surface border border-slate-800 text-white overflow-hidden shadow-xl shadow-slate-900/15">
        <div className="h-1 bg-gradient-to-r from-sky-500 via-blue-500 to-emerald-400" />
        <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800/90">
          <div>
            <p className="text-xs font-mono font-semibold text-sky-400">
              DEPARTMENT OPERATIONS · {user?.departmentCode || 'DEPT'}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
              {user?.departmentName || 'Department Officer'} Desk
            </h1>
            <p className="text-sm text-slate-300 mt-1">
              Scoped strictly to your department&apos;s assigned tasks. Completing prerequisite tasks automatically unlocks downstream agencies.
            </p>
          </div>

          <button
            type="button"
            onClick={loadTasks}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap self-start"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Queue
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/90 bg-[#0A1326]/90">
          <div className="p-4 sm:p-5">
            <p className="text-xs text-slate-400">Assigned</p>
            <p className="mt-1 font-mono text-2xl font-bold bg-gradient-to-b from-white to-slate-300 bg-clip-text text-transparent tabular-nums">{counts.total}</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-slate-400">Pending</p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">{counts.pending}</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-slate-400">In Progress</p>
            <p className="mt-1 font-mono text-2xl font-bold text-sky-400 tabular-nums">{counts.inProgress}</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-slate-400">Completed</p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">{counts.completed}</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-slate-400">Blocked</p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-400 tabular-nums">{counts.blocked}</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-slate-400">Overdue</p>
            <p className="mt-1 font-mono text-2xl font-bold text-rose-400 tabular-nums">{counts.overdue}</p>
          </div>
        </div>
      </section>

      {/* Segmented Status Filter */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-200/70 rounded-lg w-fit">
        {['all', 'Pending', 'In Progress', 'Blocked', 'Overdue', 'Completed'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {st === 'all' ? 'All Tasks' : st}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Task Queue List */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="divide-y divide-slate-200">
            {filteredTasks.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                {loading ? 'Loading department queue...' : 'No tasks in this category for your department.'}
              </div>
            ) : (
              filteredTasks.map((task) => {
                const dl = formatRelativeDeadline(task.deadline, task.status === 'Completed');
                const isSelected = selectedTask?.id === task.id;
                const unfinishedPrereqs = (task.prerequisites || []).filter(
                  (p) => p.prereq_status !== 'Completed'
                );

                return (
                  <div
                    key={task.id}
                    onClick={() => openTaskDrawer(task)}
                    className={`p-4 cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
                          <span className="font-semibold text-slate-800">{task.tracking_id}</span>
                          <span>·</span>
                          <span>Step {task.sequence_order}</span>
                          <span>·</span>
                          <span className={getUrgencyTextClass(task.priority)}>{task.priority}</span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-slate-900">{task.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">{task.complaint_location}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`text-xs ${getStatusTextClass(task.status)}`}>{task.status}</span>
                        <p
                          className={`font-mono text-[11px] mt-1 ${
                            dl.isOverdue ? 'text-red-700 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {dl.label}
                        </p>
                      </div>
                    </div>

                    {task.status === 'Blocked' && unfinishedPrereqs.length > 0 && (
                      <div className="mt-2.5 p-2.5 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                        <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          Blocked waiting on <span className="font-semibold">{unfinishedPrereqs[0].prereq_department_name}</span>:{' '}
                          &ldquo;{unfinishedPrereqs[0].prereq_title}&rdquo; ({unfinishedPrereqs[0].prereq_status})
                        </span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Action & Execution Inspector */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sticky top-20">
          {!selectedTask ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Select a task from your department queue to accept work, update progress notes, upload evidence, or submit a completion report.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="pb-4 border-b border-slate-200">
                <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-500">
                  <span>{selectedTask.tracking_id} · Step {selectedTask.sequence_order}</span>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/admin/complaints/${selectedTask.complaint_id}`)}
                    className="inline-flex items-center gap-1 font-sans font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    Full Complaint
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
                <h2 className="mt-1.5 font-display text-lg font-bold text-slate-900">
                  {selectedTask.title}
                </h2>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{selectedTask.description}</p>
              </div>

              {feedback && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{feedback}</span>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {selectedTask.status === 'Blocked' ? (
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
                  <p className="font-semibold flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-amber-700" />
                    Dependency Lock Active — Cannot Start Yet
                  </p>
                  <p>
                    The CoordiAI workflow engine prevents this task from starting prematurely until all upstream
                    prerequisite departments complete their tasks. Once unlocked, you will receive an automatic notification.
                  </p>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => updateTask('In Progress')}
                    className="mt-2 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-white border border-amber-300 hover:bg-amber-100 rounded-md cursor-pointer"
                  >
                    Test Server Dependency Guard
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Progress Notes
                    </label>
                    <textarea
                      rows={3}
                      value={progressNotes}
                      onChange={(e) => setProgressNotes(e.target.value)}
                      placeholder="Log inspection findings, field crew status, or materials needed..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                    <label className="mt-1.5 inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isPublicNote}
                        onChange={(e) => setIsPublicNote(e.target.checked)}
                      />
                      Share this progress note on public citizen tracking log (unchecked = internal departmental note)
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Completion Report (Required when marking completed)
                    </label>
                    <textarea
                      rows={2}
                      value={completionReport}
                      onChange={(e) => setCompletionReport(e.target.value)}
                      placeholder="Summarize completed work and verification checks..."
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Supporting Evidence (Photo or PDF, max 4 MB)
                    </label>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        {evidenceFileName ? 'Replace File' : 'Upload Evidence'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          onChange={handleEvidenceFile}
                          className="hidden"
                        />
                      </label>
                      {evidenceFileName && (
                        <span className="text-xs text-blue-700 flex items-center gap-1 truncate">
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          {evidenceFileName}
                        </span>
                      )}
                    </div>
                    {selectedTask.evidence_url && (
                      <a
                        href={selectedTask.evidence_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block mt-1.5 text-xs text-blue-700 hover:underline"
                      >
                        View previously uploaded evidence →
                      </a>
                    )}
                  </div>

                  {/* Quick Status Action Buttons */}
                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2">
                    {selectedTask.status === 'Pending' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => updateTask('Accepted')}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
                      >
                        Accept Task
                      </button>
                    )}

                    {(selectedTask.status === 'Pending' || selectedTask.status === 'Accepted') && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => updateTask('In Progress')}
                        className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer"
                      >
                        Start Work (In Progress)
                      </button>
                    )}

                    {selectedTask.status !== 'Completed' && (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => updateTask(selectedTask.status)}
                          className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                        >
                          Save Notes
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => updateTask('Completed')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {saving ? 'Submitting...' : 'Mark Completed & Unlock Next'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
