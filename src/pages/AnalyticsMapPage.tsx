import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { MapPin, RefreshCw, AlertTriangle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { LeafletMap, type MapMarkerItem } from '../components/LeafletMap';
import type { AnalyticsResponse } from '../types';

interface AnalyticsMapPageProps {
  onNavigate: (route: string) => void;
}

const PIE_COLORS = ['#1d4ed8', '#15803d', '#b45309', '#b91c1c', '#475569', '#0284c7'];

export function AnalyticsMapPage({ onNavigate }: AnalyticsMapPageProps) {
  const [dataset, setDataset] = useState<'all' | 'live' | 'demo'>('all');
  const [mapDeptFilter, setMapDeptFilter] = useState('all');
  const [mapUrgencyFilter, setMapUrgencyFilter] = useState('all');
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AnalyticsResponse>(`/api/analytics?dataset=${dataset}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [dataset]);

  useEffect(() => {
    loadAnalytics().catch(() => {});
  }, [loadAnalytics]);

  const { verifiedMarkers, unverifiedComplaints } = useMemo(() => {
    const list = data?.mapComplaints || [];
    const filtered = list.filter((c) => {
      if (mapUrgencyFilter !== 'all' && c.urgency !== mapUrgencyFilter) return false;
      if (mapDeptFilter !== 'all') {
        const codes = (c.department_codes || '').split(',').map((s) => s.trim());
        if (!codes.includes(mapDeptFilter)) return false;
      }
      return true;
    });

    const markers: MapMarkerItem[] = [];
    const unverified: typeof filtered = [];

    for (const c of filtered) {
      if (c.latitude !== null && c.longitude !== null) {
        markers.push({
          id: c.id,
          trackingId: c.tracking_id,
          title: c.title,
          location: c.location,
          latitude: c.latitude,
          longitude: c.longitude,
          urgency: c.urgency,
          status: c.status,
          departments: c.department_names || undefined,
          isDemo: c.is_demo === 1,
        });
      } else {
        unverified.push(c);
      }
    }
    return { verifiedMarkers: markers, unverifiedComplaints: unverified };
  }, [data, mapDeptFilter, mapUrgencyFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Analytics & Location Intelligence
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Real-time charts and OpenStreetMap spatial clusters computed directly from database records.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(['all', 'live', 'demo'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDataset(d)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  dataset === d ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {d === 'all' ? 'All Data' : d === 'live' ? 'Live Citizen' : 'Demo Sample'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={loadAnalytics}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Interactive Leaflet + OpenStreetMap Spatial Intelligence */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-700" />
              OpenStreetMap Civic Incident Distribution
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Showing {verifiedMarkers.length} geocoded complaint pin(s) · Click any marker to open its workflow intelligence page.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={mapDeptFilter}
              onChange={(e) => setMapDeptFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All Departments</option>
              {data?.charts.byDepartment.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              value={mapUrgencyFilter}
              onChange={(e) => setMapUrgencyFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All Urgencies</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
        </div>

        <LeafletMap
          mode="markers"
          markers={verifiedMarkers}
          onSelectMarker={(id) => onNavigate(`/admin/complaints/${id}`)}
          heightClass="h-[380px]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 pt-1">
          <div className="flex flex-wrap items-center gap-5">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-red-700 inline-block" /> Critical
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-700 inline-block" /> High
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-700 inline-block" /> Medium
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-700 inline-block" /> Low
            </span>
          </div>
          {unverifiedComplaints.length > 0 && (
            <span className="text-amber-700 inline-flex items-center gap-1 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              {unverifiedComplaints.length} complaint(s) have unverified location coordinates
            </span>
          )}
        </div>
      </div>

      {/* Recharts Analytics Grid */}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Chart 1: Complaints by Category */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Complaints by Category
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Distribution of public civic complaints across infrastructure domains.
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.byCategory} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} angle={-18} textAnchor="end" interval={0} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Complaints" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2: Department Workload Breakdown (Stacked) */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Department Workload & Bottleneck Breakdown
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Completed, active, blocked, and overdue tasks per municipal department.
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.byDepartment} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="completed" name="Completed" stackId="a" fill="#15803d" />
                  <Bar dataKey="active" name="Active" stackId="a" fill="#1d4ed8" />
                  <Bar dataKey="blocked" name="Blocked" stackId="a" fill="#b45309" />
                  <Bar dataKey="overdue" name="Overdue" fill="#b91c1c" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 3: Monthly Complaint Trends */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Monthly Complaint & Resolution Trends
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Submitted versus officially resolved complaints grouped by month.
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.charts.monthlyTrends} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area type="monotone" dataKey="submitted" name="Submitted" stroke="#1d4ed8" fill="#dbeafe" />
                  <Area type="monotone" dataKey="resolved" name="Resolved" stroke="#15803d" fill="#dcfce7" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 4: Resolution Performance by Status */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Resolution Lifecycle Distribution
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Share of complaints across intake, active execution, pending closure, and resolved stages.
            </p>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.charts.byStatus}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={88}
                    label={({ name, value }) => `${name} (${value})`}
                  >
                    {data.charts.byStatus.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
