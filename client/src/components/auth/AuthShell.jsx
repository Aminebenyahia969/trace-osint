import { useState } from 'react';
import { Eye, EyeOff, Lock, Radar } from 'lucide-react';

// Shared frame for the sign-in and registration pages.
export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10 text-slate-200">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_top,rgba(37,99,235,0.08),transparent_60%)]" />

      <div className="relative w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400">
            <Radar size={24} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-[0.2em] text-white">TRACE</h1>
            <p className="text-[9px] tracking-[0.2em] text-slate-500">DIGITAL INTELLIGENCE</p>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.07] bg-surface p-6 shadow-xl shadow-black/30 sm:p-8 animate-rise-in">
          <h2 className="text-xl font-semibold tracking-tight text-white">{title}</h2>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>

        {footer && <div className="mt-6 text-center text-sm text-slate-400">{footer}</div>}

        <p className="mt-8 flex items-center justify-center gap-2 text-[11px] text-slate-600">
          <Lock size={11} /> Only investigate systems you are authorized to assess.
        </p>
      </div>
    </div>
  );
}

export function TextField({ label, error, type = 'text', ...props }) {
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';

  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-slate-300">{label}</span>
      <span className="relative block">
        <input
          {...props}
          type={isPassword && revealed ? 'text' : type}
          aria-invalid={Boolean(error)}
          className={`w-full rounded-lg border bg-canvas px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-blue-500/50 ${
            error ? 'border-red-500/50' : 'border-white/[0.08]'
          } ${isPassword ? 'pr-10' : ''}`}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((value) => !value)}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-slate-300"
            aria-label={revealed ? 'Hide password' : 'Show password'}
            title={revealed ? 'Hide password' : 'Show password'}
          >
            {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        )}
      </span>
      {error && <span className="mt-1 block text-[11px] text-red-400">{error}</span>}
    </label>
  );
}
