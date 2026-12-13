import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Upload,
  AlertCircle,
  Loader2,
  Crosshair,
  FileText,
  ArrowRight,
  GitBranch,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { LeafletMap } from '../components/LeafletMap';
import type { AiAnalysis } from '../types';

interface SubmitComplaintPageProps {
  onNavigate: (route: string) => void;
  embedded?: boolean;
}

const CATEGORIES = [
  'Water Supply',
  'Road Maintenance',
  'Drainage',
  'Electricity',
  'Sanitation',
  'Public Safety',
  'Other',
];

const URGENCIES: Array<'Low' | 'Medium' | 'High' | 'Critical'> = ['Low', 'Medium', 'High', 'Critical'];

interface SubmissionResult {
  complaint: {
    id: string;
    tracking_id: string;
    title: string;
    location: string;
    location_verified: boolean;
    status: string;
  };
  aiAnalysis: AiAnalysis | null;
  aiError: string | null;
}

export function SubmitComplaintPage({ onNavigate, embedded = false }: SubmitComplaintPageProps) {
  const { user } = useAuth();
  const [citizenName, setCitizenName] = useState(user?.fullName || '');
  const [contactNumber, setContactNumber] = useState(user?.phone || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState('Water Supply');
  const [urgency, setUrgency] = useState<'Low' | 'Medium' | 'High' | 'Critical'>('High');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationVerified, setLocationVerified] = useState(false);
  const [geocoding, setGeocoding] = useState(false);

  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageFileName, setImageFileName] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SubmissionResult | null>(null);

  const fillEnglishDemoScenario = () => {
    setCitizenName(citizenName || 'Priya Dasgupta');
    setContactNumber(contactNumber || '+91-98300-20099');
    setTitle('Underground water pipeline leakage and damaged road surface');
    setDescription(
      'Water is leaking from an underground pipeline in our locality, and the road above it is damaged. Continuous seepage has undermined the asphalt and is also pooling near the roadside storm drain.'
    );
    setLocation('Lake Town Block A, VIP Road, Kolkata');
    setCategory('Water Supply');
    setUrgency('Critical');
    setCoords({ lat: 22.6054, lng: 88.4046 });
    setLocationVerified(true);
  };

  const fillBengaliDemoScenario = () => {
    setCitizenName(citizenName || 'রাহুল চ্যাটার্জী (Rahul Chatterjee)');
    setContactNumber(contactNumber || '+91-98310-77451');
    setTitle('রাস্তার নিচে জলের পাইপ লিক এবং ভাঙা রাস্তা');
    setDescription(
      'আমাদের এলাকার রাস্তার নিচে জলের পাইপ ফেটে ক্রমাগত জল বেরোচ্ছে এবং উপরের পিচের রাস্তা ভেঙে বড় গর্ত হয়ে গেছে। নর্দমাতেও জল জমে আছে।'
    );
    setLocation('Shyambazar 5 Point Crossing, North Kolkata');
    setCategory('Water Supply');
    setUrgency('High');
    setCoords({ lat: 22.6016, lng: 88.3736 });
    setLocationVerified(true);
  };

  const handleGeocode = async () => {
    if (location.trim().length < 3) {
      setError('Enter a locality or street address first to verify coordinates.');
      return;
    }
    setError(null);
    setGeocoding(true);
    try {
      const geo = await apiRequest<{
        verified: boolean;
        latitude: number | null;
        longitude: number | null;
      }>(`/api/geocode?q=${encodeURIComponent(location.trim())}`);
      if (geo.verified && geo.latitude !== null && geo.longitude !== null) {
        setCoords({ lat: geo.latitude, lng: geo.longitude });
        setLocationVerified(true);
      } else {
        setLocationVerified(false);
        setError('Could not automatically geocode this address. You can click directly on the map to pin the location.');
      }
    } catch {
      setError('Geocoding lookup failed. Click on the map to pin coordinates manually.');
    } finally {
      setGeocoding(false);
    }
  };

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setLocationVerified(true);
      },
      () => {
        setError('Location permission denied. Please enter the locality name or click directly on the map.');
      }
    );
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('Image exceeds 4 MB limit.');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please upload a JPG, PNG, or WEBP image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImageDataUrl(String(reader.result || ''));
      setImageFileName(file.name);
      setError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<SubmissionResult>('/api/complaints', {
        method: 'POST',
        body: {
          citizenName,
          contactNumber,
          title,
          description,
          location,
          latitude: coords?.lat ?? null,
          longitude: coords?.lng ?? null,
          locationVerified,
          category,
          urgency,
          imageDataUrl: imageDataUrl || undefined,
          imageFileName: imageFileName || undefined,
        },
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setResult(null);
    setTitle('');
    setDescription('');
    setLocation('');
    setCoords(null);
    setLocationVerified(false);
    setImageDataUrl(null);
    setImageFileName('');
  };

  const content = (
    <div className="max-w-[1160px] mx-auto px-6 py-8">
      {result ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200">
            <div>
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700">
                <CheckCircle2 className="w-5 h-5" />
                Complaint Registered & Saved to Database
              </div>
              <h1 className="mt-2 font-display text-2xl font-bold text-slate-900">
                {result.complaint.title}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Location: {result.complaint.location} ·{' '}
                {result.complaint.location_verified ? 'Coordinates Verified' : 'Unverified Location'}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-slate-900 text-white shrink-0">
              <p className="text-xs text-slate-300">Official Tracking ID</p>
              <p className="mt-1 font-mono text-xl font-semibold tracking-wide">
                {result.complaint.tracking_id}
              </p>
            </div>
          </div>

          {result.aiError && (
            <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 shrink-0 text-amber-700 mt-0.5" />
              <div>
                <p className="font-semibold">Complaint saved; AI analysis requires retry by administrator</p>
                <p className="mt-1 text-amber-800">{result.aiError}</p>
              </div>
            </div>
          )}

          {result.aiAnalysis && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    Gemini Structured Intelligence Preview
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Pending official administrator review and approval before department task dispatch.
                  </p>
                </div>
                <div className="text-xs font-mono text-slate-600 tabular-nums">
                  Language: {result.aiAnalysis.detected_language} · Confidence:{' '}
                  {Math.round(result.aiAnalysis.confidence * 100)}%
                </div>
              </div>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800">
                <p className="font-semibold text-slate-900">Extracted Problem Summary</p>
                <p className="mt-1 leading-relaxed">{result.aiAnalysis.complaint_summary}</p>
                <p className="mt-2 text-xs text-slate-600">
                  Affected Infrastructure: {result.aiAnalysis.affected_infrastructure.join(' · ') || 'General civic asset'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg border border-slate-200">
                  <p className="text-sm font-semibold text-slate-900 mb-3">
                    Recommended Departments ({result.aiAnalysis.department_reasons.length})
                  </p>
                  <div className="space-y-3">
                    {result.aiAnalysis.department_reasons.map((d) => (
                      <div key={d.department_code} className="text-sm border-b last:border-b-0 border-slate-100 pb-2.5 last:pb-0">
                        <p className="font-semibold text-slate-900">
                          {d.department_name}{' '}
                          <span className="font-mono text-xs text-slate-500">({d.department_code})</span>
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">{d.reason}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-lg border border-slate-200">
                  <p className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-1.5">
                    <GitBranch className="w-4 h-4 text-blue-700" />
                    Proposed Ordered Workflow ({result.aiAnalysis.recommended_tasks.length} Steps)
                  </p>
                  <ol className="space-y-2.5 text-sm">
                    {result.aiAnalysis.recommended_tasks.map((t) => {
                      const deps = result.aiAnalysis!.dependencies.filter((d) => d.task_step_key === t.step_key);
                      return (
                        <li key={t.step_key} className="border-b last:border-b-0 border-slate-100 pb-2 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-900">
                              <span className="font-mono text-xs text-blue-700 mr-1.5">{t.step_key}</span>
                              {t.title}
                            </span>
                            <span className="font-mono text-xs text-slate-500 whitespace-nowrap">
                              {t.department_code} · {t.suggested_deadline_hours}h
                            </span>
                          </div>
                          {deps.length > 0 && (
                            <p className="text-xs text-amber-700 mt-0.5">
                              Depends on: {deps.map((d) => d.depends_on_step_key).join(', ')} — {deps[0].reason}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate(`/track?id=${encodeURIComponent(result.complaint.tracking_id)}`)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              Track Complaint Progress
              <ArrowRight className="w-4 h-4" />
            </button>
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate(`/admin/complaints/${result.complaint.id}`)}
                className="px-4 py-2.5 text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Open in Admin Approval Queue
              </button>
            )}
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
            >
              Submit Another Complaint
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <section className="rounded-2xl civic-command-surface border border-slate-800 text-white overflow-hidden shadow-xl shadow-slate-900/15">
            <div className="h-1 bg-gradient-to-r from-emerald-400 via-sky-400 to-blue-600" />
            <div className="p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div>
                <p className="font-mono text-xs text-sky-400">
                  CITIZEN INTAKE · ENGLISH &amp; বাংলা GEMINI INTELLIGENCE
                </p>
                <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  Citizen Complaint Submission Portal
                </h1>
                <p className="mt-1 text-sm text-slate-300 max-w-2xl">
                  Report civic infrastructure problems in English or Bengali. CoordiAI extracts affected assets,
                  matches municipal departments, and proposes dependency-ordered tasks automatically.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={fillEnglishDemoScenario}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 rounded-lg shadow-sm whitespace-nowrap cursor-pointer"
                >
                  Sample: Pipeline + Road (EN)
                </button>
                <button
                  type="button"
                  onClick={fillBengaliDemoScenario}
                  className="px-3.5 py-2 text-xs font-semibold text-sky-200 bg-slate-800/90 hover:bg-slate-700 border border-slate-700 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  নমুনা: পাইপ ও রাস্তা (বাংলা)
                </button>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-7 shadow-xs">

            {error && (
              <div className="mt-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={citizenName}
                    onChange={(e) => setCitizenName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Contact Number *</label>
                  <input
                    type="tel"
                    required
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="+91-98300-00000"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-blue-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Complaint Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short summary of the civic issue (English or বাংলা)"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-blue-700"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Detailed Complaint Description * (English or Bengali supported)
                </label>
                <textarea
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the problem in detail, including any secondary impacts (e.g., water leakage damaging the road or flooding nearby drains)..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-blue-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Primary Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-blue-700"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Reported Urgency</label>
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as typeof urgency)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-blue-700"
                  >
                    {URGENCIES.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Location + Interactive Leaflet Picker */}
              <div className="space-y-2.5">
                <label className="block text-sm font-medium text-slate-700">Locality / Address *</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Street name, ward number, landmark, city"
                    className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:border-blue-700"
                  />
                  <button
                    type="button"
                    onClick={handleGeocode}
                    disabled={geocoding}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    {geocoding ? 'Locating...' : 'Find on Map'}
                  </button>
                  <button
                    type="button"
                    onClick={handleUseBrowserGps}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    Use GPS
                  </button>
                </div>

                <LeafletMap
                  mode="picker"
                  selectedCoords={coords}
                  onPickCoords={(lat, lng) => {
                    setCoords({ lat, lng });
                    setLocationVerified(true);
                  }}
                  heightClass="h-56"
                />
                <p className="text-xs text-slate-500 font-mono">
                  {coords
                    ? `Verified pin: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)} (click map to reposition)`
                    : 'Click anywhere on the OpenStreetMap canvas to drop a verified location pin.'}
                </p>
              </div>

              {/* Optional Evidence Photo */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Site Photo (Optional, JPG/PNG/WEBP up to 4 MB)
                </label>
                <div className="flex items-center gap-4">
                  <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer">
                    <Upload className="w-4 h-4 text-slate-500" />
                    {imageFileName ? 'Replace Photo' : 'Attach Photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleImageChange}
                      className="hidden"
                    />
                  </label>
                  {imageFileName && (
                    <span className="text-xs text-slate-600 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-blue-700" />
                      {imageFileName}
                    </span>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-4">
                <p className="text-xs text-slate-500">
                  Submitting saves the record and triggers real Google Gemini analysis.
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 disabled:opacity-60 rounded-lg shadow-sm transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analyzing with Gemini...
                    </>
                  ) : (
                    'Submit & Run AI Analysis'
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Right Column Guidance */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="font-display text-base font-semibold text-slate-900">
                What happens after submission
              </h2>
              <ol className="mt-4 space-y-3.5 text-sm text-slate-600">
                <li>
                  <span className="font-mono text-xs font-semibold text-blue-700 block">01. Unique Tracking ID</span>
                  Your complaint is saved permanently and assigned an official tracking reference.
                </li>
                <li>
                  <span className="font-mono text-xs font-semibold text-blue-700 block">02. Multi-Department Matching</span>
                  Gemini parses English or Bengali descriptions against the official municipal responsibility registry.
                </li>
                <li>
                  <span className="font-mono text-xs font-semibold text-blue-700 block">03. Administrator Approval</span>
                  An authorized official reviews the proposed task dependencies before dispatching work orders.
                </li>
                <li>
                  <span className="font-mono text-xs font-semibold text-blue-700 block">04. Verified Closure</span>
                  Your complaint is closed only after every assigned department submits completion reports and closure is approved.
                </li>
              </ol>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Already have a Tracking ID?
              </h2>
              <p className="mt-1.5 text-sm text-slate-600">
                Check real-time department assignments and completed milestones without signing in.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/track')}
                className="mt-4 w-full py-2 px-4 text-sm font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
              >
                Open Complaint Tracker
              </button>
            </div>
          </aside>
        </div>
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1160px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="font-display text-lg font-bold text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            CoordiAI
          </button>
          <div className="flex items-center gap-6 text-sm font-medium text-slate-600">
            <button type="button" onClick={() => onNavigate('/track')} className="hover:text-slate-900 cursor-pointer">
              Track Complaint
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
