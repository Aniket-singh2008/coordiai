import React, { useEffect, useState } from 'react';
import {
  Search,
  CheckCircle2,
  Clock,
  Lock,
  AlertCircle,
  MapPin,
  ArrowLeft,
  Building2,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatShortDate, getStatusTextClass } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface TrackComplaintPageProps {
  onNavigate: (route: string) => void;
  initialTrackingId?: string;
  embedded?: boolean;
}

interface TrackResponse {
  complaint: {
    id: string;
    tracking_id: string;
    title: string;
    description: string;
    location: string;
    location_verified: number;
    category: string;
    urgency: string;
    status: string;
    detected_language: string;
    is_demo: number;
    created_at: string;
    updated_at: string;
    resolved_at: string | null;
  };
  assignedDepartments: Array<{ code: string; name: string }>;
  tasks: Array<{
    id: string;
    sequence_order: number;
    title: string;
    priority: string;
    status: string;
    deadline: string;
    started_at: string | null;
    completed_at: string | null;
    department_name: string;
    department_code: string;
  }>;
  dependencies: Array<{ task_id: string; depends_on_task_id: string; reason: string }>;
  publicActivities: Array<{
    id: string;
    actor_role: string;
    action: string;
    details: string;
    created_at: string;
  }>;
  progress: {
    completedTasks: number;
    totalTasks: number;
    percent: number;
    estimatedCompletion: string | null;
  };
}

