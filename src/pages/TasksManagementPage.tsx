import React, { useEffect, useState, useCallback } from 'react';
import { Plus, RefreshCw, Lock, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  apiRequest,
  formatRelativeDeadline,
  getStatusTextClass,
  getUrgencyTextClass,
} from '../lib/api';
import type { WorkflowTask, Department, ComplaintSummary } from '../types';

interface TasksManagementPageProps {
  onNavigate: (route: string) => void;
}

export function TasksManagementPage({ onNavigate }: TasksManagementPageProps) {
  const [tasks, setTasks] = useState<WorkflowTask[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [complaints, setComplaints] = useState<ComplaintSummary[]>([]);
  const [deptFilter, setDeptFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(false);
  const [newComplaintId, setNewComplaintId] = useState('');
  const [newDeptId, setNewDeptId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPriority, setNewPriority] = useState<'Low' | 'Medium' | 'High' | 'Critical'>('High');
  const [newDeadlineHours, setNewDeadlineHours] = useState(24);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [taskRes, deptRes, cmpRes] = await Promise.all([
        apiRequest<{ tasks: WorkflowTask[] }>(
          `/api/tasks?departmentId=${encodeURIComponent(deptFilter)}&status=${encodeURIComponent(statusFilter)}`
        ),
        apiRequest<{ departments: Department[] }>('/api/departments'),
        apiRequest<{ complaints: ComplaintSummary[] }>('/api/complaints'),
      ]);
      setTasks(taskRes.tasks || []);
      setDepartments(deptRes.departments || []);
      const openComplaints = (cmpRes.complaints || []).filter((c) => c.status !== 'Resolved' && c.status !== 'Rejected');
      setComplaints(openComplaints);
      if (!newComplaintId && openComplaints.length > 0) setNewComplaintId(openComplaints[0].id);
      if (!newDeptId && (deptRes.departments || []).length > 0) setNewDeptId(deptRes.departments[0].id);
    } finally {
      setLoading(false);
    }
  }, [deptFilter, statusFilter, newComplaintId, newDeptId]);

  useEffect(() => {
    loadData().catch(() => {});
  }, [loadData]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const deadline = new Date(Date.now() + newDeadlineHours * 3600 * 1000).toISOString();
      await apiRequest('/api/tasks', {
        method: 'POST',
        body: {
          complaintId: newComplaintId,
          departmentId: newDeptId,
          title: newTitle,
          description: newDesc,
          priority: newPriority,
          deadline,
        },
      });
      setFeedback('New departmental task assigned and department notified.');
      setShowCreate(false);
      setNewTitle('');
      setNewDesc('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Interdepartmental Task Management
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Monitor, filter, and assign tasks across all civic departments with live SLA deadline tracking.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {showCreate ? 'Cancel' : 'Assign Manual Task'}
          </button>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {showCreate && (
        <form onSubmit={handleCreateTask} className="bg-white border border-blue-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Assign Manual Departmental Task
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Complaint *</label>
              <select
                value={newComplaintId}
                onChange={(e) => setNewComplaintId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {complaints.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.tracking_id} — {c.title.slice(0, 48)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department *</label>
              <select
                value={newDeptId}
                onChange={(e) => setNewDeptId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Task Title *</label>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Concrete field action required"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as typeof newPriority)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SLA Window (Hours)</label>
              <input
                type="number"
                min={2}
                max={336}
                value={newDeadlineHours}
                onChange={(e) => setNewDeadlineHours(Number(e.target.value) || 24)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Instructions</label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Optional crew instructions"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              Dispatch Task
            </button>
          </div>
        </form>
      )}

      {/* Filter Toolbar + Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All Task Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Accepted">Accepted</option>
              <option value="In Progress">In Progress</option>
              <option value="Blocked">Blocked</option>
              <option value="Overdue">Overdue SLA</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">{tasks.length} task(s)</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Case & Step</th>
                <th className="py-3 px-4">Task & Department</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">SLA Deadline</th>
                <th className="py-3 px-4 text-right">Workflow</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {tasks.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    {loading ? 'Loading tasks...' : 'No tasks match your filter.'}
                  </td>
                </tr>
              ) : (
                tasks.map((t) => {
                  const dl = formatRelativeDeadline(t.deadline, t.status === 'Completed');
                  const unfinishedPrereqs = (t.prerequisites || []).filter(
                    (p) => p.prereq_status !== 'Completed'
                  );
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 whitespace-nowrap align-top">
                        <p className="font-mono text-xs font-semibold text-slate-900">{t.tracking_id}</p>
                        <p className="text-xs text-slate-500">Step #{t.sequence_order}</p>
                      </td>
                      <td className="py-3 px-4 align-top max-w-md">
                        <p className="font-medium text-slate-900">{t.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {t.department_name} · {t.officer_name || 'Department Queue'}
                        </p>
                        {t.status === 'Blocked' && unfinishedPrereqs.length > 0 && (
                          <p className="text-xs text-amber-700 mt-1 inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            Waiting on {unfinishedPrereqs[0].prereq_department_name}
                          </p>
                        )}
                      </td>
                      <td className={`py-3 px-4 text-xs align-top whitespace-nowrap ${getUrgencyTextClass(t.priority)}`}>
                        {t.priority}
                      </td>
                      <td className={`py-3 px-4 text-xs align-top whitespace-nowrap ${getStatusTextClass(t.status)}`}>
                        {t.status}
                      </td>
                      <td
                        className={`py-3 px-4 font-mono text-xs align-top whitespace-nowrap tabular-nums ${
                          dl.isOverdue ? 'text-red-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {dl.label}
                      </td>
                      <td className="py-3 px-4 text-right align-top whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/admin/complaints/${t.complaint_id}`)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          Open Case
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
