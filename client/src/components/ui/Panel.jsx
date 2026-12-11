import { useContext } from 'react';
import { AlertCircle, CheckCircle, HelpCircle, Loader2, MinusCircle } from 'lucide-react';
import { daysUntil, formatNumber, formatValue } from '../../lib/format';
import { PanelFlushContext } from './panelContext';

// Tailwind needs literal class names, so accents map to full strings.
const ACCENTS = {
  blue: { border: 'border-blue-500/20', text: 'text-blue-400', bg: 'bg-blue-500/10', soft: 'bg-blue-500/5' },
  purple: { border: 'border-purple-500/20', text: 'text-purple-400', bg: 'bg-purple-500/10', soft: 'bg-purple-500/5' },
  emerald: { border: 'border-emerald-500/20', text: 'text-emerald-400', bg: 'bg-emerald-500/10', soft: 'bg-emerald-500/5' },
  cyan: { border: 'border-cyan-500/20', text: 'text-cyan-400', bg: 'bg-cyan-500/10', soft: 'bg-cyan-500/5' },
  amber: { border: 'border-amber-500/20', text: 'text-amber-400', bg: 'bg-amber-500/10', soft: 'bg-amber-500/5' },
  pink: { border: 'border-pink-500/20', text: 'text-pink-400', bg: 'bg-pink-500/10', soft: 'bg-pink-500/5' },
};

// Titled result section used by every investigation module.
// The accent colours only the icon; titles stay neutral for a calm,
// consistent hierarchy across modules.
export function Panel({ title, subtitle, icon: Icon, accent = 'blue', actions, children, className = '' }) {
  const colors = ACCENTS[accent];
  const flush = useContext(PanelFlushContext);
  const frame = flush ? '' : 'rounded-2xl border border-white/[0.07] bg-surface p-5 sm:p-6';

  return (
    <section className={`${frame} ${className}`}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <div className={`shrink-0 rounded-lg ${colors.bg} p-2.5 ${colors.text}`}>
              <Icon size={18} />
            </div>
          )}

          <div className="min-w-0">
            <h4 className="font-semibold text-white">{title}</h4>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
        </div>

        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>

      {children}
    </section>
  );
}

export function Field({ label, value, className = '', mono = false }) {
  const display = value === 'Not available' ? null : formatValue(value);

  return (
    <div className={`rounded-lg border border-white/[0.06] bg-white/[0.02] px-4 py-3 ${className}`}>
      <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      {display === null ? (
        <p className="text-sm text-slate-600">Not available</p>
      ) : (
        <p className={`break-words text-sm font-medium text-slate-200 ${mono ? 'font-mono text-xs' : ''}`}>{display}</p>
      )}
    </div>
  );
}

export function Stat({ label, value, icon: Icon, tone = 'text-white' }) {
  return (
    <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-4 py-3">
      <div className="flex items-center gap-2 text-slate-500">
        {Icon && <Icon size={14} />}
        <p className="text-[11px] font-medium uppercase tracking-wide">{label}</p>
      </div>
      <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${tone}`}>{formatNumber(value)}</p>
    </div>
  );
}

export function Notice({ tone = 'amber', title, children }) {
  const colors = ACCENTS[tone];

  return (
    <div className={`rounded-lg border ${colors.border} ${colors.soft} p-4`}>
      {title && <p className={`text-sm font-medium ${colors.text}`}>{title}</p>}
      {children && <div className={`${title ? 'mt-2' : ''} break-words text-xs text-slate-400`}>{children}</div>}
    </div>
  );
}

export function LoadingBlock({ label }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-white/[0.05] bg-white/[0.02] p-4 text-sm text-slate-400">
      <Loader2 size={16} className="animate-spin text-blue-400" />
      {label}
    </div>
  );
}

const MODULE_STATUS = {
  pending: { icon: MinusCircle, className: 'text-slate-500', label: 'Queued' },
  loading: { icon: Loader2, className: 'text-blue-400', label: 'Running', spin: true },
  running: { icon: Loader2, className: 'text-blue-400', label: 'Running', spin: true },
  success: { icon: CheckCircle, className: 'text-emerald-400', label: 'Complete' },
  error: { icon: AlertCircle, className: 'text-red-400', label: 'Failed' },
  cancelled: { icon: MinusCircle, className: 'text-amber-400', label: 'Cancelled' },
  skipped: { icon: HelpCircle, className: 'text-slate-500', label: 'Skipped' },
};

export function ModuleStatusIcon({ status, size = 14 }) {
  const view = MODULE_STATUS[status] || MODULE_STATUS.pending;
  const Icon = view.icon;

  return <Icon size={size} className={`${view.className} ${view.spin ? 'animate-spin' : ''}`} aria-label={view.label} />;
}

// Countdown pill for expiry dates (certificates, domain registrations).
export function ExpiryBadge({ date, label = 'Expires' }) {
  const days = daysUntil(date);
  if (days === null) return null;

  const tone = days < 0
    ? 'bg-red-500/10 text-red-400'
    : days <= 30
      ? 'bg-amber-500/10 text-amber-400'
      : 'bg-emerald-500/10 text-emerald-400';

  const text = days < 0 ? `Expired ${-days} day${days === -1 ? '' : 's'} ago` : `${label} in ${formatNumber(days)} day${days === 1 ? '' : 's'}`;

  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone}`}>{text}</span>;
}

// Small labelled count chip ("A 2", "MX 4").
export function CountChip({ label, count, active = false, onClick }) {
  const Tag = onClick ? 'button' : 'span';

  return (
    <Tag
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
        active ? 'border-blue-500/40 bg-blue-500/10 text-blue-300' : 'border-white/[0.07] bg-white/[0.02] text-slate-300'
      } ${onClick ? 'hover:border-blue-500/30' : ''}`}
    >
      <span className="font-medium">{label}</span>
      <span className="tabular-nums text-slate-500">{formatNumber(count)}</span>
    </Tag>
  );
}
