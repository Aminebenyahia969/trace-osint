import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AuthShell, { TextField } from '../components/auth/AuthShell';

const MIN_PASSWORD = 10;

export default function RegisterPage() {
  const { status, register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  if (status === 'authenticated') return <Navigate to="/" replace />;

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  function validate() {
    const next = {};
    if (!form.name.trim()) next.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (form.password.length < MIN_PASSWORD) next.password = `Use at least ${MIN_PASSWORD} characters.`;
    if (form.confirm !== form.password) next.confirm = 'The passwords do not match.';
    return next;
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;

    const next = validate();
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setBusy(true);

    try {
      await register(form.name.trim(), form.email.trim(), form.password);
      navigate('/', { replace: true });
    } catch (err) {
      setErrors({ [err.data?.field || 'form']: err.message });
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Your investigations are private to your account."
      footer={<>Already have an account? <Link to="/login" className="text-blue-400 hover:text-blue-300">Sign in</Link></>}
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField label="Name" autoComplete="name" value={form.name} maxLength={80} onChange={set('name')} error={errors.name} autoFocus />
        <TextField label="Email" type="email" autoComplete="email" value={form.email} maxLength={254} onChange={set('email')} error={errors.email} />
        <TextField label="Password" type="password" autoComplete="new-password" value={form.password} maxLength={128}
          onChange={set('password')} error={errors.password} />
        <p className="-mt-2 text-[11px] text-slate-500">At least {MIN_PASSWORD} characters. Avoid common passwords and your name or email.</p>
        <TextField label="Confirm password" type="password" autoComplete="new-password" value={form.confirm} maxLength={128}
          onChange={set('confirm')} error={errors.confirm} />

        {errors.form && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-xs text-red-400">{errors.form}</p>}

        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
        >
          {busy && <Loader2 size={15} className="animate-spin" />} Create account
        </button>
      </form>
    </AuthShell>
  );
}
