import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2, Radar } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

// Gate for the application: signed-out users go to the sign-in page.
// The server enforces access on every request; this is only navigation.
export default function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas text-slate-400">
        <Radar size={32} className="text-blue-400" />
        <span className="flex items-center gap-2 text-sm"><Loader2 size={15} className="animate-spin" /> Loading TRACE...</span>
      </div>
    );
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  return <Outlet />;
}
