import React, { useEffect, useState, useCallback } from 'react';
import { Building2, Plus, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { Department } from '../types';

export function DepartmentsPage() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [responsibilitiesText, setResponsibilitiesText] = useState('');
  const [headOfficerName, setHeadOfficerName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [slaHours, setSlaHours] = useState(36);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRespText, setEditRespText] = useState('');
  const [editSla, setEditSla] = useState(24);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ departments: Department[] }>('/api/departments');
      setDepartments(res.departments || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDepartments().catch(() => {});
  }, [loadDepartments]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      const responsibilities = responsibilitiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiRequest('/api/departments', {
        method: 'POST',
        body: {
          code,
          name,
          description,
          responsibilities,
          headOfficerName,
          contactEmail,
          slaHours,
        },
      });
      setFeedback(`Department "${name}" added to the official AI responsibility registry.`);
      setShowCreate(false);
      setCode('');
      setName('');
      setDescription('');
      setResponsibilitiesText('');
      setHeadOfficerName('');
      setContactEmail('');
      await loadDepartments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create department.');
    }
  };

  const handleSaveEdit = async (deptId: string) => {
    setError(null);
    setFeedback(null);
    try {
      const responsibilities = editRespText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiRequest(`/api/departments/${encodeURIComponent(deptId)}`, {
        method: 'PATCH',
        body: { responsibilities, slaHours: editSla },
      });
      setEditingId(null);
      setFeedback('Department responsibility registry updated. Future Gemini analyses will use this scope.');
      await loadDepartments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Department Responsibility Registry
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Official civic departments and responsibility scopes used to validate Google Gemini workflow recommendations.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer self-start"
        >
          <Plus className="w-4 h-4" />
          {showCreate ? 'Cancel' : 'Add Department'}
        </button>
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
        <form onSubmit={handleCreate} className="bg-white border border-blue-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Register New Civic Department
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department Code *</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. PARKS"
                className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Department Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Parks & Urban Forestry Department"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Core mandate and civic infrastructure owned"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Responsibility Keywords (comma-separated, used for AI matching)
            </label>
            <input
              type="text"
              required
              value={responsibilitiesText}
              onChange={(e) => setResponsibilitiesText(e.target.value)}
              placeholder="Fallen trees, Park maintenance, Roadside pruning"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Head Officer</label>
              <input
                type="text"
                value={headOfficerName}
                onChange={(e) => setHeadOfficerName(e.target.value)}
                placeholder="Officer name"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Email</label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="dept@coordiai.gov"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Default SLA (Hours)</label>
              <input
                type="number"
                min={4}
                max={336}
                value={slaHours}
                onChange={(e) => setSlaHours(Number(e.target.value) || 48)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              Save Department
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="p-8 text-center text-sm text-slate-500">Loading department registry...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {departments.map((d) => {
            const isEditing = editingId === d.id;
            return (
              <div key={d.id} className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs font-semibold text-blue-700">
                        {d.code} · Default SLA {d.sla_hours}h
                      </p>
                      <h2 className="mt-1 font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                        {d.name}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditing) {
                          setEditingId(null);
                        } else {
                          setEditingId(d.id);
                          setEditRespText(d.responsibilities.join(', '));
                          setEditSla(d.sla_hours);
                        }
                      }}
                      className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer shrink-0"
                    >
                      {isEditing ? 'Cancel' : 'Edit Scope'}
                    </button>
                  </div>

                  <p className="mt-2 text-xs text-slate-600 leading-relaxed">{d.description}</p>

                  {isEditing ? (
                    <div className="mt-4 space-y-3 pt-3 border-t border-slate-200">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Matched Responsibilities (comma-separated)
                        </label>
                        <textarea
                          rows={2}
                          value={editRespText}
                          onChange={(e) => setEditRespText(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <label className="text-xs text-slate-600">SLA Hours:</label>
                          <input
                            type="number"
                            min={4}
                            max={336}
                            value={editSla}
                            onChange={(e) => setEditSla(Number(e.target.value) || 24)}
                            className="w-20 px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(d.id)}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md cursor-pointer"
                        >
                          Save Changes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 pt-3 border-t border-slate-100">
                      <p className="text-[11px] font-semibold text-slate-500">AI Matching Responsibilities</p>
                      <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                        {d.responsibilities.join(' · ')}
                      </p>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>Lead: {d.head_officer_name}</span>
                  <span className="font-mono tabular-nums">
                    {d.completed_tasks || 0}/{d.total_tasks || 0} done ·{' '}
                    <span className="text-red-700">{d.overdue_tasks || 0} overdue</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
