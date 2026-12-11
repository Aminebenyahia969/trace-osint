import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

// Header account control: identity at a glance, details and sign-out
// in a small menu. Closes on outside click and Escape.
export default function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const isAdmin = user?.role === 'admin';
  const initial = (user?.name || user?.email || '?').charAt(0).toUpperCase();

  useEffect(() => {
    if (!open) return undefined;

    const onClick = (event) => !ref.current?.contains(event.target) && setOpen(false);
    const onKey = (event) => event.key === 'Escape' && setOpen(false);

    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-white/[0.04]"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
      >
        <span className="hidden min-w-0 text-right sm:block">
          <span className="block max-w-[180px] truncate text-xs font-semibold text-white">{user?.name}</span>
          <span className={`block text-[10px] ${isAdmin ? 'text-amber-400/90' : 'text-slate-500'}`}>
            {isAdmin ? 'Administrator' : 'Analyst'}
          </span>
        </span>
        <span className="flex h-9 w-9 items-center justify-center rounded-full border border-blue-400/30 bg-blue-500/15 text-sm font-bold text-blue-300">
          {initial}
        </span>
        <ChevronDown size={14} className={`hidden text-slate-500 transition sm:block ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-50 mt-2 w-72 animate-rise-in overflow-hidden rounded-xl border border-white/[0.08] bg-surface-raised shadow-2xl shadow-black/50"
        >
          <div className="border-b border-white/[0.06] p-4">
            <p className="truncate text-sm font-semibold text-white">{user?.name}</p>
            <p className="truncate text-xs text-slate-400">{user?.email}</p>
            <span
              className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                isAdmin ? 'bg-amber-500/10 text-amber-400' : 'bg-slate-500/10 text-slate-300'
              }`}
            >
              {isAdmin ? <ShieldCheck size={11} /> : <UserRound size={11} />}
              {isAdmin ? 'Administrator' : 'User'}
            </span>
          </div>

          <div className="p-1.5">
            <Link
              to="/settings#account"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/[0.05] hover:text-white"
            >
              <UserRound size={15} /> Account details
            </Link>
            <button
              role="menuitem"
              onClick={() => { setOpen(false); logout(); }}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-red-500/10 hover:text-red-300"
            >
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
