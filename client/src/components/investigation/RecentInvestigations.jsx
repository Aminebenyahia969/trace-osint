import { Link } from 'react-router-dom';
import { ChevronRight, Clock, Download, Globe, Network, Server } from 'lucide-react';
import { api } from '../../api/client';
import StatusBadge from '../ui/StatusBadge';
import { formatDateTime, isActiveStatus, timeAgo } from '../../lib/status';

// Compact list of saved investigations (dashboard).
export default function RecentInvestigations({ investigations, showViewAll = false }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-surface">
      <div className="flex items-center justify-between border-b border-white/[0.07] p-5 sm:p-6">
        <div>
          <h3 className="font-semibold text-white">Recent investigations</h3>
          <p className="mt-0.5 text-xs text-slate-500">Your most recently updated investigations</p>
        </div>

        {showViewAll && investigations.length > 0 && (
          <Link to="/investigations" className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300">
            View all <ChevronRight size={14} />
          </Link>
        )}
      </div>

      {investigations.length === 0 ? (
        <div className="p-10 text-center">
          <Clock size={26} className="mx-auto mb-3 text-slate-600" />
          <p className="text-sm text-slate-400">No investigations yet.</p>
          <p className="mt-1 text-xs text-slate-600">Start one above. Results are stored and can be reopened at any time.</p>
        </div>
      ) : (
        <ul className="divide-y divide-white/[0.05]">
          {investigations.map((item) => {
            const finished = item.latestRun && !isActiveStatus(item.latestRun.status);

            return (
              <li key={item.id} className="group flex items-center gap-2 pr-3 transition hover:bg-white/[0.02] sm:pr-4">
                <Link to={`/investigations/${item.id}`} className="flex min-w-0 flex-1 items-center gap-4 py-3.5 pl-5 sm:pl-6">
                  <div className="shrink-0 rounded-lg bg-blue-500/10 p-2 text-blue-400">
                    {item.type === 'domain' ? <Globe size={16} /> : <Server size={16} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-white group-hover:text-blue-200">{item.name}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      <span className="font-mono">{item.target}</span>
                      {' · '}{item.type === 'domain' ? 'Domain' : 'IP address'}
                      {' · '}{item.runCount} run{item.runCount === 1 ? '' : 's'}
                      {' · '}<span title={formatDateTime(item.updatedAt)}>{timeAgo(item.updatedAt)}</span>
                    </p>
                  </div>
                  {item.latestRun && <StatusBadge status={item.latestRun.status} className="hidden sm:inline-flex" />}
                </Link>

                {finished && (
                  <div className="flex shrink-0 items-center gap-1 sm:opacity-60 sm:transition sm:group-hover:opacity-100">
                    <Link
                      to={`/investigations/${item.id}?section=map`}
                      className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.05] hover:text-white"
                      title="Open map"
                      aria-label={`Open map for ${item.name}`}
                    >
                      <Network size={15} />
                    </Link>
                    <a
                      href={api.reportUrl(item.latestRun.id)}
                      className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.05] hover:text-white"
                      title="Download PDF report"
                      aria-label={`Download PDF report for ${item.name}`}
                    >
                      <Download size={15} />
                    </a>
                  </div>
                )}
                <ChevronRight size={16} className="hidden shrink-0 text-slate-600 sm:block" />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
