import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Building2,
  GitBranch,
  MapPin,
  Search,
  ShieldCheck,
  AlertTriangle,
  FilePlus2,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Lock,
  Unlock,
  RotateCcw,
  Play,
  Layers,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';

interface LandingPageProps {
  onNavigate: (route: string) => void;
}

interface PublicStats {
  totalComplaints: number;
  resolvedComplaints: number;
  activeComplaints: number;
  totalDepartments: number;
  trackedDependencies: number;
}

type SimStage = 'initial' | 'water_done' | 'road_done';

export function LandingPage({ onNavigate }: LandingPageProps) {
  const { user, switchPerspective } = useAuth();
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [heroImgError, setHeroImgError] = useState(false);
  const [fieldImgError, setFieldImgError] = useState(false);
  const [simStage, setSimStage] = useState<SimStage>('initial');

  useEffect(() => {
    apiRequest<PublicStats>('/api/public/stats')
      .then(setStats)
      .catch(() => {});
  }, []);

  const enterWorkspaceAs = async (userId: string, route: string) => {
    if (user?.id === userId) {
      onNavigate(route);
      return;
    }
    try {
      await switchPerspective(userId);
    } catch {
      // AppShell will auto-recover or present retry if server is unreachable
    }
    onNavigate(route);
  };

  const waterDone = simStage === 'water_done' || simStage === 'road_done';
  const roadDone = simStage === 'road_done';

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract — Zero Login Button */}
      <header className="sticky top-0 z-30 bg-[#070D1C]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-500 to-sky-400 flex items-center justify-center shadow-sm shadow-blue-500/30">
              <Layers className="w-4 h-4 text-white" />
            </span>
            <span>CoordiAI</span>
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            <a href="#live-demo" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Live DAG Demo
            </a>
            <a href="#workflow" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              Architecture
            </a>
            <button
              type="button"
              onClick={() => onNavigate('/submit')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Submit Complaint
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/track')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Track Status
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => enterWorkspaceAs('user-admin', '/admin')}
              className="px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 rounded-lg shadow-md shadow-blue-950/50 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              Command Center
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Dramatic Full-Width Luminous Civic Command Hero */}
        <section className="civic-command-surface text-white border-b border-slate-800/90 relative overflow-hidden">
          <div className="max-w-[1280px] mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20 relative z-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-6 flex flex-col justify-center"
              >
                <p className="font-mono text-xs font-medium text-sky-400 tracking-wide">
                  CIVIC INFRASTRUCTURE INTELLIGENCE · INTERDEPARTMENTAL DAG ENGINE
                </p>
                <h1 className="mt-4 font-display text-4xl sm:text-5xl lg:text-[3.55rem] font-extrabold tracking-tight text-white leading-[1.06] max-w-xl">
                  Turn siloed civic agencies into{' '}
                  <span className="bg-gradient-to-r from-white via-blue-200 to-sky-400 bg-clip-text text-transparent">
                    one coordinated system.
                  </span>
                </h1>
                <p className="mt-6 text-base text-slate-300 leading-relaxed max-w-xl">
                  A leaking underground water main does not stop at one department—it undermines roads and floods
                  storm drains. CoordiAI reads English and Bengali citizen reports with Google Gemini, locks task
                  execution in dependency order, and surfaces SLA bottlenecks before they cascade.
                </p>

                <div className="mt-9 flex flex-wrap items-center gap-3.5">
                  <button
                    type="button"
                    onClick={() => enterWorkspaceAs('user-admin', '/admin')}
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 rounded-lg shadow-lg shadow-blue-900/40 transition-all whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open Command Center
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/submit')}
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-slate-800/80 hover:bg-slate-700/90 border border-slate-700/90 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FilePlus2 className="w-4 h-4 text-sky-400" />
                    Submit Complaint
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/track')}
                    className="inline-flex items-center gap-1.5 px-4 py-3 text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Search className="w-4 h-4 text-slate-400" />
                    Track ID
                  </button>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-6"
              >
                <div className="h-full min-h-[320px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-900 relative shadow-2xl shadow-black/50">
                  <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-blue-500 via-sky-400 to-emerald-400 z-10" />
                  {!heroImgError ? (
                    <img
                      src="/src/assets/images/hero_civic_command_1797137463410.jpg"
                      alt="Metropolitan municipal operations and urban infrastructure coordination center"
                      referrerPolicy="no-referrer"
                      decoding="async"
                      fetchPriority="high"
                      onError={() => setHeroImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-slate-900 to-blue-950 text-white">
                      <Building2 className="w-10 h-10 text-blue-400 mb-3" />
                      <p className="font-display text-lg font-semibold">CoordiAI Operations Center</p>
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#050914]/95 via-[#070D1C]/75 to-transparent p-6 text-white">
                    <p className="font-mono text-xs text-sky-300">
                      Human-in-the-loop governance · Gemini recommends, officials authorize
                    </p>
                    <p className="text-sm text-slate-100 mt-1.5 leading-snug">
                      Every AI-generated workflow is validated against the official municipal responsibility registry
                      and locked by acyclic dependency rules before field dispatch.
                    </p>
                  </div>
                </div>
              </motion.div>
            </div>

            {/* Full-Width 4-Column Live Telemetry Strip inside Hero */}
            <div className="mt-14 grid grid-cols-2 lg:grid-cols-4 border border-slate-800/90 bg-[#0A1326]/90 backdrop-blur-sm rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-800/90 shadow-xl shadow-black/25">
              <div className="p-6">
                <p className="text-xs font-medium text-slate-400">Tracked Civic Cases</p>
                <p className="mt-2 font-mono text-3xl font-bold bg-gradient-to-b from-white to-slate-300 bg-clip-text text-transparent tabular-nums">
                  {stats ? stats.totalComplaints : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-400">Persisted in relational database</p>
              </div>
              <div className="p-6">
                <p className="text-xs font-medium text-slate-400">Connected Agencies</p>
                <p className="mt-2 font-mono text-3xl font-bold bg-gradient-to-b from-white to-slate-300 bg-clip-text text-transparent tabular-nums">
                  {stats ? stats.totalDepartments : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-400">Water · Road · Drainage · Power · Sanitation · Safety</p>
              </div>
              <div className="p-6">
                <p className="text-xs font-medium text-slate-400">Enforced DAG Links</p>
                <p className="mt-2 font-mono text-3xl font-bold text-sky-400 tabular-nums">
                  {stats ? stats.trackedDependencies : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-400">Cycle-checked execution locks</p>
              </div>
              <div className="p-6">
                <p className="text-xs font-medium text-slate-400">Authorized Closures</p>
                <p className="mt-2 font-mono text-3xl font-bold text-emerald-400 tabular-nums">
                  {stats ? stats.resolvedComplaints : '—'}
                </p>
                <p className="mt-1 text-xs text-slate-400">Verified across all assigned departments</p>
              </div>
            </div>
          </div>
        </section>

        {/* Catchy Interactive Live DAG Dependency Simulator */}
        <section id="live-demo" className="max-w-[1280px] mx-auto px-6 pt-16 pb-6">
          <div className="civic-command-surface rounded-2xl border border-slate-800 text-white overflow-hidden shadow-2xl shadow-slate-900/15">
            <div className="h-1 bg-gradient-to-r from-blue-600 via-sky-400 to-emerald-400" />
            <div className="p-6 sm:p-8 lg:p-10">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-7 border-b border-slate-800/90">
                <div>
                  <p className="font-mono text-xs text-sky-400">
                    INTERACTIVE DEPENDENCY PREVIEW · TRY THE ENGINE LIVE
                  </p>
                  <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    See how CoordiAI stops premature road resurfacing.
                  </h2>
                  <p className="mt-2 text-sm text-slate-300 max-w-2xl">
                    Citizen report: &ldquo;Underground water pipeline is leaking continuously beneath a sunken road at Salt Lake Sector V.&rdquo; Click the button below to complete Water Supply&apos;s prerequisite and watch Road Maintenance unlock automatically.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {simStage === 'initial' && (
                    <button
                      type="button"
                      onClick={() => setSimStage('water_done')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 rounded-lg shadow-md shadow-emerald-950/50 transition-all cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      1. Complete Water Pipe Repair
                    </button>
                  )}
                  {simStage === 'water_done' && (
                    <button
                      type="button"
                      onClick={() => setSimStage('road_done')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 rounded-lg shadow-md shadow-blue-950/50 transition-all cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      2. Finish Road Resurfacing
                    </button>
                  )}
                  {simStage !== 'initial' && (
                    <button
                      type="button"
                      onClick={() => setSimStage('initial')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-300 bg-slate-800/90 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset Simulation
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => enterWorkspaceAs('user-admin', '/admin/workflows')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-sky-300 hover:text-white border border-slate-700 hover:border-sky-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Open Full Live DAG
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 3-Node Animated Interactive DAG Pipeline */}
              <div className="mt-8 grid grid-cols-1 lg:grid-cols-11 gap-4 items-center">
                {/* Node 1: Water Supply */}
                <motion.div
                  layout
                  transition={{ duration: 0.2 }}
                  className={`lg:col-span-3 rounded-xl border bg-[#0C162B]/95 overflow-hidden transition-colors ${
                    waterDone ? 'border-emerald-500/70' : 'border-blue-500/80'
                  }`}
                >
                  <div className={`h-1 ${waterDone ? 'bg-emerald-500' : 'bg-blue-500'}`} />
                  <div className="p-5">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-slate-400">STEP 1 · WATER</span>
                      <span className={waterDone ? 'text-emerald-400 font-semibold' : 'text-sky-400 font-semibold'}>
                        {waterDone ? 'Completed' : 'In Progress'}
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-base font-bold text-white">
                      Water Supply Dept
                    </h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Isolate valve, excavate leak corridor, and seal pressurized underground pipeline.
                    </p>
                    <div className="mt-3 pt-3 border-t border-slate-800 text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                      {waterDone ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Hydrostatic pressure verified</span>
                        </>
                      ) : (
                        <>
                          <GitBranch className="w-3.5 h-3.5 text-sky-400" />
                          <span>Blocks Road Maintenance</span>
                        </>
                      )}
                    </div>
                  </div>
                </motion.div>

                {/* Animated Connector 1 -> 2 */}
                <div className="hidden lg:flex lg:col-span-1 items-center justify-center">
                  <svg viewBox="0 0 80 28" className="w-full h-7 overflow-visible" aria-hidden="true">
                    <line
                      x1="2"
                      y1="14"
                      x2="68"
                      y2="14"
                      stroke={waterDone ? '#10B981' : '#F59E0B'}
                      strokeWidth="2.5"
                      strokeDasharray={waterDone ? '8 5' : '4 5'}
                      className="dag-edge-flow"
                    />
                    <polygon
                      points="66,9 78,14 66,19"
                      fill={waterDone ? '#10B981' : '#F59E0B'}
                    />
                  </svg>
                </div>

                {/* Node 2: Road Maintenance */}
                <motion.div
                  layout
                  transition={{ duration: 0.2 }}
                  className={`lg:col-span-3 rounded-xl border bg-[#0C162B]/95 overflow-hidden transition-colors ${
                    roadDone
                      ? 'border-emerald-500/70'
                      : waterDone
                        ? 'border-sky-400/90 shadow-lg shadow-sky-900/30'
                        : 'border-amber-500/60'
                  }`}
                >
                  <div
                    className={`h-1 ${
                      roadDone ? 'bg-emerald-500' : waterDone ? 'bg-sky-400' : 'bg-amber-500'
                    }`}
                  />
                  <div className="p-5">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-slate-400">STEP 2 · ROAD</span>
                      <span
                        className={
                          roadDone
                            ? 'text-emerald-400 font-semibold'
                            : waterDone
                              ? 'text-sky-300 font-semibold'
                              : 'text-amber-400 font-semibold'
                        }
                      >
                        {roadDone ? 'Completed' : waterDone ? 'Unlocked · Ready' : 'Blocked'}
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-base font-bold text-white">
                      Road Maintenance Dept
                    </h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Compact excavated sub-base, rebuild structural layer, and resurface damaged carriageway.
                    </p>
                    <div className="mt-3 pt-3 border-t border-slate-800 text-[11px] font-mono flex items-center gap-1.5">
                      {roadDone ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-300">Asphalt cured & verified</span>
                        </>
                      ) : waterDone ? (
                        <>
                          <Unlock className="w-3.5 h-3.5 text-sky-400" />
                          <span className="text-sky-300">Auto-unlocked by DAG engine!</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5 text-amber-400" />
                          <span className="text-amber-300">Locked until Step 1 finishes</span>
                        </>
                      )}
                    </div>
                  </div>
                </motion.div>

                {/* Animated Connector 2 -> 3 */}
                <div className="hidden lg:flex lg:col-span-1 items-center justify-center">
                  <svg viewBox="0 0 80 28" className="w-full h-7 overflow-visible" aria-hidden="true">
                    <line
                      x1="2"
                      y1="14"
                      x2="68"
                      y2="14"
                      stroke={roadDone ? '#10B981' : '#475569'}
                      strokeWidth="2.5"
                      strokeDasharray={roadDone ? '8 5' : '4 5'}
                      className={roadDone ? 'dag-edge-flow' : ''}
                    />
                    <polygon
                      points="66,9 78,14 66,19"
                      fill={roadDone ? '#10B981' : '#475569'}
                    />
                  </svg>
                </div>

                {/* Node 3: Authorized Municipal Closure */}
                <motion.div
                  layout
                  transition={{ duration: 0.2 }}
                  className={`lg:col-span-3 rounded-xl border bg-[#0C162B]/95 overflow-hidden transition-colors ${
                    roadDone ? 'border-emerald-400 shadow-lg shadow-emerald-950/50' : 'border-slate-700/80'
                  }`}
                >
                  <div className={`h-1 ${roadDone ? 'bg-emerald-400' : 'bg-slate-700'}`} />
                  <div className="p-5">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="text-slate-400">STEP 3 · AUDIT</span>
                      <span className={roadDone ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                        {roadDone ? 'Ready to Close' : 'Awaiting Tasks'}
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-base font-bold text-white">
                      Authorized Case Closure
                    </h3>
                    <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                      Administrator inspects photographic evidence from every agency and signs off citizen resolution.
                    </p>
                    <div className="mt-3 pt-3 border-t border-slate-800 text-[11px] font-mono flex items-center gap-1.5">
                      {roadDone ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-300">100% verified · Citizen notified</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                          <span className="text-slate-400">Zero premature closure</span>
                        </>
                      )}
                    </div>
                  </div>
                </motion.div>
              </div>
            </div>
          </div>
        </section>

        {/* Direct Instant Workspace Jump Strip (Zero Login Friction) */}
        <section className="max-w-[1280px] mx-auto px-6 py-14">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <p className="font-mono text-xs font-semibold text-blue-700">INSTANT ROLE WORKSPACES</p>
              <h2 className="mt-1.5 font-display text-3xl font-bold text-slate-900">
                Jump straight into any civic desk—zero login friction.
              </h2>
            </div>
            <p className="text-sm text-slate-600 max-w-md">
              Switch effortlessly between Administrator oversight, individual Department Officer queues, and Citizen
              portals directly from the workspace sidebar at any time.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <button
              type="button"
              onClick={() => enterWorkspaceAs('user-admin', '/admin')}
              className="civic-card-interactive text-left bg-white border border-slate-200 rounded-xl overflow-hidden group cursor-pointer flex flex-col justify-between"
            >
              <div className="h-1 bg-gradient-to-r from-blue-600 to-sky-500" />
              <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                <div>
                  <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                    Administrator Console
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Review Gemini recommendations, approve multi-department DAGs, inspect bottlenecks, and authorize case closure.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                  Enter Admin Workspace
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => enterWorkspaceAs('user-water', '/officer')}
              className="civic-card-interactive text-left bg-white border border-slate-200 rounded-xl overflow-hidden group cursor-pointer flex flex-col justify-between"
            >
              <div className="h-1 bg-gradient-to-r from-sky-500 to-cyan-400" />
              <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                <div>
                  <div className="w-10 h-10 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center">
                    <Briefcase className="w-5 h-5" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-slate-900 group-hover:text-sky-700 transition-colors">
                    Department Officer Desk
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Work department-scoped tasks, upload completion evidence, and automatically unlock downstream agencies.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700">
                  Open Water Supply Desk
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/submit')}
              className="civic-card-interactive text-left bg-white border border-slate-200 rounded-xl overflow-hidden group cursor-pointer flex flex-col justify-between"
            >
              <div className="h-1 bg-gradient-to-r from-emerald-500 to-teal-400" />
              <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                <div>
                  <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                    <FilePlus2 className="w-5 h-5" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                    Citizen Complaint Portal
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Report civic issues in English or Bengali (বাংলা) with OpenStreetMap pin-drop and live Gemini analysis.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  Submit New Complaint
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => enterWorkspaceAs('user-admin', '/admin/analytics')}
              className="civic-card-interactive text-left bg-white border border-slate-200 rounded-xl overflow-hidden group cursor-pointer flex flex-col justify-between"
            >
              <div className="h-1 bg-gradient-to-r from-indigo-600 to-blue-500" />
              <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                <div>
                  <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                    <BarChart3 className="w-5 h-5" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                    Analytics & Map View
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    Inspect live Recharts workload metrics and OpenStreetMap geospatial complaint distributions.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
                  Explore Intelligence Map
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>
          </div>
        </section>

        {/* Mechanism-to-Outcome Visual Coordination Blueprint */}
        <section id="workflow" className="bg-white border-y border-slate-200 civic-light-grid py-16">
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-7 flex flex-col justify-between gap-8">
                <div>
                  <p className="font-mono text-xs font-semibold text-blue-700">END-TO-END CIVIC ARCHITECTURE</p>
                  <h2 className="mt-2 font-display text-3xl font-bold text-slate-900">
                    Built for real municipal accountability from intake to closure.
                  </h2>
                  <p className="mt-3 text-sm text-slate-600 leading-relaxed max-w-2xl">
                    Every complaint passes through structured bilingual AI classification, registry verification,
                    human approval, and deterministic dependency enforcement—all backed by persistent storage.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="civic-card-interactive p-5 rounded-xl border border-slate-200 bg-white">
                    <p className="font-mono text-xs font-semibold text-blue-700">01 · BILINGUAL GEMINI AI</p>
                    <p className="mt-1.5 text-sm font-bold text-slate-900">English & বাংলা Understanding</p>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                      Extracts infrastructure assets, matches the department responsibility registry, and flags low-confidence reports for manual review.
                    </p>
                  </div>

                  <div className="civic-card-interactive p-5 rounded-xl border border-slate-200 bg-white">
                    <p className="font-mono text-xs font-semibold text-sky-700">02 · AUTOMATIC UNLOCK ENGINE</p>
                    <p className="mt-1.5 text-sm font-bold text-slate-900">Zero Premature Dispatch</p>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                      Dependent tasks cannot start prematurely; the moment prerequisites finish, downstream departments unlock and receive instant alerts.
                    </p>
                  </div>

                  <div className="civic-card-interactive p-5 rounded-xl border border-slate-200 bg-white">
                    <p className="font-mono text-xs font-semibold text-amber-700">03 · BOTTLENECK RADAR</p>
                    <p className="mt-1.5 text-sm font-bold text-slate-900">Real-Time SLA Escalation</p>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                      Identifies exact overdue upstream tasks actively delaying downstream departments and surfaces root-cause warnings.
                    </p>
                  </div>

                  <div className="civic-card-interactive p-5 rounded-xl border border-slate-200 bg-white">
                    <p className="font-mono text-xs font-semibold text-emerald-700">04 · TRANSPARENT TRACKING</p>
                    <p className="mt-1.5 text-sm font-bold text-slate-900">Sanitized Citizen Timeline</p>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                      Citizens monitor assigned agencies and completion progress by Tracking ID while internal officer notes remain private.
                    </p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="h-full min-h-[300px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 relative shadow-lg shadow-slate-900/10">
                  {!fieldImgError ? (
                    <img
                      src="/src/assets/images/urban_infrastructure_coordination_1797137463159.jpg"
                      alt="Municipal engineers coordinating underground water utilities and road resurfacing"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      onError={() => setFieldImgError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-8 text-slate-400">
                      <MapPin className="w-8 h-8" />
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/55 to-transparent p-6 text-white">
                    <div className="flex items-center gap-2 text-xs font-mono text-sky-300">
                      <GitBranch className="w-3.5 h-3.5" />
                      WATER → DRAINAGE → ROAD MAINTENANCE
                    </div>
                    <p className="mt-1.5 text-sm text-slate-100">
                      Coordinated field execution verified by photographic evidence and authorized closure sign-off.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom High-Contrast Capabilities Strip */}
        <section className="max-w-[1280px] mx-auto px-6 py-12 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <GitBranch className="w-4 h-4 text-blue-700" />
              Cycle-Checked DAG Engine
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              Deterministic Bottleneck Detection
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <MapPin className="w-4 h-4 text-sky-700" />
              OpenStreetMap Spatial Intelligence
            </span>
          </div>
          <button
            type="button"
            onClick={() => enterWorkspaceAs('user-admin', '/admin/workflows')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-[#0B1429] to-blue-900 hover:from-blue-800 hover:to-blue-700 rounded-lg shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Inspect Live Dependency Graph
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      </main>

      <footer className="bg-[#070D1C] text-slate-400 border-t border-slate-800">
        <div className="max-w-[1280px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <div>
            <p className="font-display text-sm font-bold text-white">CoordiAI</p>
            <p className="mt-1">AI-Powered Interdepartmental Coordination & Civic Intelligence Platform</p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <button type="button" onClick={() => onNavigate('/submit')} className="hover:text-white cursor-pointer">
              Submit Complaint
            </button>
            <button type="button" onClick={() => onNavigate('/track')} className="hover:text-white cursor-pointer">
              Track Complaint
            </button>
            <button
              type="button"
              onClick={() => enterWorkspaceAs('user-admin', '/admin')}
              className="hover:text-white cursor-pointer"
            >
              Command Center
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