export function TrackComplaintPage({
  onNavigate,
  initialTrackingId = '',
  embedded = false,
}: TrackComplaintPageProps) {
  const { user } = useAuth();
  const [queryId, setQueryId] = useState(initialTrackingId);
  const [data, setData] = useState<TrackResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentIds, setRecentIds] = useState<
    Array<{ tracking_id: string; title: string; status: string; is_demo: number }>
  >([]);

  const fetchTracking = async (idToLookup: string) => {
    const clean = idToLookup.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<TrackResponse>(`/api/track/${encodeURIComponent(clean)}`);
      setData(res);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Complaint not found.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiRequest<{
      recentTrackingIds: Array<{ tracking_id: string; title: string; status: string; is_demo: number }>;
    }>('/api/public/stats')
      .then((res) => setRecentIds(res.recentTrackingIds || []))
      .catch(() => {});

    if (initialTrackingId) {
      setQueryId(initialTrackingId);
      fetchTracking(initialTrackingId);
    }
  }, [initialTrackingId]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    fetchTracking(queryId);
  };

  const content = (
    <div className="max-w-[1080px] mx-auto px-6 py-8 space-y-6">
      <section className="rounded-2xl civic-command-surface border border-slate-800 text-white overflow-hidden shadow-xl shadow-slate-900/15">
        <div className="h-1 bg-gradient-to-r from-blue-600 via-sky-400 to-emerald-400" />
        <div className="p-6 sm:p-7">
          <p className="font-mono text-xs text-sky-400">
            TRANSPARENT PUBLIC TRACKING · SANITIZED TIMELINE
          </p>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
            Public Complaint Tracking Portal
          </h1>
          <p className="mt-1 text-sm text-slate-300 max-w-2xl">
            Enter your official CoordiAI Tracking ID to check real-time departmental assignments, dependency milestones,
            and estimated resolution dates. Internal officer notes remain private.
          </p>

          <form onSubmit={handleSearch} className="mt-5 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={queryId}
                onChange={(e) => setQueryId(e.target.value)}
                placeholder="Enter Tracking ID (e.g. CRD-2026-0101)"
                className="w-full pl-10 pr-4 py-2.5 text-sm font-mono bg-[#0A1326] text-white placeholder:text-slate-400 border border-slate-700 rounded-lg focus:border-sky-400"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 disabled:opacity-60 rounded-lg shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              {loading ? 'Searching...' : 'Track Status'}
            </button>
          </form>

          {recentIds.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-800/90">
              <p className="text-xs font-medium text-slate-400 mb-2">
                Recent public records (click to inspect):
              </p>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
                {recentIds.map((item) => (
                  <button
                    key={item.tracking_id}
                    type="button"
                    onClick={() => {
                      setQueryId(item.tracking_id);
                      fetchTracking(item.tracking_id);
                    }}
                    className="font-mono text-sky-300 hover:text-white hover:underline cursor-pointer"
                  >
                    {item.tracking_id}
                    <span className="font-sans text-slate-400 ml-1">
                      ({item.status}{item.is_demo ? ' · Demo' : ''})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0 text-red-700" />
          <span>{error}</span>
        </div>
      )}

      {data && (
        <div className="space-y-6">
          {/* Overview Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-7">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-slate-200">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono">
                  <span className="font-semibold text-slate-900">{data.complaint.tracking_id}</span>
                  <span>·</span>
                  <span>{data.complaint.category}</span>
                  <span>·</span>
                  <span>{data.complaint.detected_language}</span>
                  {data.complaint.is_demo === 1 && (
                    <>
                      <span>·</span>
                      <span className="text-slate-600">Sample Demo Record</span>
                    </>
                  )}
                </div>
                <h2 className="mt-2 font-display text-xl font-bold text-slate-900">
                  {data.complaint.title}
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-3xl">
                  {data.complaint.description}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {data.complaint.location}
                    {data.complaint.location_verified ? ' (Verified)' : ' (Unverified Location)'}
                  </span>
                  <span>Submitted {formatDateTime(data.complaint.created_at)}</span>
                  {data.complaint.resolved_at && (
                    <span className="text-emerald-700 font-medium">
                      Resolved {formatDateTime(data.complaint.resolved_at)}
                    </span>
                  )}
                </div>
              </div>

              <div className="text-left md:text-right shrink-0">
                <p className="text-xs text-slate-500">Current Status</p>
                <p className={`mt-0.5 text-lg font-display ${getStatusTextClass(data.complaint.status)}`}>
                  {data.complaint.status}
                </p>
                <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                  {data.progress.estimatedCompletion
                    ? `Est. target: ${formatShortDate(data.progress.estimatedCompletion)}`
                    : 'Pending schedule'}
                </p>
              </div>
            </div>

            {/* Progress & Assigned Departments */}
            <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-7">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-medium text-slate-700">Interdepartmental Resolution Progress</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {data.progress.completedTasks} / {data.progress.totalTasks} tasks ({data.progress.percent}%)
                  </span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-700 transition-all duration-300"
                    style={{ width: `${data.progress.percent}%` }}
                  />
                </div>
              </div>
              <div className="md:col-span-5">
                <p className="text-xs font-medium text-slate-500 mb-1.5 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  Assigned Departments
                </p>
                <p className="text-sm font-medium text-slate-800">
                  {data.assignedDepartments.length > 0
                    ? data.assignedDepartments.map((d) => d.name).join(' · ')
                    : 'Awaiting administrative workflow assignment'}
                </p>
              </div>
            </div>
          </div>

          {/* Tasks Sequence & Public Activity Timeline */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Departmental Activities & Milestones
              </h3>
              {data.tasks.length === 0 ? (
                <p className="mt-4 text-sm text-slate-600">
                  Your complaint is currently undergoing AI analysis and administrative review before tasks are dispatched to departments.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-slate-200">
                  {data.tasks.map((t) => {
                    const icon =
                      t.status === 'Completed' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                      ) : t.status === 'Blocked' ? (
                        <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      ) : (
                        <Clock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                      );
                    return (
                      <div key={t.id} className="py-3.5 flex items-start gap-3">
                        {icon}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-900">
                              <span className="font-mono text-xs text-slate-500 mr-1.5">
                                Step {t.sequence_order}
                              </span>
                              {t.title}
                            </p>
                            <span className={`text-xs ${getStatusTextClass(t.status)}`}>{t.status}</span>
                          </div>
                          <p className="mt-1 text-xs text-slate-600">
                            {t.department_name} · Target {formatShortDate(t.deadline)}
                            {t.completed_at ? ` · Completed ${formatShortDate(t.completed_at)}` : ''}
                          </p>
                          {t.status === 'Blocked' && (
                            <p className="mt-1 text-xs text-amber-700">
                              Scheduled to begin automatically once prerequisite utility work finishes.
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Public Activity Log
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Verified status milestones (internal departmental correspondence excluded).
              </p>
              <div className="mt-4 space-y-4">
                {data.publicActivities.length === 0 ? (
                  <p className="text-sm text-slate-500">No public updates logged yet.</p>
                ) : (
                  data.publicActivities.map((act) => (
                    <div key={act.id} className="border-b last:border-b-0 border-slate-100 pb-3 last:pb-0">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">{act.action}</span>
                        <span className="font-mono text-slate-500">{formatShortDate(act.created_at)}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 leading-relaxed">{act.details}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1080px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="font-display text-lg font-bold text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            CoordiAI
          </button>
          <div className="flex items-center gap-6 text-sm font-medium text-slate-600">
            <button type="button" onClick={() => onNavigate('/submit')} className="hover:text-slate-900 cursor-pointer">
              Submit Complaint
            </button>
            <button
              type="button"
              onClick={() => onNavigate(user?.role === 'officer' ? '/officer' : '/admin')}
              className="inline-flex items-center gap-1.5 text-blue-700 font-semibold hover:text-blue-800 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Command Center
            </button>
          </div>
        </div>
      </header>
      <main className="flex-1">{content}</main>
    </div>
  );
}
