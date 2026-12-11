import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, Cpu, Download, FileSearch, Globe, LayoutGrid, Layers, Lock, Network, Pencil, Play, Server, ShieldCheck, Square, Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useSettings } from '../context/SettingsContext';
import { isActiveStatus, runStatus, formatDateTime } from '../lib/status';
import StatusBadge from '../components/ui/StatusBadge';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, PageLoading } from '../components/ui/States';
import RenameDialog from '../components/workspace/RenameDialog';
import { PanelFlushContext } from '../components/ui/panelContext';
import { formatNumber } from '../lib/format';
import RunOverview from '../components/workspace/RunOverview';
import RunMap from '../components/workspace/RunMap';
import DnsPanel from '../components/investigation/DnsPanel';
import WhoisPanel from '../components/investigation/WhoisPanel';
import SslPanel from '../components/investigation/SslPanel';
import TechnologyPanel from '../components/investigation/TechnologyPanel';
import SubdomainPanel from '../components/investigation/SubdomainPanel';
import IpPanel from '../components/investigation/IpPanel';

const POLL_MS = 1500;

const SECTIONS = {
  domain: [
    { key: 'overview', label: 'Overview', icon: LayoutGrid },
    { key: 'dns', label: 'DNS', icon: Server },
    { key: 'whois', label: 'WHOIS', icon: Globe },
    { key: 'ssl', label: 'SSL / TLS', icon: Lock },
    { key: 'technologies', label: 'Technologies', icon: Cpu },
    { key: 'subdomains', label: 'Subdomains', icon: Layers },
    { key: 'map', label: 'Map', icon: Network },
  ],
  ip: [
    { key: 'overview', label: 'Overview', icon: LayoutGrid },
    { key: 'ip', label: 'IP Intelligence', icon: Server },
    { key: 'map', label: 'Map', icon: Network },
  ],
};

// Result counts shown on the section tabs.
function sectionCount(key, run) {
  const m = run?.modules;
  if (!m) return null;
  const data = m[key]?.data;
  if (m[key]?.status !== 'success' || !data) return null;

  switch (key) {
    case 'dns': return Object.values(data.records || {}).reduce((sum, items) => sum + (items?.length || 0), 0);
    case 'technologies': return data.technologies?.length ?? null;
    case 'subdomains': return data.totalFound ?? data.subdomains?.length ?? null;
    default: return null;
  }
}

function RunSection({ section, run, investigationId, maxVerifyHosts, onNavigate, onVerified, readOnly }) {
  const m = run.modules;
  const finished = !isActiveStatus(run.status);

  switch (section) {
    case 'dns': return <DnsPanel module={m.dns} />;
    case 'whois': return <WhoisPanel module={m.whois} />;
    case 'ssl': return <SslPanel module={m.ssl} />;
    case 'technologies': return <TechnologyPanel module={m.technologies} />;
    case 'ip': return <IpPanel module={m.ip} />;
    case 'subdomains':
      return (
        <SubdomainPanel
          investigation={run}
          maxVerifyHosts={maxVerifyHosts}
          canVerify={finished && !readOnly}
          onVerify={async () => {
            await api.startVerification(run.id, maxVerifyHosts);
            onVerified();
          }}
          onCancelVerify={() => api.cancelVerification(run.id).then(onVerified)}
        />
      );
    case 'map':
      return finished
        ? <RunMap investigationId={investigationId} runId={run.id} refreshKey={run.verification?.finishedAt || ''} readOnly={readOnly} />
        : <EmptyState icon={Network} title="The map is built when the run finishes." />;
    default:
      return <RunOverview run={run} onNavigate={onNavigate} />;
  }
}

