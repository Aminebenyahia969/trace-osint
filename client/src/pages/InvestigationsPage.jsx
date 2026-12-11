import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FolderSearch, Globe, Pencil, Search, Server, Trash2 } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import { isActiveStatus, timeAgo, formatDateTime } from '../lib/status';
import InvestigationSearch from '../components/investigation/InvestigationSearch';
import PageHeader from '../components/layout/PageHeader';
import StatusBadge from '../components/ui/StatusBadge';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import RenameDialog from '../components/workspace/RenameDialog';
import { EmptyState, ErrorState, PageLoading } from '../components/ui/States';

const PAGE_SIZE = 15;

export default function InvestigationsPage() {
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [renaming, setRenaming] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const { data, error, loading, reload } = useApi(
    (signal) => api.listInvestigations({ q: submittedQuery, type, page, pageSize: PAGE_SIZE }, { signal }),
    [submittedQuery, type, page],
    // Refresh while any listed run is still in progress.
    { pollMs: (result) => (result?.investigations?.some((item) => isActiveStatus(item.latestRun?.status)) ? 3000 : null) }
  );

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const filtered = Boolean(submittedQuery || type);

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Investigations"
        description="Start new investigations and browse your saved investigation history."
      />

      <InvestigationSearch />

      <div className="rounded-2xl border border-white/[0.07] bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] p-5 sm:p-6">
          <div>
            <h3 className="font-semibold text-white">Investigation history</h3>
            <p className="mt-1 text-xs text-slate-500">{data ? `${data.total} saved investigation${data.total === 1 ? '' : 's'}` : ' '}</p>
          </div>

          <form
            className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setSubmittedQuery(query.trim());
            }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/[0.08] bg-canvas px-3 transition focus-within:border-blue-500/50 sm:flex-none">
              <Search size={14} className="text-slate-500" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name or target"
                className="w-full min-w-0 bg-transparent py-2 text-xs sm:w-44 text-white outline-none placeholder:text-slate-600"
                aria-label="Search investigations"
              />
            </div>
            <select
              value={type}
              onChange={(event) => {
                setPage(1);
                setType(event.target.value);
              }}
              className="rounded-lg border border-white/[0.08] bg-canvas px-3 py-2 text-xs text-slate-300 outline-none"
              aria-label="Filter by type"
            >
              <option value="">All types</option>
              <option value="domain">Domains</option>
              <option value="ip">IP addresses</option>
            </select>
            <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500">
              Search
            </button>
          </form>
        </div>

        {loading && !data ? (
          <div className="p-6"><PageLoading label="Loading investigations..." /></div>
        ) : error && !data ? (
          <div className="p-6"><ErrorState error={error} onRetry={reload} /></div>
        ) : data.investigations.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={FolderSearch} title={filtered ? 'No investigations match your search.' : 'No saved investigations yet.'}>
              {filtered ? 'Try a different name, target or type.' : 'Start an investigation above; results are stored automatically.'}
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                <tr className="border-b border-white/[0.05]">
                  <th className="px-6 py-3 font-medium">Investigation</th>
                  <th className="px-3 py-3 font-medium">Latest run</th>
                  <th className="px-3 py-3 font-medium">Runs</th>
                  <th className="px-3 py-3 font-medium">Updated</th>
                  <th className="px-6 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {data.investigations.map((item) => (
                  <tr key={item.id} className="transition hover:bg-white/[0.02]">
                    <td className="px-6 py-4">
                      <Link to={`/investigations/${item.id}`} className="flex items-center gap-3">
                        <span className="rounded-lg bg-blue-500/10 p-2 text-blue-400">
                          {item.type === 'domain' ? <Globe size={15} /> : <Server size={15} />}
                        </span>
                        <span className="min-w-0">
                          <span className="block max-w-[260px] truncate font-medium text-white hover:text-blue-300">{item.name}</span>
                          <span className="block max-w-[260px] truncate font-mono text-[11px] text-slate-500">{item.target}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-4">{item.latestRun ? <StatusBadge status={item.latestRun.status} /> : '—'}</td>
                    <td className="px-3 py-4 tabular-nums text-slate-300">{item.runCount}</td>
                    <td className="px-3 py-4 text-xs text-slate-400" title={formatDateTime(item.updatedAt)}>{timeAgo(item.updatedAt)}</td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => setRenaming(item)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.05] hover:text-white"
                          aria-label={`Rename ${item.name}`}
                          title="Rename"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          onClick={() => setDeleting(item)}
                          disabled={isActiveStatus(item.latestRun?.status)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-500/10 hover:text-red-400 disabled:opacity-30"
                          aria-label={`Delete ${item.name}`}
                          title={isActiveStatus(item.latestRun?.status) ? 'Cancel the running investigation first' : 'Delete'}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && data.total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-white/[0.07] px-6 py-4 text-xs text-slate-400">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((value) => value - 1)}
                disabled={page <= 1}
                className="flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/[0.04] disabled:opacity-30"
              >
                <ChevronLeft size={13} /> Previous
              </button>
              <button
                onClick={() => setPage((value) => value + 1)}
                disabled={page >= totalPages}
                className="flex items-center gap-1 rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/[0.04] disabled:opacity-30"
              >
                Next <ChevronRight size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      {renaming && (
        <RenameDialog
          initialName={renaming.name}
          onClose={() => setRenaming(null)}
          onSave={async (name) => {
            await api.renameInvestigation(renaming.id, name);
            setRenaming(null);
            reload();
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete investigation?"
          confirmLabel="Delete permanently"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.deleteInvestigation(deleting.id);
            setDeleting(null);
            if (data.investigations.length === 1 && page > 1) setPage(page - 1);
            else reload();
          }}
        >
          <p>
            <span className="font-semibold text-white">{deleting.name}</span> and all {deleting.runCount} of its runs,
            findings, verification results and map layout will be permanently deleted. This cannot be undone.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
