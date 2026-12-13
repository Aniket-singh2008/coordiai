import { useEffect, useState, useCallback } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Lock,
  CheckCircle2,
  RefreshCw,
  Search,
  GitBranch,
  MapPin,
} from 'lucide-react';
import {
  apiRequest,
  formatShortDate,
  getStatusTextClass,
  getUrgencyTextClass,
} from '../lib/api';
import type { AnalyticsResponse, ComplaintSummary } from '../types';

interface AdminDashboardPageProps {
  onNavigate: (route: string) => void;
}

export function AdminDashboardPage({ onNavigate }: AdminDashboardPageProps) {
  const [dataset, setDataset] = useState<'all' | 'live' | 'demo'>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [complaints, setComplaints] = useState<ComplaintSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [an, cmp] = await Promise.all([
        apiRequest<AnalyticsResponse>(`/api/analytics?dataset=${dataset}`),
        apiRequest<{ complaints: ComplaintSummary[] }>(
          `/api/complaints?dataset=${dataset}&status=${encodeURIComponent(statusFilter)}&search=${encodeURIComponent(search)}`
        ),
      ]);
      setAnalytics(an);
      setComplaints(cmp.complaints);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [dataset, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const kpis = analytics?.kpis;
  const bottlenecks = analytics?.bottlenecks;

  return (
    <div className="space-y-6">
      {/* Executive Luminous Command Hero Strip */}
      <section className="rounded-2xl civic-command-surface border border-slate-800 text-white overflow-hidden shadow-xl shadow-slate-900/15">
        <div className="h-1 bg-gradient-to-r from-blue-600 via-sky-400 to-emerald-400" />
        <div className="p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 border-b border-slate-800/90">
          <div>
            <p className="text-xs font-mono text-sky-400">
              MUNICIPAL OPERATIONS · LIVE DATABASE INTELLIGENCE
            </p>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Interdepartmental Command Center
            </h1>
            <p className="text-sm text-slate-300 mt-1 max-w-2xl">
              Monitor Gemini workflow approvals, dependency-locked field execution, and live SLA bottlenecks across all civic agencies.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-[#081020] border border-slate-700/90 rounded-lg">
              {(['all', 'live', 'demo'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDataset(d)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer whitespace-nowrap ${
                    dataset === d
                      ? 'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {d === 'all' ? 'All Records' : d === 'live' ? 'Live Citizen' : 'Demo Sample'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/admin/workflows')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-300 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <GitBranch className="w-3.5 h-3.5" />
              DAG View
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/admin/analytics')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 text-sky-400" />
              Map
            </button>

            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Flagship 4-Column Command Telemetry Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/90 bg-[#0A1326]/90">
          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-slate-400">Total Complaints</p>
            <p className="mt-2 font-mono text-3xl font-bold bg-gradient-to-b from-white to-slate-300 bg-clip-text text-transparent tabular-nums">
              {kpis ? kpis.totalComplaints : '—'}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">
              {kpis ? `${kpis.awaitingApproval} awaiting AI approval · ${kpis.pendingClosure} ready to close` : 'Loading...'}
            </p>
          </div>

          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-slate-400">Active & Pending Cases</p>
            <p className="mt-2 font-mono text-3xl font-bold text-sky-400 tabular-nums">
              {kpis ? kpis.pendingComplaints : '—'}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">
              {kpis ? `${kpis.activeTasks} active tasks · ${kpis.resolvedComplaints} resolved` : 'Loading...'}
            </p>
          </div>

          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-slate-400">Overdue SLA Breaches</p>
            <p className="mt-2 font-mono text-3xl font-bold text-rose-400 tabular-nums">
              {kpis ? kpis.overdueTasks : '—'}
            </p>
            <p className="mt-1.5 text-xs text-rose-300/90">
              {kpis ? `${kpis.blockedTasks} downstream tasks locked` : 'Loading...'}
            </p>
          </div>

          <div className="p-5 sm:p-6">
            <p className="text-xs font-medium text-slate-400">Active Bottlenecks</p>
            <p className="mt-2 font-mono text-3xl font-bold text-amber-400 tabular-nums">
              {kpis ? kpis.activeBottlenecks : '—'}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">
              {kpis ? `Across ${kpis.totalDepartments} municipal departments` : 'Loading...'}
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
      )}

      {/* Bottleneck Radar */}
      {bottlenecks && bottlenecks.departmentBottlenecks.length > 0 && (
        <div className="bg-red-50/80 border border-red-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-red-950 font-semibold text-sm">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              Active Interdepartmental Bottlenecks Detected
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/admin/workflows')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-red-800 hover:underline cursor-pointer"
            >
              <GitBranch className="w-3.5 h-3.5" />
              Inspect Dependency Chains →
            </button>
          </div>
          <div className="mt-3.5 grid grid-cols-1 md:grid-cols-2 gap-3">
            {bottlenecks.departmentBottlenecks.map((b) => (
              <div
                key={b.department_id}
                className="civic-card-interactive bg-white border border-red-200/90 rounded-lg overflow-hidden text-sm"
              >
                <div className="h-0.5 bg-gradient-to-r from-red-600 to-amber-500" />
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{b.department_name}</span>
                    <span className="font-mono text-xs font-semibold text-red-700">
                      {b.severity === 'critical' ? 'Critical Bottleneck' : 'Delay Warning'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{b.reason}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Complaint Intelligence Queue */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Complaints & Gemini Workflow Queue
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any case to review AI recommendations, approve DAG task chains, or authorize final closure.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ID, title, locality..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg w-56"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All Statuses</option>
              <option value="AI Analyzed">AI Analyzed (Needs Approval)</option>
              <option value="Pending Review">Pending Manual Review</option>
              <option value="Approved & Assigned">Approved & Assigned</option>
              <option value="In Progress">In Progress</option>
              <option value="Pending Closure">Pending Closure</option>
              <option value="Resolved">Resolved</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Tracking ID</th>
                <th className="py-3 px-4">Complaint & Locality</th>
                <th className="py-3 px-4">Urgency</th>
                <th className="py-3 px-4">Lifecycle State</th>
                <th className="py-3 px-4 text-right">DAG Progress</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {complaints.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-slate-500">
                    {loading ? 'Loading complaints...' : 'No complaints match your current filter.'}
                  </td>
                </tr>
              ) : (
                complaints.map((c) => {
                  const total = Number(c.total_tasks || 0);
                  const done = Number(c.completed_tasks || 0);
                  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

                  return (
                    <tr key={c.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <p className="font-mono text-xs font-semibold text-slate-900">{c.tracking_id}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {c.is_demo ? 'Demo' : 'Live'} · {c.detected_language}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 align-top max-w-md">
                        <p className="font-semibold text-slate-900 leading-snug">{c.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {c.location} · {c.category} · {formatShortDate(c.created_at)}
                        </p>
                      </td>
                      <td className={`py-3.5 px-4 align-top text-xs whitespace-nowrap ${getUrgencyTextClass(c.urgency)}`}>
                        {c.urgency}
                      </td>
                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <span className={`text-xs ${getStatusTextClass(c.status)}`}>{c.status}</span>
                        {c.ai_approval_status === 'pending' && (
                          <p className="text-xs text-blue-700 mt-0.5 font-medium">AI workflow ready</p>
                        )}
                        {Number(c.overdue_tasks || 0) > 0 && (
                          <p className="text-xs text-red-700 mt-0.5 tabular-nums font-medium">
                            {c.overdue_tasks} overdue
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        {total > 0 ? (
                          <div className="inline-flex flex-col items-end gap-1 min-w-[92px]">
                            <span className="font-mono text-xs text-slate-800 tabular-nums">
                              {done}/{total} ({pct}%)
                            </span>
                            <div className="w-20 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${pct === 100 ? 'bg-emerald-600' : 'bg-blue-700'}`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            {Number(c.blocked_tasks || 0) > 0 && (
                              <span className="text-[11px] text-amber-700 font-medium">
                                {c.blocked_tasks} blocked
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="font-mono text-xs text-slate-400">Pending dispatch</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/admin/complaints/${c.id}`)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          {c.ai_approval_status === 'pending'
                            ? 'Review & Approve'
                            : c.status === 'Pending Closure'
                              ? 'Authorize Closure'
                              : 'Inspect'}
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

      {/* Overdue Tasks & Live Activity Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-red-700" />
              Overdue Tasks & Downstream Impact
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/admin/tasks')}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Manage All Tasks
            </button>
          </div>
          <div className="mt-3 divide-y divide-slate-100">
            {!bottlenecks || bottlenecks.overdueTasks.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
                <CheckCircle2 className="w-6 h-6 text-emerald-700" />
                No overdue tasks detected in this dataset.
              </div>
            ) : (
              bottlenecks.overdueTasks.slice(0, 6).map((t) => (
                <div key={t.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{t.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <span className="font-mono">{t.tracking_id}</span> · {t.department_name} · {t.status}
                    </p>
                    {t.blocking_count > 0 && (
                      <p className="text-xs text-amber-700 mt-1 inline-flex items-center gap-1 font-medium">
                        <Lock className="w-3 h-3" />
                        Blocking {t.blocking_count} downstream task(s)
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-semibold text-red-700 tabular-nums">
                      +{t.hours_overdue}h overdue
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/admin/complaints/${t.complaint_id}`)}
                      className="text-xs font-semibold text-blue-700 hover:underline mt-1 cursor-pointer"
                    >
                      Open Case
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-bold text-slate-900 pb-4 border-b border-slate-200">
            Recent Activity Timeline
          </h2>
          <div className="mt-3 space-y-3.5 max-h-[340px] overflow-y-auto pr-1">
            {analytics?.recentActivity.map((act) => (
              <div key={act.id} className="border-b last:border-b-0 border-slate-100 pb-3 last:pb-0">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">{act.action}</span>
                  <span className="font-mono text-slate-500">{formatShortDate(act.created_at)}</span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{act.details}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {act.actor_name || act.actor_role}
                  {act.tracking_id ? ` · ${act.tracking_id}` : ''}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Department Performance Matrix */}
      {analytics && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">
              Department Performance Matrix
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/admin/analytics')}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
            >
              Open Full Analytics & Map →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4 text-right">Cases</th>
                  <th className="py-3 px-4 text-right">Total Tasks</th>
                  <th className="py-3 px-4 text-right">Completed</th>
                  <th className="py-3 px-4 text-right">Active</th>
                  <th className="py-3 px-4 text-right">Blocked</th>
                  <th className="py-3 px-4 text-right">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {analytics.charts.byDepartment.map((d) => (
                  <tr key={d.code} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {d.name}{' '}
                      <span className="font-mono text-xs text-slate-400 font-normal ml-1">{d.code}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">{d.complaints}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">{d.totalTasks}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">{d.completed}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700">{d.active}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">{d.blocked}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-red-700 font-semibold">
                      {d.overdue}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
