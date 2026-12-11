import { useState } from 'react';
import { ChevronLeft, ChevronRight, Search, ShieldCheck, ShieldOff, UserCheck, UserX, Users } from 'lucide-react';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../context/AuthContext';
import { formatDateTime, timeAgo } from '../../lib/status';
import PageHeader from '../../components/layout/PageHeader';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, PageLoading } from '../../components/ui/States';
import { AccountStatusBadge, Avatar, RoleBadge } from '../../components/admin/AdminBadges';

// Confirmation copy for each change an administrator can make.
const ACTIONS = {
  promote: {
    changes: { role: 'admin' },
    title: 'Make this user an administrator?',
    label: 'Grant administrator role',
    done: 'is now an administrator',
    tone: 'warning',
    text: 'They will be able to manage every account and view all investigations (read-only).',
  },
  demote: {
    changes: { role: 'user' },
    title: 'Remove administrator role?',
    label: 'Remove administrator role',
    done: 'is no longer an administrator',
    tone: 'warning',
    text: 'They keep their account and their own investigations, but lose access to administration.',
  },
  disable: {
    changes: { status: 'disabled' },
    title: 'Deactivate this account?',
    label: 'Deactivate account',
    done: 'has been deactivated and signed out',
    tone: 'danger',
    text: 'They are signed out everywhere immediately and cannot sign in again until reactivated. Their investigations are kept.',
  },
  enable: {
    changes: { status: 'active' },
    title: 'Reactivate this account?',
    label: 'Reactivate account',
    done: 'has been reactivated',
    tone: 'primary',
    text: 'They will be able to sign in again with their existing password.',
  },
};

function ActionButton({ onClick, icon: Icon, children, tone }) {
  const tones = {
    amber: 'hover:border-amber-500/30 hover:bg-amber-500/10 hover:text-amber-300',
    red: 'hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-400',
    green: 'hover:border-emerald-500/30 hover:bg-emerald-500/10 hover:text-emerald-400',
  };

  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-300 transition ${tones[tone]}`}
    >
      <Icon size={13} /> {children}
    </button>
  );
}

export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState('');

  const { data, error, loading, reload } = useApi(
    (signal) => api.adminUsers({ q: submitted, role, status, page }, { signal }),
    [submitted, role, status, page]
  );

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const filtered = Boolean(submitted || role || status);

  async function applyChange() {
    const action = ACTIONS[pending.action];
    await api.adminUpdateUser(pending.user.id, action.changes);
    setNotice(`${pending.user.name} ${action.done}.`);
    setPending(null);
    reload();
  }

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="User Management"
        description="Manage accounts, administrator roles and access to TRACE."
      />

      {notice && (
        <p className="mb-4 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-xs text-emerald-300" role="status">
          {notice}
        </p>
      )}

      <div className="rounded-2xl border border-white/[0.07] bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] p-5 sm:p-6">
          <div>
            <h3 className="font-semibold text-white">Accounts</h3>
            <p className="mt-1 text-xs text-slate-500">{data ? `${data.total} account${data.total === 1 ? '' : 's'}${filtered ? ' match' : ''}` : ' '}</p>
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
                placeholder="Search name or email"
                className="w-44 bg-transparent py-2 text-xs text-white outline-none placeholder:text-slate-600"
                aria-label="Search users"
              />
            </div>
            <select
              value={role}
              onChange={(event) => { setPage(1); setRole(event.target.value); }}
              className="rounded-lg border border-white/[0.08] bg-canvas px-3 py-2 text-xs text-slate-300 outline-none"
              aria-label="Filter by role"
            >
              <option value="">All roles</option>
              <option value="admin">Administrators</option>
              <option value="user">Users</option>
            </select>
            <select
              value={status}
              onChange={(event) => { setPage(1); setStatus(event.target.value); }}
              className="rounded-lg border border-white/[0.08] bg-canvas px-3 py-2 text-xs text-slate-300 outline-none"
              aria-label="Filter by status"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="disabled">Deactivated</option>
            </select>
            <button type="submit" className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500">
              Search
            </button>
          </form>
        </div>

        {loading && !data ? (
          <div className="p-6"><PageLoading label="Loading accounts..." /></div>
        ) : error && !data ? (
          <div className="p-6"><ErrorState error={error} onRetry={reload} /></div>
        ) : data.users.length === 0 ? (
          <div className="p-6">
            <EmptyState icon={Users} title={filtered ? 'No accounts match your filters.' : 'No accounts yet.'} />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                  <tr className="border-b border-white/[0.05]">
                    <th className="px-6 py-3 font-medium">Account</th>
                    <th className="px-3 py-3 font-medium">Role</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-3 py-3 font-medium">Investigations</th>
                    <th className="px-3 py-3 font-medium">Last sign-in</th>
                    <th className="px-3 py-3 font-medium">Joined</th>
                    <th className="px-6 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {data.users.map((user) => {
                    const self = user.id === me?.id;

                    return (
                      <tr key={user.id} className="transition hover:bg-white/[0.02]">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <Avatar name={user.name} email={user.email} />
                            <div className="min-w-0">
                              <p className="max-w-[220px] truncate font-medium text-white">
                                {user.name}
                                {self && <span className="ml-2 rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-400">You</span>}
                              </p>
                              <p className="max-w-[220px] truncate text-[11px] text-slate-500">{user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-4"><RoleBadge role={user.role} /></td>
                        <td className="px-3 py-4"><AccountStatusBadge status={user.status} /></td>
                        <td className="px-3 py-4 text-slate-300">{user.investigationCount}</td>
                        <td className="px-3 py-4 text-xs text-slate-400" title={user.lastLoginAt ? formatDateTime(user.lastLoginAt) : ''}>
                          {user.lastLoginAt ? timeAgo(user.lastLoginAt) : 'Never'}
                        </td>
                        <td className="px-3 py-4 text-xs text-slate-400" title={formatDateTime(user.createdAt)}>{timeAgo(user.createdAt)}</td>
                        <td className="px-6 py-4">
                          {self ? (
                            <p className="text-right text-[11px] text-slate-500">Your own account cannot be changed here</p>
                          ) : (
                            <div className="flex justify-end gap-2">
                              {user.role === 'admin' ? (
                                <ActionButton tone="amber" icon={ShieldOff} onClick={() => setPending({ user, action: 'demote' })}>Remove admin</ActionButton>
                              ) : (
                                <ActionButton tone="amber" icon={ShieldCheck} onClick={() => setPending({ user, action: 'promote' })}>Make admin</ActionButton>
                              )}
                              {user.status === 'active' ? (
                                <ActionButton tone="red" icon={UserX} onClick={() => setPending({ user, action: 'disable' })}>Deactivate</ActionButton>
                              ) : (
                                <ActionButton tone="green" icon={UserCheck} onClick={() => setPending({ user, action: 'enable' })}>Reactivate</ActionButton>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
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

      {pending && (
        <ConfirmDialog
          title={ACTIONS[pending.action].title}
          confirmLabel={ACTIONS[pending.action].label}
          tone={ACTIONS[pending.action].tone}
          onConfirm={applyChange}
          onClose={() => setPending(null)}
        >
          <p className="font-medium text-white">{pending.user.name}</p>
          <p className="text-xs text-slate-500">{pending.user.email}</p>
          <p className="mt-3">{ACTIONS[pending.action].text}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
