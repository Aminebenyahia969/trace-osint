import { AlertCircle, Loader2, RotateCw } from 'lucide-react';

export function PageLoading({ label = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center gap-3 rounded-2xl border border-white/[0.07] bg-surface p-10 text-sm text-slate-400">
      <Loader2 size={18} className="animate-spin text-blue-400" />
      {label}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const unavailable = error?.status === 503;

  if (error?.status === 403 && error?.data?.code === 'FORBIDDEN') {
    return (
      <div className="rounded-2xl border border-red-500/20 bg-red-500/[0.04] p-8 text-center">
        <AlertCircle size={26} className="mx-auto mb-3 text-red-400" />
        <p className="text-sm font-medium text-red-300">Access denied</p>
        <p className="mt-2 text-xs text-slate-400">Your account does not have permission to view this. Reload TRACE if your role was changed.</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-red-500/20 bg-red-500/[0.04] p-8 text-center">
      <AlertCircle size={26} className="mx-auto mb-3 text-red-400" />
      <p className="text-sm font-medium text-red-300">
        {unavailable ? 'Investigation storage is unavailable' : 'Something went wrong'}
      </p>
      <p className="mt-2 text-xs text-slate-400">{error?.message || 'The request failed.'}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-5 inline-flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-xs text-slate-300 hover:bg-white/[0.04]"
        >
          <RotateCw size={13} /> Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-surface p-10 text-center">
      {Icon && <Icon size={30} className="mx-auto mb-4 text-slate-600" />}
      <p className="text-sm text-slate-300">{title}</p>
      {children && <p className="mt-2 text-xs text-slate-500">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
