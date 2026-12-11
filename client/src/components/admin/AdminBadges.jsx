import { ShieldCheck, User } from 'lucide-react';

export function RoleBadge({ role }) {
  const admin = role === 'admin';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
        admin ? 'bg-amber-500/10 text-amber-400' : 'bg-slate-500/10 text-slate-300'
      }`}
    >
      {admin ? <ShieldCheck size={11} /> : <User size={11} />}
      {admin ? 'Administrator' : 'User'}
    </span>
  );
}

export function AccountStatusBadge({ status }) {
  const active = status === 'active';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
        active ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-400' : 'bg-red-400'}`} />
      {active ? 'Active' : 'Deactivated'}
    </span>
  );
}

export function Avatar({ name, email }) {
  return (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-blue-400/25 bg-blue-500/10 text-xs font-bold text-blue-400"
      aria-hidden="true"
    >
      {(name || email || '?').charAt(0).toUpperCase()}
    </span>
  );
}
