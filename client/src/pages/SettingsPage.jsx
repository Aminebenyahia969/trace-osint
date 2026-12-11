import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Database, RotateCcw, Server, SlidersHorizontal, UserRound } from 'lucide-react';
import { api } from '../api/client';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { RoleBadge } from '../components/admin/AdminBadges';
import { formatDateTime } from '../lib/status';
import { SETTING_LIMITS } from '../lib/settings';
import { Field, Panel } from '../components/ui/Panel';
import PageHeader from '../components/layout/PageHeader';

function NumberSetting({ label, description, settingKey, value, onChange }) {
  const { min, max } = SETTING_LIMITS[settingKey];
  const [draft, setDraft] = useState(String(value));

  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <label className="block text-sm font-medium text-slate-200" htmlFor={settingKey}>{label}</label>
      <p className="mt-1 text-xs text-slate-500">{description}</p>
      <input
        id={settingKey}
        type="number"
        min={min}
        max={max}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          // Show the value actually stored after range clamping.
          const number = Math.round(Number(draft));
          const clamped = Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : value;
          setDraft(String(clamped));
          onChange(settingKey, clamped);
        }}
        className="mt-3 w-40 rounded-lg border border-white/[0.08] bg-canvas px-3 py-2 text-sm text-white outline-none focus:border-blue-500/40"
      />
      <p className="mt-2 text-[10px] text-slate-600">Allowed range: {min}–{max}. Saved in this browser.</p>
    </div>
  );
}

function AccountPanel() {
  const { user } = useAuth();
  const [sessionExpiresAt, setSessionExpiresAt] = useState(null);

  useEffect(() => {
    let cancelled = false;
    api.me().then((result) => !cancelled && setSessionExpiresAt(result.sessionExpiresAt)).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!user) return null;

  return (
    <div id="account" className="scroll-mt-24">
      <Panel title="Account" subtitle="Your profile and current session" icon={UserRound} accent="blue">
        <div className="mb-5 flex flex-wrap items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-500/15 text-lg font-semibold text-blue-300">
            {(user.name || user.email).charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-white">{user.name || 'Unnamed account'}</p>
            <p className="truncate text-sm text-slate-400">{user.email}</p>
          </div>
          <RoleBadge role={user.role} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Role" value={user.role === 'admin' ? 'Administrator' : 'Analyst'} />
          <Field label="Member since" value={user.createdAt ? formatDateTime(user.createdAt) : null} />
          <Field label="Last sign-in" value={user.lastLoginAt ? formatDateTime(user.lastLoginAt) : null} />
          <Field label="Session expires" value={sessionExpiresAt ? formatDateTime(sessionExpiresAt) : null} />
        </div>
        <p className="mt-4 text-[11px] text-slate-500">
          Roles are assigned by an administrator. {user.role === 'admin'
            ? 'As an administrator you can view other users\' investigations read-only, but cannot change them.'
            : 'Your investigations are private to your account.'}
        </p>
      </Panel>
    </div>
  );
}

export default function SettingsPage() {
  const { settings, updateSetting, resetSettings } = useSettings();
  const [backend, setBackend] = useState({ loading: true });
  const [resetKey, setResetKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    // A degraded health check (database down) still returns a body.
    const health = api.health().catch((error) => (error.data?.status ? error.data : Promise.reject(error)));
    const stats = api.stats().catch(() => null);

    Promise.all([health, api.config(), stats])
      .then(([health, config, stats]) => !cancelled && setBackend({ loading: false, health, config, stats }))
      .catch((error) => !cancelled && setBackend({ loading: false, error: error.message }));

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <PageHeader eyebrow="System" title="Settings" description="Your account, system status and investigation preferences." />

      <div className="space-y-6">
        <AccountPanel />

        <Panel title="System Status" subtitle="TRACE backend and intelligence sources" icon={Server} accent="blue">
          {backend.loading ? (
            <p className="text-sm text-slate-500">Checking backend...</p>
          ) : backend.error ? (
            <p className="text-sm text-red-400">Backend unreachable: {backend.error}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Backend" value={backend.health.status === 'healthy' ? 'Online' : backend.health.status} />
              <Field label="Version" value={backend.config.version} />
              <Field label="Server verification limit" value={`${backend.config.limits.maxVerifyHosts} hosts per run`} />
              <Field
                label="RapidDNS source"
                value={backend.config.sources.rapidDnsConfigured ? 'Configured' : 'Not configured (set RAPIDDNS_API_KEY on the server)'}
              />
            </div>
          )}
          <p className="mt-4 text-[11px] text-slate-500">
            API keys and rate limits are configured on the server through environment variables and are never sent to the browser.
          </p>
        </Panel>

        <Panel
          title="Investigation Preferences"
          subtitle="Limits applied by this browser"
          icon={SlidersHorizontal}
          accent="blue"
          actions={
            <button
              onClick={() => {
                resetSettings();
                setResetKey((key) => key + 1);
              }}
              className="flex items-center gap-2 rounded-lg border border-white/[0.08] px-3 py-2 text-xs text-slate-300 hover:bg-white/[0.04]"
            >
              <RotateCcw size={13} /> Restore defaults
            </button>
          }
        >
          <div key={resetKey} className="grid gap-4 md:grid-cols-2">
            <NumberSetting
              label="Maximum hosts per verification run"
              description="Active verification checks at most this many discovered subdomains."
              settingKey="maxVerifyHosts"
              value={settings.maxVerifyHosts}
              onChange={updateSetting}
            />
            <NumberSetting
              label="Subdomains shown per domain on the map"
              description="Verified active subdomains are shown first."
              settingKey="mapSubdomainLimit"
              value={settings.mapSubdomainLimit}
              onChange={updateSetting}
            />
          </div>
        </Panel>

        <Panel title="Data Storage" subtitle="Saved investigations (PostgreSQL)" icon={Database} accent="purple">
          {backend.loading ? (
            <p className="text-sm text-slate-500">Checking database...</p>
          ) : backend.error ? (
            <p className="text-sm text-red-400">Status unavailable: backend unreachable.</p>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field
                  label="Database"
                  value={
                    !backend.health.database?.configured
                      ? 'Not configured (set DATABASE_URL on the server)'
                      : backend.health.database.connected
                        ? 'Connected'
                        : 'Connection failed'
                  }
                />
                <Field label="Your investigations" value={backend.stats?.totals.investigations} />
                <Field label="Your stored runs" value={backend.stats?.totals.runs} />
              </div>
              <p className="mt-4 text-[11px] text-slate-500">
                Investigations, findings, verification results and map layouts are stored on the server. Rename or delete
                them from the <Link to="/investigations" className="text-blue-400 hover:text-blue-300">investigation history</Link>.
              </p>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}
