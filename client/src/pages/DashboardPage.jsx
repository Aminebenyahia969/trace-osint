import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Cpu, FileText, Globe, Network, Plus, Search, Server, Shield } from 'lucide-react';
import { api } from '../api/client';
import { useApi } from '../hooks/useApi';
import InvestigationSearch from '../components/investigation/InvestigationSearch';
import RecentInvestigations from '../components/investigation/RecentInvestigations';
import PageHeader from '../components/layout/PageHeader';
import { ErrorState } from '../components/ui/States';
import { isActiveStatus, RUN_STATUS } from '../lib/status';
import { formatNumber } from '../lib/format';

function focusNewInvestigation() {
  const input = document.getElementById('investigation-target');
  input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  input?.focus({ preventScroll: true });
}

function StatCard({ title, value, note, icon: Icon, to, loading }) {
  return (
    <Link
      to={to}
      className="group rounded-2xl border border-white/[0.07] bg-surface p-5 transition hover:border-blue-500/30 hover:bg-surface-raised"
    >
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-slate-400">{title}</p>
        <span className="rounded-lg bg-blue-500/10 p-2 text-blue-400">
          <Icon size={16} />
        </span>
      </div>
      {loading ? (
        <div className="mt-3 h-8 w-20 animate-pulse rounded bg-white/[0.06]" />
      ) : (
        <p className="mt-3 text-3xl font-semibold tabular-nums tracking-tight text-white">{formatNumber(value ?? 0)}</p>
      )}
      <p className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="truncate">{loading ? ' ' : note}</span>
        <ArrowRight size={13} className="shrink-0 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-blue-400" />
      </p>
    </Link>
  );
}