export default function InvestigationWorkspacePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState(null);
  const [actionError, setActionError] = useState('');

  const investigation = useApi(
    (signal) => api.getInvestigation(id, { signal }).then((result) => result.investigation),
    [id],
    { pollMs: (data) => (data?.runs?.some((run) => isActiveStatus(run.status)) ? POLL_MS * 2 : null) }
  );

  const runs = investigation.data?.runs || [];
  const runId = params.get('run') || runs[0]?.id;

  const run = useApi(
    (signal) => (runId ? api.getRun(runId, { signal }).then((result) => result.run) : Promise.resolve(null)),
    [runId],
    {
      pollMs: (data) =>
        data === null || isActiveStatus(data?.status) || data?.verification?.status === 'running' ? POLL_MS : null,
    }
  );

  function update(next) {
    const merged = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value) merged.set(key, value);
      else merged.delete(key);
    }
    setParams(merged, { replace: true });
  }

  async function act(action) {
    setActionError('');
    try {
      await action();
    } catch (err) {
      setActionError(err.message);
    }
  }

  if (investigation.loading && !investigation.data) return <PageLoading label="Loading investigation..." />;

  if (investigation.error && !investigation.data) {
    return investigation.error.status === 404 ? (
      <EmptyState
        icon={FileSearch}
        title="Investigation not found."
        action={<Link to="/investigations" className="text-sm text-blue-400 hover:text-blue-300">Back to investigations</Link>}
      >
        It may have been deleted.
      </EmptyState>
    ) : (
      <ErrorState error={investigation.error} onRetry={investigation.reload} />
    );
  }

  const item = investigation.data;
  const current = run.data;
  const sections = SECTIONS[item.type];
  const section = sections.some((entry) => entry.key === params.get('section')) ? params.get('section') : 'overview';
  const active = runs.some((entry) => isActiveStatus(entry.status));
  const view = current ? runStatus(current.status) : null;
  // Administrators can open other users' investigations read-only.
  const readOnly = item.access === 'admin';

  return (
    <>
      <Link to="/investigations" className="mb-5 inline-flex items-center gap-2 text-xs text-slate-400 hover:text-white">
        <ArrowLeft size={14} /> All investigations
      </Link>

      {readOnly && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3 text-xs text-amber-300">
          <ShieldCheck size={15} />
          <span className="font-semibold">Read-only administrator view.</span>
          <span className="text-amber-200/70">
            {item.owner ? `Owned by ${item.owner.name} (${item.owner.email}).` : 'This investigation has no owner yet.'}
          </span>
        </div>
      )}

      <div className="mb-4 rounded-2xl border border-white/[0.07] bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            {view && (
              <div className="mb-2 flex items-center gap-2">
                <div className={`h-2 w-2 rounded-full ${view.dot}`} />
                <span className={`text-xs font-medium uppercase tracking-wider ${view.text}`}>{view.label}</span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <h1 className="break-all text-2xl font-semibold tracking-tight text-white">{item.name}</h1>
              {!readOnly && <button
                onClick={() => setDialog('rename')}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-white/[0.05] hover:text-white"
                aria-label="Rename investigation"
                title="Rename"
              >
                <Pencil size={14} />
              </button>}
            </div>
            <p className="mt-1 break-all text-sm text-slate-400">
              {item.type === 'domain' ? 'Domain' : 'IP address'} · <span className="font-mono">{item.target}</span>
            </p>
            <p className="mt-1 text-[11px] text-slate-500">Created {formatDateTime(item.createdAt)}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {readOnly ? null : current && isActiveStatus(current.status) ? (
              <button
                onClick={() => act(async () => { await api.cancelRun(current.id); run.reload(); })}
                className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-400 hover:bg-red-500/20"
              >
                <Square size={13} /> Cancel run
              </button>
            ) : (
              <button
                onClick={() => act(async () => {
                  const result = await api.startRun(item.id);
                  update({ run: result.run.id });
                  investigation.reload();
                })}
                disabled={active}
                className="flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                <Play size={13} /> Run again
              </button>
            )}

            {current && !isActiveStatus(current.status) && (
              <a
                href={api.reportUrl(current.id)}
                className="flex items-center gap-2 rounded-lg border border-blue-500/20 px-3 py-2 text-xs font-semibold text-blue-400 hover:bg-blue-500/10"
              >
                <Download size={13} /> PDF report
              </a>
            )}

            {!readOnly && <button
              onClick={() => setDialog('delete')}
              disabled={active}
              className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-400 hover:border-red-500/30 hover:text-red-400 disabled:opacity-40"
              title={active ? 'Cancel the running investigation first' : 'Delete investigation'}
            >
              <Trash2 size={13} /> Delete
            </button>}
          </div>
        </div>

        {runs.length > 1 && (
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-white/[0.07] pt-5">
            <label htmlFor="run-select" className="text-xs text-slate-500">Run</label>
            <select
              id="run-select"
              value={runId}
              onChange={(event) => update({ run: event.target.value === runs[0].id ? null : event.target.value })}
              className="rounded-lg border border-white/[0.08] bg-canvas px-3 py-2 text-xs text-slate-200 outline-none"
            >
              {runs.map((entry, index) => (
                <option key={entry.id} value={entry.id}>
                  #{runs.length - index} · {formatDateTime(entry.createdAt)} · {runStatus(entry.status).label}
                  {index === 0 ? ' (latest)' : ''}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-slate-500">{runs.length} runs</span>
          </div>
        )}

        {actionError && <p className="mt-4 rounded-lg bg-red-500/10 p-3 text-xs text-red-400">{actionError}</p>}

        {current?.error && (
          <div className="mt-5 rounded-xl border border-red-500/20 bg-red-500/5 p-4">
            <p className="text-sm font-semibold text-red-400">{current.error}</p>
            <p className="mt-1 text-xs text-slate-400">{current.modules.dns?.error || current.modules.ip?.error}</p>
          </div>
        )}
      </div>

      <nav className="sticky top-16 z-20 -mx-4 mb-6 flex gap-1 overflow-x-auto border-y border-white/[0.06] bg-canvas/90 px-4 py-2 backdrop-blur-md sm:mx-0 sm:rounded-xl sm:border sm:bg-surface/95 sm:p-1" aria-label="Finding categories">
        {sections.map((entry) => {
          const Icon = entry.icon;
          const module = current?.modules[entry.key];

          return (
            <button
              key={entry.key}
              onClick={() => update({ section: entry.key === 'overview' ? null : entry.key })}
              aria-current={section === entry.key ? 'page' : undefined}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-xs transition ${
                section === entry.key ? 'bg-blue-500/15 font-medium text-blue-300' : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <Icon size={14} />
              {entry.label}
              {sectionCount(entry.key, current) !== null && (
                <span className={`rounded px-1.5 text-[10px] tabular-nums ${section === entry.key ? 'bg-blue-500/20 text-blue-200' : 'bg-white/[0.05] text-slate-500'}`}>
                  {formatNumber(sectionCount(entry.key, current))}
                </span>
              )}
              {module?.status === 'error' && <span className="h-1.5 w-1.5 rounded-full bg-red-400" />}
              {(module?.status === 'running' || module?.status === 'pending') && isActiveStatus(current.status) && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-400" />
              )}
            </button>
          );
        })}
      </nav>

      {!current ? (
        run.error ? <ErrorState error={run.error} onRetry={run.reload} /> : <PageLoading label="Loading run..." />
      ) : (
        <div className="rounded-2xl border border-white/[0.07] bg-surface p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <StatusBadge status={current.status} />
            <span className="text-[10px] text-slate-500">
              Started {formatDateTime(current.startedAt || current.createdAt)}
              {current.finishedAt && ` · finished ${formatDateTime(current.finishedAt)}`}
            </span>
          </div>
          <PanelFlushContext.Provider value>
          <RunSection
            section={section}
            run={current}
            investigationId={item.id}
            maxVerifyHosts={settings.maxVerifyHosts}
            onNavigate={(key) => update({ section: key === 'overview' ? null : key })}
            onVerified={run.reload}
            readOnly={readOnly}
          />
          </PanelFlushContext.Provider>
          <p className="mt-6 border-t border-white/[0.07] pt-4 text-[10px] text-slate-600">
            Data retrieved from publicly available information.
          </p>
        </div>
      )}

      {dialog === 'rename' && (
        <RenameDialog
          initialName={item.name}
          onClose={() => setDialog(null)}
          onSave={async (name) => {
            await api.renameInvestigation(item.id, name);
            setDialog(null);
            investigation.reload();
          }}
        />
      )}

      {dialog === 'delete' && (
        <ConfirmDialog
          title="Delete investigation?"
          confirmLabel="Delete permanently"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await api.deleteInvestigation(item.id);
            navigate('/investigations', { replace: true });
          }}
        >
          <p>
            <span className="font-semibold text-white">{item.name}</span> and all {item.runCount} of its runs, findings,
            verification results and map layout will be permanently deleted. This cannot be undone.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
