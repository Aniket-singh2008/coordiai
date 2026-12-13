import React, { useEffect, useState, useCallback } from 'react';
import { GitBranch, Plus, Trash2, AlertTriangle, CheckCircle2, ArrowRight } from 'lucide-react';
import { apiRequest, formatRelativeDeadline, getStatusTextClass } from '../lib/api';
import { DagVisualizer } from '../components/DagVisualizer';
import type { ComplaintSummary, WorkflowTask, TaskDependency } from '../types';

interface WorkflowDagPageProps {
  initialComplaintId?: string;
  onNavigate: (route: string) => void;
}

export function WorkflowDagPage({ initialComplaintId, onNavigate }: WorkflowDagPageProps) {
  const [complaints, setComplaints] = useState<ComplaintSummary[]>([]);
  const [selectedComplaintId, setSelectedComplaintId] = useState<string>(initialComplaintId || '');
  const [tasks, setTasks] = useState<WorkflowTask[]>([]);
  const [dependencies, setDependencies] = useState<TaskDependency[]>([]);
  const [selectedTask, setSelectedTask] = useState<WorkflowTask | null>(null);

  const [newTaskId, setNewTaskId] = useState('');
  const [newPrereqId, setNewPrereqId] = useState('');
  const [newReason, setNewReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadComplaints = useCallback(async () => {
    const res = await apiRequest<{ complaints: ComplaintSummary[] }>('/api/complaints');
    const withTasks = res.complaints.filter((c) => Number(c.total_tasks || 0) > 0);
    setComplaints(withTasks);
    if (!selectedComplaintId && withTasks.length > 0) {
      setSelectedComplaintId(withTasks[0].id);
    }
  }, [selectedComplaintId]);

  const loadGraph = useCallback(async (cmpId: string) => {
    if (!cmpId) return;
    const detail = await apiRequest<{
      tasks: WorkflowTask[];
      dependencies: TaskDependency[];
    }>(`/api/complaints/${encodeURIComponent(cmpId)}`);
    setTasks(detail.tasks || []);
    setDependencies(detail.dependencies || []);
    setSelectedTask(detail.tasks?.[0] || null);
    if (detail.tasks && detail.tasks.length >= 2) {
      setNewPrereqId(detail.tasks[0].id);
      setNewTaskId(detail.tasks[detail.tasks.length - 1].id);
    }
  }, []);

  useEffect(() => {
    loadComplaints().catch(() => {});
  }, [loadComplaints]);

  useEffect(() => {
    if (selectedComplaintId) {
      loadGraph(selectedComplaintId).catch(() => {});
    }
  }, [selectedComplaintId, loadGraph]);

  const handleAddDependency = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/api/dependencies', {
        method: 'POST',
        body: {
          complaintId: selectedComplaintId,
          taskId: newTaskId,
          dependsOnTaskId: newPrereqId,
          reason: newReason || 'Administrator enforced dependency sequence',
        },
      });
      setMessage('Dependency added and task blocking states recomputed.');
      setNewReason('');
      await loadGraph(selectedComplaintId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add dependency.');
    }
  };

  const handleRemoveDependency = async (depId: string) => {
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ unlockedTaskIds: string[] }>(`/api/dependencies/${encodeURIComponent(depId)}`, {
        method: 'DELETE',
      });
      setMessage(
        res.unlockedTaskIds.length > 0
          ? `Dependency removed. ${res.unlockedTaskIds.length} downstream task(s) automatically unlocked!`
          : 'Dependency removed and graph recomputed.'
      );
      await loadGraph(selectedComplaintId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove dependency.');
    }
  };

  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const currentComplaint = complaints.find((c) => c.id === selectedComplaintId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Dependency Workflow Engine (DAG)
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Visualize interdepartmental execution sequences, inspect active prerequisite locks, and test circular dependency protection.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={selectedComplaintId}
            onChange={(e) => {
              setSelectedComplaintId(e.target.value);
              setError(null);
              setMessage(null);
            }}
            className="px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg max-w-md"
          >
            {complaints.map((c) => (
              <option key={c.id} value={c.id}>
                {c.tracking_id} — {c.title.slice(0, 55)}
              </option>
            ))}
          </select>

          {currentComplaint && (
            <button
              type="button"
              onClick={() => onNavigate(`/admin/complaints/${currentComplaint.id}`)}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Case Details
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {message && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Interactive SVG DAG Canvas */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-blue-700" />
            Directed Acyclic Graph — {currentComplaint?.tracking_id || 'Select Workflow'}
          </h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {tasks.length} Nodes · {dependencies.length} Directed Edges · Cycle Protection Enabled
          </span>
        </div>

        <DagVisualizer
          tasks={tasks}
          dependencies={dependencies}
          selectedTaskId={selectedTask?.id}
          onSelectTask={(t) => setSelectedTask(t)}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Selected Task Node Inspector */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-slate-900 pb-3 border-b border-slate-200">
            Selected Node Inspector
          </h3>
          {selectedTask ? (
            <div className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-slate-500">
                  Step {selectedTask.sequence_order} · {selectedTask.department_code}
                </span>
                <span className={`text-xs ${getStatusTextClass(selectedTask.status)}`}>
                  {selectedTask.status}
                </span>
              </div>
              <p className="font-semibold text-slate-900">{selectedTask.title}</p>
              <p className="text-xs text-slate-600 leading-relaxed">{selectedTask.description}</p>
              <div className="pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-1">
                <p>Department: <span className="font-medium text-slate-900">{selectedTask.department_name}</span></p>
                <p>Priority: <span className="font-medium text-slate-900">{selectedTask.priority}</span></p>
                <p>
                  SLA Status:{' '}
                  <span className="font-mono">
                    {formatRelativeDeadline(selectedTask.deadline, selectedTask.status === 'Completed').label}
                  </span>
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">Click any task node in the graph to inspect details.</p>
          )}
        </div>

        {/* Add / Manage Dependencies (Live Circular Dependency Testing!) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Manage Dependency Rules (Cycle-Checked)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Try creating a reverse edge to verify server-side circular dependency rejection.
            </p>
          </div>

          <form onSubmit={handleAddDependency} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-slate-600 mb-1">Dependent Task (Waits)</label>
              <select
                value={newTaskId}
                onChange={(e) => setNewTaskId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    Step {t.sequence_order} ({t.department_code}): {t.title.slice(0, 32)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-slate-600 mb-1">Prerequisite Task (Must Finish)</label>
              <select
                value={newPrereqId}
                onChange={(e) => setNewPrereqId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    Step {t.sequence_order} ({t.department_code}): {t.title.slice(0, 32)}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={tasks.length < 2}
                className="w-full inline-flex items-center justify-center gap-1 py-2 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Link
              </button>
            </div>

            <div className="sm:col-span-12">
              <input
                type="text"
                value={newReason}
                onChange={(e) => setNewReason(e.target.value)}
                placeholder="Reason for dependency (e.g. Road paving requires completed pipe pressure test)"
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </form>

          <div className="border-t border-slate-200 pt-4 space-y-2">
            {dependencies.length === 0 ? (
              <p className="text-xs text-slate-500">No dependency edges in this workflow.</p>
            ) : (
              dependencies.map((dep) => {
                const depTask = taskById.get(dep.task_id);
                const prereqTask = taskById.get(dep.depends_on_task_id);
                return (
                  <div
                    key={dep.id}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900">
                        Step {prereqTask?.sequence_order} ({prereqTask?.department_code}) → Step{' '}
                        {depTask?.sequence_order} ({depTask?.department_code})
                      </p>
                      <p className="text-slate-600 mt-0.5">{dep.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDependency(dep.id)}
                      className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer shrink-0"
                      title="Remove dependency"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
