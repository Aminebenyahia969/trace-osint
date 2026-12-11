import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AuthShell, { TextField } from '../components/auth/AuthShell';

export default function LoginPage() {
  const { status, login, error: sessionError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from && location.state.from !== '/login' ? location.state.from : '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (status === 'authenticated') return <Navigate to={from} replace />;

  async function submit(event) {
    event.preventDefault();
    if (busy) return;

    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    setBusy(true);
    setError('');

    try {
      await login(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message);
      setPassword('');
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle="Access your investigations and intelligence."
      footer={<>New to TRACE? <Link to="/register" className="text-blue-400 hover:text-blue-300">Create an account</Link></>}
    >
      {sessionError && !error && (
        <p className="mb-4 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-400">{sessionError}</p>
      )}

      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField label="Email" type="email" autoComplete="username" value={email} maxLength={254}
          onChange={(event) => setEmail(event.target.value)} autoFocus />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} maxLength={128}
          onChange={(event) => setPassword(event.target.value)} />

        {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-xs text-red-400">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
        >
          {busy && <Loader2 size={15} className="animate-spin" />} Sign in
        </button>
      </form>
    </AuthShell>
  );
}
