import { Link, Outlet } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

// Admin pages for non-administrators show an access-denied panel.
// This is only navigation: the server rejects /api/admin requests
// from non-administrators with 403 regardless of what the UI shows.
export default function RequireAdmin() {
  const { user } = useAuth();

  if (user?.role !== 'admin') return <AccessDenied />;

  return <Outlet />;
}

export function AccessDenied() {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-red-500/20 bg-surface p-10 text-center">
      <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/10 text-red-400">
        <ShieldAlert size={24} />
      </div>
      <h1 className="text-lg font-semibold text-white">Access denied</h1>
      <p className="mt-2 text-sm text-slate-400">This area is restricted to TRACE administrators.</p>
      <Link to="/" className="mt-6 inline-block text-sm text-blue-400 hover:text-blue-300">Back to dashboard</Link>
    </div>
  );
}
