import { useEffect, useState, useCallback } from 'react';
import { Bell, CheckCheck, AlertTriangle, Info, ArrowRight } from 'lucide-react';
import { apiRequest, formatDateTime } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { NotificationItem } from '../types';

interface NotificationsPageProps {
  onNavigate: (route: string) => void;
  onUnreadChange?: (count: number) => void;
}

export function NotificationsPage({ onNavigate, onUnreadChange }: NotificationsPageProps) {
  const { user } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/api/notifications');
      const list = res.notifications || [];
      setItems(list);
      onUnreadChange?.(list.filter((n) => n.is_read === 0).length);
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange]);

  useEffect(() => {
    loadNotifications().catch(() => {});
  }, [loadNotifications]);

  const markRead = async (id: string) => {
    await apiRequest('/api/notifications/mark-read', { method: 'POST', body: { id } });
    await loadNotifications();
  };

  const markAllRead = async () => {
    await apiRequest('/api/notifications/mark-read', { method: 'POST', body: { all: true } });
    await loadNotifications();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Notifications & Bottleneck Alerts
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Workflow approvals, automatic task unlocks, overdue escalations, and closure notices for your role.
          </p>
        </div>

        <button
          type="button"
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer self-start"
        >
          <CheckCheck className="w-4 h-4" />
          Mark All Read
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading notifications...</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500 flex flex-col items-center gap-2">
            <Bell className="w-6 h-6 text-slate-300" />
            No notifications yet for your account.
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                n.is_read === 0 ? 'bg-blue-50/35' : 'bg-white'
              }`}
            >
              <div className="flex items-start gap-3">
                {n.severity === 'critical' || n.severity === 'warning' ? (
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      n.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                    }`}
                  />
                ) : (
                  <Info className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                    {n.is_read === 0 && (
                      <span className="text-xs font-semibold text-blue-700">· Unread</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{n.message}</p>
                  <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                    {formatDateTime(n.created_at)}
                    {n.tracking_id ? ` · ${n.tracking_id}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {n.complaint_id && (
                  <button
                    type="button"
                    onClick={() => {
                      if (user?.role === 'citizen' && n.tracking_id) {
                        onNavigate(`/track?id=${encodeURIComponent(n.tracking_id)}`);
                      } else {
                        onNavigate(`/admin/complaints/${n.complaint_id}`);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Open Case
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {n.is_read === 0 && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
