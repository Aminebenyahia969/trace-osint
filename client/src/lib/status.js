// Display metadata for run statuses (literal classes for Tailwind).
export const RUN_STATUS = {
  queued: { label: 'Queued', badge: 'bg-slate-500/10 text-slate-300', dot: 'bg-slate-400 animate-pulse', text: 'text-slate-300' },
  running: { label: 'In progress', badge: 'bg-blue-500/10 text-blue-400', dot: 'bg-blue-400 animate-pulse', text: 'text-blue-400' },
  completed: { label: 'Completed', badge: 'bg-emerald-500/10 text-emerald-400', dot: 'bg-emerald-400', text: 'text-emerald-400' },
  failed: { label: 'Failed', badge: 'bg-red-500/10 text-red-400', dot: 'bg-red-400', text: 'text-red-400' },
  cancelled: { label: 'Cancelled', badge: 'bg-amber-500/10 text-amber-400', dot: 'bg-amber-400', text: 'text-amber-400' },
};

export const runStatus = (status) => RUN_STATUS[status] || RUN_STATUS.queued;

export const isActiveStatus = (status) => status === 'queued' || status === 'running';

export function formatDateTime(value) {
  return value ? new Date(value).toLocaleString() : '—';
}

export function formatDuration(start, end) {
  if (!start || !end) return null;
  const seconds = Math.max(0, Math.round((new Date(end) - new Date(start)) / 1000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export function timeAgo(value) {
  if (!value) return '';
  const seconds = Math.round((Date.now() - new Date(value)) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return new Date(value).toLocaleDateString();
}
