import React, { useState } from 'react';
import { CheckCircle2, AlertCircle, RotateCcw, Shield } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: { fullName, phone },
      });
      await refreshUser();
      setFeedback('Profile settings updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    setResetting(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/admin/reset-demo', {
        method: 'POST',
      });
      setFeedback(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset demo dataset.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Workspace & Platform Settings
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Manage your active perspective details and reset the demonstration dataset cleanly.
        </p>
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

      <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-slate-900 pb-3 border-b border-slate-200">
          Active Profile Details
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-slate-600 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
          <div>
            <span className="text-slate-400 block">Municipal Contact Email</span>
            <span className="font-mono text-slate-900">{user?.email}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Role & Department Scope</span>
            <span className="font-medium text-slate-900 capitalize">
              {user?.role}
              {user?.departmentName ? ` · ${user.departmentName}` : ''}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Display Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Contact Phone</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {user?.role === 'admin' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
            <Shield className="w-4 h-4 text-blue-700" />
            Demonstration Dataset Controls
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Restore the 6 civic departments, 10 labeled sample complaints (English and Bengali), blocked dependency
            chains, and overdue bottleneck examples to their initial state before starting a live presentation.
          </p>
          <button
            type="button"
            disabled={resetting}
            onClick={handleResetDemo}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            {resetting ? 'Restoring Demo Dataset...' : 'Reset Demonstration Dataset'}
          </button>
        </div>
      )}
    </div>
  );
}
