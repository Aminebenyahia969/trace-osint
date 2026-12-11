import { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import Sidebar from './Sidebar';
import AccountMenu from './AccountMenu';
import { ADMIN_NAVIGATION, NAVIGATION, SYSTEM_NAVIGATION } from './navigation';

function currentPageName(pathname) {
  const match = [...NAVIGATION, ...ADMIN_NAVIGATION, ...SYSTEM_NAVIGATION]
    .filter((item) => item.path === '/' ? pathname === '/' : pathname.startsWith(item.path))
    .sort((a, b) => b.path.length - a.path.length)[0];

  return match?.name || 'TRACE';
}

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { pathname } = useLocation();
  const pageName = currentPageName(pathname);

  return (
    <div className="min-h-screen bg-canvas text-slate-200">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className="min-h-screen lg:ml-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-white/[0.06] bg-canvas/85 px-5 backdrop-blur-md sm:px-8">
          <div className="flex items-center gap-4">
            <button
              className="text-slate-400 lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={22} />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">{pathname.startsWith('/admin') ? 'Administration' : pathname.startsWith('/settings') ? 'System' : 'Workspace'}</span>
              <span className="text-slate-700">/</span>
              <span className="font-medium text-slate-200">{pageName}</span>
            </nav>
          </div>

          <AccountMenu />
        </header>

        <div className="mx-auto max-w-[1440px] p-4 sm:p-6 lg:p-8">
          <div key={pathname} className="animate-fade-in">
            <Outlet />
          </div>

          <footer className="mt-10 flex flex-wrap justify-between gap-3 border-t border-white/[0.04] pt-5 text-[11px] text-slate-600">
            <p>TRACE Digital Intelligence &copy; 2026</p>
            <p>Use only on systems you are authorized to assess.</p>
          </footer>
        </div>
      </main>
    </div>
  );
}
