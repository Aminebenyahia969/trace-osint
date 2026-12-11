import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, FileText, Globe, Server } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { formatDateTime, isActiveStatus } from '../lib/status';
import PageHeader from '../components/layout/PageHeader';
import StatusBadge from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, PageLoading } from '../components/ui/States';

const PAGE_SIZE = 50;

export default function ReportsPage() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi(
    (signal) => api.listInvestigations({ page, pageSize: PAGE_SIZE }, { signal }),
    [page]
  );

  const reportable = (data?.investigations || []).filter((item) => item.latestRun && !isActiveStatus(item.latestRun.status));

  return (
    <>
      <PageHeader eyebrow="Workspace" title="Reports" description="Download PDF intelligence reports for finished investigation runs." />

      {loading && !data ? (
        <PageLoading label="Loading reports..." />
      ) : error && !data ? (
        <ErrorState error={error} onRetry={reload} />
      ) : reportable.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No reports available yet."
          action={<Link to="/investigations" className="text-sm text-blue-400 hover:text-blue-300">Start an investigation</Link>}
        >
          A report becomes available when an investigation run finishes.
        </EmptyState>
      ) : (
        <div className="rounded-2xl border border-white/[0.07] bg-surface">
          <div className="border-b border-white/[0.07] p-5 sm:p-6">
            <h3 className="font-semibold text-white">Latest run reports</h3>
            <p className="mt-1 text-xs text-slate-500">
              Each report covers the latest finished run. Reports for earlier runs are available from the investigation's run selector.
            </p>
          </div>
          <ul className="divide-y divide-white/[0.05]">
            {reportable.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-4 px-5 py-4 transition hover:bg-white/[0.02] sm:px-6">
                <div className="rounded-lg bg-blue-500/10 p-2 text-blue-400">
                  {item.type === 'domain' ? <Globe size={16} /> : <Server size={16} />}
                </div>
                <Link to={`/investigations/${item.id}`} className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white hover:text-blue-300">{item.name}</p>
                  <p className="truncate text-[11px] text-slate-500">
                    <span className="font-mono">{item.target}</span> · finished {formatDateTime(item.latestRun.finishedAt)}
                  </p>
                </Link>
                <StatusBadge status={item.latestRun.status} />
                <a
                  href={api.reportUrl(item.latestRun.id)}
                  className="flex items-center gap-2 rounded-lg border border-blue-500/20 px-3 py-2 text-xs font-semibold text-blue-400 transition hover:bg-blue-500/10"
                  aria-label={`Download PDF report for ${item.name}`}
                >
                  <Download size={13} /> PDF
                </a>
              </li>
            ))}
          </ul>
          {data.total > PAGE_SIZE && (
            <div className="flex justify-end gap-2 border-t border-white/[0.07] px-6 py-4 text-xs">
              <button onClick={() => setPage(page - 1)} disabled={page <= 1} className="rounded-lg border border-white/10 px-3 py-1.5 text-slate-300 disabled:opacity-30">Previous</button>
              <button onClick={() => setPage(page + 1)} disabled={page * PAGE_SIZE >= data.total} className="rounded-lg border border-white/10 px-3 py-1.5 text-slate-300 disabled:opacity-30">Next</button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
