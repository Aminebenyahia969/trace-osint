import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

const TONES = {
  danger: { border: 'border-red-500/20', icon: 'bg-red-500/10 text-red-400', button: 'bg-red-600 hover:bg-red-500' },
  warning: { border: 'border-amber-500/25', icon: 'bg-amber-500/10 text-amber-400', button: 'bg-amber-600 hover:bg-amber-500' },
  primary: { border: 'border-blue-500/25', icon: 'bg-blue-500/10 text-blue-400', button: 'bg-blue-600 hover:bg-blue-500' },
};

// Confirmation for destructive or sensitive actions. onConfirm may return
// a promise; errors it throws are shown in the dialog.
export default function ConfirmDialog({ title, children, confirmLabel = 'Confirm', onConfirm, onClose, tone = 'danger' }) {
  const style = TONES[tone] || TONES.danger;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  async function confirm() {
    setBusy(true);
    setError('');

    try {
      await onConfirm();
    } catch (err) {
      setError(err.message || 'Action failed.');
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
      <div className={`w-full max-w-md rounded-2xl border ${style.border} bg-surface p-6 shadow-2xl`}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={`rounded-xl p-3 ${style.icon}`}>
              <AlertTriangle size={20} />
            </div>
            <h3 className="font-semibold text-white">{title}</h3>
          </div>
          <button onClick={onClose} disabled={busy} className="text-slate-500 hover:text-white" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="text-sm text-slate-300">{children}</div>

        {error && <p className="mt-4 rounded-lg bg-red-500/10 p-3 text-xs text-red-400">{error}</p>}

        <div className="mt-6 flex justify-end gap-3">
          <button
            onClick={onClose}
            disabled={busy}
            className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/[0.04]"
          >
            Cancel
          </button>
          <button
            onClick={confirm}
            disabled={busy}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${style.button}`}
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
