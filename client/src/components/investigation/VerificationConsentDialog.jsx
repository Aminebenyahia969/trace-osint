import { useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';

// Explicit authorization step before any active probing.
export default function VerificationConsentDialog({ domain, count, total, onConfirm, onClose }) {
  const [confirmed, setConfirmed] = useState(false);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg rounded-2xl border border-amber-500/20 bg-surface p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-amber-500/10 p-3 text-amber-400">
              <ShieldAlert size={22} />
            </div>
            <div>
              <h3 className="font-semibold text-white">Confirm active verification</h3>
              <p className="mt-1 text-xs text-slate-500">This step sends traffic to the target.</p>
            </div>
          </div>

          <button onClick={onClose} className="text-slate-500 hover:text-white" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-3 text-sm text-slate-300">
          <p>
            TRACE will resolve and connect to <span className="font-semibold text-white">{count}</span>{' '}
            hostname{count === 1 ? '' : 's'} under <span className="font-semibold text-white">{domain}</span> over
            HTTP and HTTPS.
          </p>

          {total > count && (
            <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-400">
              {total} hostnames were discovered. Only the first {count} will be checked (limit set in Settings).
            </p>
          )}

          <p className="text-xs text-slate-500">
            Only run active checks against systems you own or have written permission to test.
          </p>
        </div>

        <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
            className="mt-0.5 accent-cyan-500"
          />
          I confirm I am authorized to perform active testing against {domain}.
        </label>

        <div className="mt-6 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="rounded-lg border border-white/[0.08] px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-white/[0.04]"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={!confirmed}
            className="rounded-lg bg-cyan-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Start verification
          </button>
        </div>
      </div>
    </div>
  );
}
