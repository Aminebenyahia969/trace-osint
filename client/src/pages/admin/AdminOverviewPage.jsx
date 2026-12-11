import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft, ChevronRight, FolderSearch, Globe, Search, Server, ShieldCheck, UserCheck, UserX, Users,
} from 'lucide-react';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { formatDateTime, timeAgo } from '../../lib/status';
import PageHeader from '../../components/layout/PageHeader';
import StatusBadge from '../../components/ui/StatusBadge';
import { EmptyState, ErrorState, PageLoading } from '../../components/ui/States';
import { AccountStatusBadge, Avatar, RoleBadge } from '../../components/admin/AdminBadges';

function StatCard({ icon: Icon, label, value, detail, tone = 'blue' }) {
  const tones = {
    blue: 'bg-blue-500/10 text-blue-400',
    green: 'bg-emerald-500/10 text-emerald-400',
    red: 'bg-red-500/10 text-red-400',
    amber: 'bg-amber-500/10 text-amber-400',
  };

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-surface p-5">
      <div className="flex items-start justify-between">
        <p className="text-xs text-slate-400">{label}</p>
        <span className={`rounded-lg p-2 ${tones[tone]}`}><Icon size={16} /></span>
      </div>
      <p className="mt-3 text-3xl font-bold text-white">{value}</p>
      {detail && <p className="mt-1 text-[11px] text-slate-500">{detail}</p>}
    </div>
  );
}

function AllInvestigations() {
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [owner, setOwner] = useState('');
  const [page, setPage] = useState(1);

  const { data, error, loading, reload } = useApi(
    (signal) => api.adminInvestigations({ q: submitted, owner, page }, { signal }),
    [submitted, owner, page]
  );

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="rounded-2xl border border-white/[0.07] bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] p-5 sm:p-6">
        <div>
          <h3 className="font-semibold text-white">All investigations</h3>
          <p className="mt-1 text-xs text-slate-500">Read-only oversight across every account.</p>
        </div>

        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setSubmitted(query.trim());
          }}
        >
          <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-canvas px-3">
            <Search size={14} className="text-slate-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name or target"
              className="w-44 bg-transparent py-2 text-xs text-white outline-none placeholder:text-slate-600"
              aria-label="Search all investigations"
            />
          </div>
          <select
            value={owner}
            onChange={(event) => { setPage(1); setOwner(event.target.value); }}
            className="rounded-lg border border-white/[0.08] bg-canvas px-3 py-2 text-xs text-slate-300 outline-none"
            aria-label="Filter by owner"
          >
            <option value="">All owners</option>
            <option value="none">No owner</option>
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
        <div className="p-6"><EmptyState icon={FolderSearch} title="No investigations found." /></div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                <tr className="border-b border-white/[0.05]">
                  <th className="px-6 py-3 font-medium">Investigation</th>
                  <th className="px-3 py-3 font-medium">Owner</th>
                  <th className="px-3 py-3 font-medium">Latest run</th>
                  <th className="px-3 py-3 font-medium">Runs</th>
                  <th className="px-6 py-3 font-medium">Updated</th>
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
                          <span className="block max-w-[240px] truncate font-medium text-white hover:text-blue-300">{item.name}</span>
                          <span className="block max-w-[240px] truncate text-[11px] text-slate-500">{item.target}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-4">
                      {item.owner ? (
                        <span className="block max-w-[200px]">
                          <span className="block truncate text-xs text-slate-200">{item.owner.name}</span>
                          <span className="block truncate text-[11px] text-slate-500">{item.owner.email}</span>
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-400">No owner</span>
                      )}
                    </td>
                    <td className="px-3 py-4">{item.latestRun ? <StatusBadge status={item.latestRun.status} /> : '—'}</td>
                    <td className="px-3 py-4 text-slate-300">{item.runCount}</td>
                    <td className="px-6 py-4 text-xs text-slate-400" title={formatDateTime(item.updatedAt)}>{timeAgo(item.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-white/[0.07] px-6 py-4 text-xs text-slate-400">
              <span>Page {page} of {totalPages}</span>
              <div className="flex gap-2">
                <button onClick={() => setPage(page - 1)} disabled={page <= 1} className="rounded-lg border border-white/10 p-2 disabled:opacity-30" aria-label="Previous page">
                  <ChevronLeft size={14} />
                </button>
                <button onClick={() => setPage(page + 1)} disabled={page >= totalPages} className="rounded-lg border border-white/10 p-2 disabled:opacity-30" aria-label="Next page">
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function AdminOverviewPage() {
  const { data, error, loading, reload } = useApi((signal) => api.adminStats({ signal }), []);

  if (loading && !data) return <PageLoading label="Loading administration overview..." />;
  if (error && !data) return <ErrorState error={error} onRetry={reload} />;

  const { stats, recentUsers } = data;

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Admin Overview"
        description="Accounts and investigation activity across TRACE."
        actions={(
          <Link
            to="/admin/users"
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
          >
            <Users size={16} /> Manage users
          </Link>
        )}
      />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Users} label="Registered users" value={stats.users.total} detail={`${stats.users.newLast30Days} new in the last 30 days`} />
        <StatCard icon={UserCheck} label="Active accounts" value={stats.users.active} detail={`${stats.users.admins} administrator${stats.users.admins === 1 ? '' : 's'}`} tone="green" />
        <StatCard icon={UserX} label="Deactivated accounts" value={stats.users.disabled} detail="Cannot sign in" tone="red" />
        <StatCard
          icon={FolderSearch}
          label="Total investigations"
          value={stats.investigations.total}
          detail={`${stats.runs.total} runs${stats.investigations.unassigned ? ` · ${stats.investigations.unassigned} without owner` : ''}`}
          tone="amber"
        />
      </div>

      {stats.investigations.unassigned > 0 && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4 text-xs text-amber-200/80">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-amber-400" />
          <p>
            <span className="font-semibold text-amber-300">{stats.investigations.unassigned} investigation{stats.investigations.unassigned === 1 ? '' : 's'} created before accounts existed {stats.investigations.unassigned === 1 ? 'has' : 'have'} no owner.</span>{' '}
            Only administrators can see {stats.investigations.unassigned === 1 ? 'it' : 'them'}. To take ownership, run <code className="rounded bg-black/30 px-1.5 py-0.5 text-amber-300">npm run admin:create</code> on the server and confirm the assignment.
          </p>
        </div>
      )}

      <div className="mb-6 rounded-2xl border border-white/[0.07] bg-surface">
        <div className="flex items-center justify-between border-b border-white/[0.07] p-5 sm:p-6">
          <div>
            <h3 className="font-semibold text-white">Newest accounts</h3>
            <p className="mt-1 text-xs text-slate-500">The five most recent registrations.</p>
          </div>
          <Link to="/admin/users" className="text-xs text-blue-400 hover:text-blue-300">View all</Link>
        </div>

        <ul className="divide-y divide-white/[0.05]">
          {recentUsers.map((user) => (
            <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={user.name} email={user.email} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">{user.name}</p>
                  <p className="truncate text-[11px] text-slate-500">{user.email}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <RoleBadge role={user.role} />
                <AccountStatusBadge status={user.status} />
                <span className="text-[11px] text-slate-500" title={formatDateTime(user.createdAt)}>Joined {timeAgo(user.createdAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <AllInvestigations />
    </>
  );
}