function RunBreakdown({ counts }) {
  const entries = ['completed', 'running', 'queued', 'failed', 'cancelled']
    .map((status) => [status, counts?.[status] || 0])
    .filter(([, count]) => count > 0);

  if (entries.length === 0) return <div className="mb-6 sm:mb-8" />;

  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 text-[11px] sm:mb-8">
      <span className="mr-1 text-slate-500">Runs by status</span>
      {entries.map(([status, count]) => (
        <span key={status} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${RUN_STATUS[status].badge}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${RUN_STATUS[status].dot}`} />
          {RUN_STATUS[status].label} · {formatNumber(count)}
        </span>
      ))}
    </div>
  );
}

function ActivityChart({ activity }) {
  const max = Math.max(1, ...activity.map((day) => day.runs));
  const total = activity.reduce((sum, day) => sum + day.runs, 0);
  const failed = activity.reduce((sum, day) => sum + day.failed, 0);

  return (
    <div className="h-full rounded-2xl border border-white/[0.07] bg-surface p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity size={16} className="text-blue-400" />
          <h3 className="font-semibold text-white">Investigation activity</h3>
        </div>
        <p className="text-xs text-slate-500">
          <span className="font-medium tabular-nums text-slate-300">{total}</span> runs in 14 days
          {failed > 0 && <span className="text-red-400/90"> · {failed} failed</span>}
        </p>
      </div>

      <div className="relative flex h-36 items-end gap-1.5" role="img" aria-label={`${total} runs in the last 14 days`}>
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-white/[0.05]" />
        <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-white/[0.04]" />
        {activity.map((day) => (
          <div key={day.date} className="group relative flex h-full flex-1 flex-col justify-end">
            <div
              className="relative rounded-t bg-blue-500/55 transition-colors group-hover:bg-blue-400"
              style={{ height: `${(day.runs / max) * 100}%`, minHeight: day.runs ? 4 : 2, opacity: day.runs ? 1 : 0.35 }}
              title={`${day.date}: ${day.runs} run${day.runs === 1 ? '' : 's'}${day.failed ? `, ${day.failed} failed` : ''}`}
            >
              {day.failed > 0 && (
                <div className="absolute inset-x-0 bottom-0 rounded-t bg-red-500/70" style={{ height: `${(day.failed / day.runs) * 100}%` }} />
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-2 flex justify-between text-[10px] text-slate-600">
        <span>{activity[0]?.date}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

function TopTechnologies({ items }) {
  const max = Math.max(1, ...items.map((tech) => tech.investigations));

  return (
    <div className="h-full rounded-2xl border border-white/[0.07] bg-surface p-5 sm:p-6">
      <div className="mb-5 flex items-center gap-2">
        <Cpu size={16} className="text-pink-400" />
        <h3 className="font-semibold text-white">Most seen technologies</h3>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-slate-500">No technologies detected yet. They appear here once a domain investigation completes.</p>
      ) : (
        <ul className="space-y-3.5">
          {items.map((tech) => (
            <li key={tech.name}>
              <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-slate-200">{tech.name}</span>
                <span className="shrink-0 text-[11px] tabular-nums text-slate-500">
                  {tech.investigations} investigation{tech.investigations === 1 ? '' : 's'}
                </span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-white/[0.05]">
                <div className="h-full rounded-full bg-pink-400/60" style={{ width: `${(tech.investigations / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const STEPS = [
  { icon: Search, title: 'Start an investigation', text: 'Enter a domain, IP address or URL above. DNS, WHOIS, SSL, subdomain and technology modules run on the server.' },
  { icon: Network, title: 'Explore the map', text: 'Every finished run builds an Intelligence Map of domains, addresses, certificates and services.' },
  { icon: FileText, title: 'Export a report', text: 'Download a PDF report of any finished run from the investigation page.' },
];

function GettingStarted() {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-surface p-5 sm:p-6">
      <h3 className="font-semibold text-white">Getting started</h3>
      <p className="mt-1 text-xs text-slate-500">Your workspace is empty. Investigations you start are private to your account.</p>

      <ol className="mt-5 grid gap-4 md:grid-cols-3">
        {STEPS.map((step, index) => {
          const Icon = step.icon;
          return (
            <li key={step.title} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
              <div className="mb-3 flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-500/15 text-xs font-semibold text-blue-300">{index + 1}</span>
                <Icon size={16} className="text-slate-400" />
              </div>
              <p className="text-sm font-medium text-white">{step.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">{step.text}</p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function SectionSkeleton() {
  return (
    <div className="mb-6 grid gap-6 lg:grid-cols-3" aria-hidden="true">
      <div className="h-56 animate-pulse rounded-2xl border border-white/[0.05] bg-surface lg:col-span-2" />
      <div className="h-56 animate-pulse rounded-2xl border border-white/[0.05] bg-surface" />
    </div>
  );
}

export default function DashboardPage() {
  const { data, error, loading, reload } = useApi((signal) => api.stats({ signal }), [], {
    pollMs: (result) => (result?.recentInvestigations?.some((item) => isActiveStatus(item.latestRun?.status)) ? 3000 : null),
  });

  const totals = data?.totals;
  const empty = data && totals.investigations === 0;
  const statistics = [
    { title: 'Investigations', value: totals?.investigations, note: `${formatNumber(totals?.runs ?? 0)} runs in total`, icon: Search, to: '/investigations' },
    { title: 'Domains discovered', value: totals?.domains, note: 'Domains and subdomains', icon: Globe, to: '/map' },
    { title: 'IP addresses', value: totals?.ipAddresses, note: 'Unique, from latest runs', icon: Server, to: '/map' },
    { title: 'Security checks', value: totals?.securityChecks, note: 'Modules and host checks', icon: Shield, to: '/reports' },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Workspace"
        title="Intelligence Overview"
        description="Your investigations, discovered infrastructure and recent activity."
        actions={
          <button
            onClick={focusNewInvestigation}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500 active:bg-blue-700"
          >
            <Plus size={17} />
            New investigation
          </button>
        }
      />

      {error && !data && (
        <div className="mb-6"><ErrorState error={error} onRetry={reload} /></div>
      )}

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {statistics.map((stat) => (
          <StatCard key={stat.title} {...stat} loading={loading && !data} />
        ))}
      </div>

      {data ? <RunBreakdown counts={data.runsByStatus} /> : <div className="mb-6 sm:mb-8" />}

      <InvestigationSearch />

      {loading && !data && <SectionSkeleton />}

      {empty && <GettingStarted />}

      {data && !empty && (
        <>
          <div className="mb-6 grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2"><ActivityChart activity={data.activity} /></div>
            <TopTechnologies items={data.topTechnologies} />
          </div>

          <RecentInvestigations investigations={data.recentInvestigations} showViewAll />
        </>
      )}
    </>
  );
}
