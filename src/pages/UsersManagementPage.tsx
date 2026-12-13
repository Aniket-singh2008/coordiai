import React, { useEffect, useState, useCallback } from 'react';
import { UserPlus, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiRequest, formatShortDate } from '../lib/api';
import type { Department, UserRole } from '../types';

interface ManagedUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  department_id: string | null;
  department_name: string | null;
  department_code: string | null;
  phone: string;
  is_active: number;
  is_demo: number;
  created_at: string;
}

export function UsersManagementPage() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('officer');
  const [departmentId, setDepartmentId] = useState('');
  const [phone, setPhone] = useState('');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, dRes] = await Promise.all([
        apiRequest<{ users: ManagedUser[] }>('/api/users'),
        apiRequest<{ departments: Department[] }>('/api/departments'),
      ]);
      setUsers(uRes.users || []);
      setDepartments(dRes.departments || []);
      if (!departmentId && (dRes.departments || []).length > 0) {
        setDepartmentId(dRes.departments[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [departmentId]);

  useEffect(() => {
    loadData().catch(() => {});
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: {
          fullName,
          email,
          password,
          role,
          departmentId: role === 'officer' ? departmentId : null,
          phone,
        },
      });
      setFeedback(`User account "${fullName}" (${role}) created securely.`);
      setShowCreate(false);
      setFullName('');
      setEmail('');
      setPassword('');
      setPhone('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    }
  };

  const toggleActive = async (u: ManagedUser) => {
    setError(null);
    try {
      await apiRequest(`/api/users/${encodeURIComponent(u.id)}`, {
        method: 'PATCH',
        body: { isActive: u.is_active !== 1 },
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update account.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            User & Role Management
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Administrator-only control over municipal officers, department assignments, and account access.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap cursor-pointer self-start"
        >
          <UserPlus className="w-4 h-4" />
          {showCreate ? 'Cancel' : 'Add Account'}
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
            Create New Municipal Account
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email Address *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Password (min 8 chars) *</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="officer">Department Officer</option>
                <option value="admin">Administrator</option>
                <option value="citizen">Citizen</option>
              </select>
            </div>
            {role === 'officer' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Department *</label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-5 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              Create Account
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Account Type</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-slate-500">
                    Loading users...
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{u.full_name}</p>
                      <p className="font-mono text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-slate-800 capitalize">{u.role}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {u.department_name || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {u.is_demo ? 'Demo Profile' : 'Standard'} · {formatShortDate(u.created_at)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span className={u.is_active ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                        {u.is_active ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleActive(u)}
                        className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                      >
                        {u.is_active ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
