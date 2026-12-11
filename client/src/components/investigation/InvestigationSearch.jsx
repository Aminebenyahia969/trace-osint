import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Lock, Radar, Search, Tag } from 'lucide-react';
import { api } from '../../api/client';
import { parseTarget } from '../../lib/target';

// Search card used on the dashboard and the investigations page.
// Creates a saved investigation; the server runs all modules.
export default function InvestigationSearch({ compact = false }) {
  const navigate = useNavigate();

  const [value, setValue] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;

    // Validate first so errors show here immediately.
    const parsed = parseTarget(value);

    if (parsed.error) {
      setError(parsed.error);
      return;
    }

    setError('');
    setBusy(true);

    try {
      const result = await api.createInvestigation({ target: value, name: name.trim() || undefined });
      navigate(`/investigations/${result.investigation.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <section className={`mb-6 rounded-2xl border border-blue-500/15 bg-surface sm:mb-8 ${compact ? 'p-5' : 'p-5 sm:p-6'}`} aria-labelledby="new-investigation-title">
      <div className="mb-4 flex items-center gap-3">
        <div className="rounded-lg bg-blue-500/15 p-2.5 text-blue-400">
          <Radar size={20} />
        </div>
        <div>
          <h3 id="new-investigation-title" className="font-semibold text-white">Start a new investigation</h3>
          <p className="mt-0.5 text-xs text-slate-400">Domain, IP address or URL. All modules run on the server and results are saved automatically.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex flex-1 items-center gap-3 rounded-xl border border-white/10 bg-canvas px-4 transition focus-within:border-blue-500/50">
            <Search size={17} className="shrink-0 text-slate-500" />
            <input
              id="investigation-target"
              autoComplete="off"
              spellCheck={false}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="example.com, 93.184.216.34 or https://..."
              className="w-full bg-transparent py-3.5 font-mono text-sm text-white outline-none placeholder:font-sans placeholder:text-slate-600"
              aria-label="Investigation target"
            />
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-canvas px-4 transition focus-within:border-blue-500/50 sm:w-60">
            <Tag size={15} className="shrink-0 text-slate-500" />
            <input
              value={name}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              placeholder="Name (optional)"
              className="w-full bg-transparent py-3.5 text-sm text-white outline-none placeholder:text-slate-600"
              aria-label="Investigation name"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-blue-500 active:bg-blue-700 disabled:opacity-60"
          >
            {busy && <Loader2 size={16} className="animate-spin" />}
            Investigate
          </button>
        </div>
      </form>

      {error && <p className="mt-3 text-xs text-red-400" role="alert">{error}</p>}

      <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500">
        <Lock size={12} />
        Only investigate systems and information you are authorized to assess.
      </div>
    </section>
  );
}
