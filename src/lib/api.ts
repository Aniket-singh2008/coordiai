let authTokenInMemory: string | null = null;

export function setAuthToken(token: string | null): void {
  authTokenInMemory = token;
}

export function getAuthToken(): string | null {
  return authTokenInMemory;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    token?: string | null;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CoordiAI',
  };
  const token = options.token !== undefined ? options.token : authTokenInMemory;
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method || 'GET',
      headers,
      credentials: 'same-origin',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out. Please try again.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  const text = await response.text();
  let data: unknown = {};
  let parsedJson = true;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      parsedJson = false;
      data = { error: text };
    }
  }

  if (!response.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed with status ${response.status}`;
    throw new Error(errMsg);
  }

  if (text && !parsedJson && path.startsWith('/api/')) {
    throw new Error('Unexpected non-JSON response from server. Retrying connection...');
  }

  return data as T;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatRelativeDeadline(iso: string | null | undefined, isCompleted = false): {
  label: string;
  isOverdue: boolean;
} {
  if (!iso) return { label: 'No deadline', isOverdue: false };
  const diffMs = new Date(iso).getTime() - Date.now();
  const absHours = Math.max(1, Math.round(Math.abs(diffMs) / 3600000));
  if (isCompleted) {
    return { label: `Due ${formatShortDate(iso)}`, isOverdue: false };
  }
  if (diffMs < 0) {
    const days = Math.floor(absHours / 24);
    const hrs = absHours % 24;
    return {
      label: days > 0 ? `Overdue by ${days}d ${hrs}h` : `Overdue by ${absHours}h`,
      isOverdue: true,
    };
  }
  const days = Math.floor(absHours / 24);
  const hrs = absHours % 24;
  return {
    label: days > 0 ? `Due in ${days}d ${hrs}h` : `Due in ${absHours}h`,
    isOverdue: false,
  };
}

export function getStatusTextClass(status: string): string {
  switch (status) {
    case 'Resolved':
    case 'Completed':
    case 'approved':
    case 'modified_and_approved':
      return 'text-emerald-700 font-semibold';
    case 'Blocked':
    case 'Pending Review':
    case 'Pending Closure':
    case 'Pending':
    case 'pending':
      return 'text-amber-700 font-semibold';
    case 'Overdue':
    case 'Critical':
    case 'Rejected':
    case 'rejected':
      return 'text-red-700 font-semibold';
    case 'In Progress':
    case 'Accepted':
    case 'AI Analyzed':
    case 'Approved & Assigned':
      return 'text-blue-700 font-semibold';
    default:
      return 'text-slate-700 font-medium';
  }
}

export function getUrgencyTextClass(urgency: string): string {
  switch (urgency) {
    case 'Critical':
      return 'text-red-700 font-semibold';
    case 'High':
      return 'text-amber-700 font-semibold';
    case 'Medium':
      return 'text-blue-700 font-medium';
    default:
      return 'text-slate-600 font-medium';
  }
}
