import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Radar, X } from 'lucide-react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { ADMIN_NAVIGATION, NAVIGATION, SYSTEM_NAVIGATION } from './navigation';

function navClass({ isActive }) {
  return `
    relative flex w-full items-center gap-3 rounded-lg
    px-3 py-2.5 text-sm transition-colors
    ${
      isActive
        ? 'bg-blue-500/10 font-medium text-blue-300 before:absolute before:inset-y-2 before:-left-3 before:w-0.5 before:rounded-full before:bg-blue-400'
        : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
    }
  `;
}

function SectionLabel({ children, tone = 'text-slate-500' }) {
  return <p className={`mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] ${tone}`}>{children}</p>;
}

// Polls the backend health endpoint for the status card.
function useBackendStatus() {
  const [status, setStatus] = useState({ online: null, version: null });

  useEffect(() => {
    let cancelled = false;

    async function check() {
      try {
        const data = await api.health();
        if (!cancelled) setStatus({ online: true, version: data.version || null });
      } catch {
        if (!cancelled) setStatus((current) => ({ ...current, online: false }));
      }
    }

    check();
    const interval = setInterval(check, 30000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  return status;
}

function NavItem({ item, onNavigate }) {
  const Icon = item.icon;

  return (
    <NavLink to={item.path} end={item.path === '/' || item.path === '/admin'} onClick={onNavigate} className={navClass}>
      <Icon size={17} className="shrink-0" />
      {item.name}
    </NavLink>
  );
}

export default function Sidebar({ open, onClose }) {
  const backend = useBackendStatus();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const statusView = backend.online === null
    ? { dot: 'bg-slate-500', text: 'text-slate-400', label: 'Checking backend...' }
    : backend.online
      ? { dot: 'bg-emerald-400', text: 'text-emerald-400', label: 'All systems operational' }
      : { dot: 'bg-red-400', text: 'text-red-400', label: 'Backend unreachable' };

  return (
    <aside
      className={`
        fixed inset-y-0 left-0 z-50 flex w-64 flex-col
        border-r border-white/[0.06] bg-sidebar
        transition-transform duration-300 ease-out
        lg:translate-x-0
        ${open ? 'translate-x-0 shadow-2xl shadow-black/60' : '-translate-x-full'}
      `}
      aria-label="Main navigation"
    >
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/[0.06] px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
            <Radar size={20} />
          </div>

          <div>
            <h1 className="text-base font-bold tracking-[0.22em] text-white">TRACE</h1>
            <p className="text-[9px] tracking-[0.2em] text-slate-500">DIGITAL INTELLIGENCE</p>
          </div>
        </div>

        <button className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.05] hover:text-white lg:hidden" onClick={onClose} aria-label="Close menu">
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 space-y-7 overflow-y-auto px-3 py-6">
        <div>
          <SectionLabel>Workspace</SectionLabel>
          <nav className="space-y-1">
            {NAVIGATION.map((item) => (
              <NavItem key={item.path} item={item} onNavigate={onClose} />
            ))}
          </nav>
        </div>

        {isAdmin && (
          <div>
            <SectionLabel tone="text-amber-500/80">Administration</SectionLabel>
            <nav className="space-y-1">
              {ADMIN_NAVIGATION.map((item) => (
                <NavItem key={item.path} item={item} onNavigate={onClose} />
              ))}
            </nav>
          </div>
        )}

        <div>
          <SectionLabel>System</SectionLabel>
          <nav className="space-y-1">
            {SYSTEM_NAVIGATION.map((item) => (
              <NavItem key={item.path} item={item} onNavigate={onClose} />
            ))}
          </nav>
        </div>
      </div>

      <div className="shrink-0 border-t border-white/[0.06] p-4">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${statusView.dot}`} />
          <span className={`text-xs font-medium ${statusView.text}`}>{statusView.label}</span>
        </div>
        <p className="mt-1 text-[10px] text-slate-600">
          TRACE Intelligence Engine {backend.version ? `v${backend.version}` : ''}
        </p>
      </div>
    </aside>
  );
}
