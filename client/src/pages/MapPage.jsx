import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Network } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { useSettings } from '../context/SettingsContext';
import IntelligenceMap from '../components/map/IntelligenceMap';
import RunMap from '../components/workspace/RunMap';
import PageHeader from '../components/layout/PageHeader';
import { EmptyState, ErrorState, PageLoading } from '../components/ui/States';

function CombinedMap({ subdomainLimit, onInvestigate }) {
  const { data, error, loading, reload } = useApi(
    (signal) => api.graph({ subdomainLimit }, { signal }),
    [subdomainLimit]
  );

  if (loading && !data) return <PageLoading label="Loading map..." />;
  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  if (data.nodes.length === 0) return <EmptyState icon={Network} title="No mapped assets yet." />;

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2 text-[11px] text-slate-400">
        <span className="rounded-full bg-white/[0.04] px-3 py-1.5">{data.investigationIds.length} investigations</span>
        <span className="rounded-full bg-white/[0.04] px-3 py-1.5">{data.nodes.length} assets</span>
        <span className="rounded-full bg-white/[0.04] px-3 py-1.5">{data.edges.length} relationships</span>
        {data.hiddenSubdomains > 0 && (
          <span className="rounded-full bg-amber-500/10 px-3 py-1.5 text-amber-400">
            {data.hiddenSubdomains} subdomains not shown (limit {subdomainLimit} per investigation, see Settings)
          </span>
        )}
      </div>
      <IntelligenceMap graph={data} savedPositions={data.positions} onInvestigate={onInvestigate} />
      <p className="mt-3 text-[10px] text-slate-600">
        Combined view of the latest finished run of the 25 most recent investigations. Shared infrastructure appears as one node.
        Open a single investigation to save its layout.
      </p>
    </>
  );
}

export default function MapPage() {
  const { settings } = useSettings();
  const navigate = useNavigate();
  const [scope, setScope] = useState('all');

  const list = useApi((signal) => api.listInvestigations({ pageSize: 100 }, { signal }), []);
  const mappable = (list.data?.investigations || []).filter((item) =>
    ['completed', 'cancelled'].includes(item.latestRun?.status) || item.runCount > 1
  );

  async function investigate(target) {
    const result = await api.createInvestigation({ target });
    navigate(`/investigations/${result.investigation.id}`);
  }

  return (
    <>
      <PageHeader eyebrow="Workspace" title="Intelligence Map" description="Relationships between investigated domains, infrastructure and services." />

      {list.loading && !list.data ? (
        <PageLoading label="Loading investigations..." />
      ) : list.error && !list.data ? (
        <ErrorState error={list.error} onRetry={list.reload} />
      ) : mappable.length === 0 ? (
        <EmptyState
          icon={Network}
          title="No investigation data to map yet."
          action={
            <Link to="/investigations" className="inline-block rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500">
              Start an investigation
            </Link>
          }
        >
          Run a domain or IP investigation and its assets will appear here.
        </EmptyState>
      ) : (
        <div className="rounded-2xl border border-white/[0.07] bg-surface p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <label htmlFor="map-scope" className="text-xs text-slate-500">Show</label>
            <select
              id="map-scope"
              value={scope}
              onChange={(event) => setScope(event.target.value)}
              className="max-w-full rounded-lg border border-white/[0.08] bg-canvas px-3 py-2 text-xs text-slate-200 outline-none"
            >
              <option value="all">All recent investigations (combined)</option>
              {mappable.map((item) => (
                <option key={item.id} value={item.id}>{item.name} — {item.target}</option>
              ))}
            </select>
            {scope !== 'all' && (
              <Link to={`/investigations/${scope}?section=map`} className="text-xs text-blue-400 hover:text-blue-300">
                Open investigation
              </Link>
            )}
          </div>

          {scope === 'all' ? (
            <CombinedMap subdomainLimit={settings.mapSubdomainLimit} onInvestigate={investigate} />
          ) : (
            <RunMap key={scope} investigationId={scope} />
          )}
        </div>
      )}
    </>
  );
}
