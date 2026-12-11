import { useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle,
  Filter,
  Globe,
  HelpCircle,
  Layers,
  Network,
  RefreshCw,
  Search,
  Square,
  Zap,
} from 'lucide-react';
import { Notice, Panel, Stat } from '../ui/Panel';
import { formatNumber } from '../../lib/format';
import ModuleBody from './ModuleBody';
import VerificationConsentDialog from './VerificationConsentDialog';

const SOURCE_STATUS = {
  success: { label: 'Successful', className: 'bg-emerald-500/10 text-emerald-400' },
  not_configured: { label: 'Not configured', className: 'bg-slate-500/10 text-slate-400' },
  failed: { label: 'Failed', className: 'bg-red-500/10 text-red-400' },
};

const VERIFICATION_STATUS = {
  Active: { className: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20', icon: CheckCircle },
  Unreachable: { className: 'bg-red-500/10 text-red-400 border-red-500/20', icon: AlertCircle },
  Unknown: { className: 'bg-amber-500/10 text-amber-400 border-amber-500/20', icon: HelpCircle },
};

const STATUS_FILTERS = ['All', 'Active', 'Unreachable', 'Unknown', 'Unchecked'];
const PAGE = 100;

function VerificationSummary({ verification, onCancel }) {
  const running = verification.status === 'running';

  return (
    <div className="mb-5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="font-semibold text-white">Verification Results</h5>
          <p className="mt-1 text-xs text-slate-500">
            {running ? 'Testing DNS resolution and HTTP/HTTPS connectivity in batches.' : 'Connectivity observed at the time of testing.'}
          </p>
        </div>

        {running ? (
          <button
            onClick={onCancel}
            className="flex items-center gap-2 rounded-lg border border-red-500/20 px-3 py-1.5 text-[11px] font-semibold text-red-400 hover:bg-red-500/10"
          >
            <Square size={12} /> Stop
          </button>
        ) : (
          <span className={`rounded-full px-3 py-1.5 text-[10px] font-semibold ${
            verification.status === 'completed'
              ? 'bg-emerald-500/10 text-emerald-400'
              : 'bg-amber-500/10 text-amber-400'
          }`}>
            Verification {verification.status}
          </span>
        )}
      </div>

      {running && (
        <div className="mb-4">
          <div className="mb-2 flex justify-between text-xs text-blue-300">
            <span className="flex items-center gap-2">
              <RefreshCw size={14} className="animate-spin" />
              Verifying {verification.total} hostnames
            </span>
            <span className="font-semibold">{verification.progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full bg-blue-500 transition-all duration-300"
              style={{ width: `${verification.progress}%` }}
            />
          </div>
        </div>
      )}

      {verification.error && (
        <div className="mb-4">
          <Notice tone="amber" title="Verification error">{verification.error}</Notice>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Checked', verification.results?.length || 0, 'text-white'],
          ['Active', verification.active || 0, 'text-emerald-400'],
          ['Unreachable', verification.unreachable || 0, 'text-red-400'],
          ['Unknown', verification.unknown || 0, 'text-amber-400'],
        ].map(([label, value, tone]) => (
          <div key={label} className="rounded-lg border border-white/[0.06] bg-canvas px-3 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
            <p className={`mt-1 text-xl font-semibold tabular-nums ${tone}`}>{formatNumber(value)}</p>
          </div>
        ))}
      </div>

      {verification.truncatedFrom && (
        <p className="mt-3 text-[10px] text-amber-400/80">
          Limited to the first {verification.total} of {verification.truncatedFrom} hostnames (see Settings).
        </p>
      )}
    </div>
  );
}

function SubdomainRow({ item, index, verification }) {
  const status = verification ? VERIFICATION_STATUS[verification.status] || VERIFICATION_STATUS.Unknown : null;
  const StatusIcon = status?.icon;

  return (
    <li className="group px-3 py-2.5 transition hover:bg-white/[0.025]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="w-10 shrink-0 text-right text-[10px] tabular-nums text-slate-600">{index + 1}</span>
          <span className="break-all font-mono text-xs text-slate-200 group-hover:text-white">{item.hostname}</span>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-[52px] sm:pl-0">
          {item.sources?.map((source) => (
            <span key={source} className="rounded border border-white/[0.07] bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-slate-400">
              {source}
            </span>
          ))}

          {status && (
            <span className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${status.className}`}>
              <StatusIcon size={11} />
              {verification.status}
            </span>
          )}
        </div>
      </div>

      {verification && (
        <div className="mt-1.5 pl-[52px]">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-500">
            <span>IP <span className="font-mono text-slate-400">{verification.ipAddresses?.length ? verification.ipAddresses.join(', ') : '—'}</span></span>
            <span>HTTP <span className="text-slate-400">{verification.httpStatus || '—'}</span></span>
            <span>Protocol <span className="text-slate-400">{verification.protocol || '—'}</span></span>
            <span>Response <span className="text-slate-400">{verification.responseTime != null ? `${verification.responseTime} ms` : '—'}</span></span>
          </div>

          {verification.error && (
            <p className="mt-1 break-words text-[10px] text-amber-400/80">{verification.error}</p>
          )}
        </div>
      )}
    </li>
  );
}

export default function SubdomainPanel({ investigation, maxVerifyHosts, onVerify, onCancelVerify, canVerify = true }) {
  const module = investigation.modules.subdomains;
  const verification = investigation.verification;

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [consentOpen, setConsentOpen] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [sort, setSort] = useState('discovery');
  const [visible, setVisible] = useState(PAGE);

  const subdomains = useMemo(() => module?.data?.subdomains || [], [module?.data]);

  const verificationByHostname = useMemo(
    () => new Map((verification?.results || []).map((item) => [item.hostname, item])),
    [verification?.results]
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const matches = subdomains.filter((item) => {
      if (needle && !item.hostname.includes(needle)) return false;
      if (statusFilter === 'All') return true;

      const result = verificationByHostname.get(item.hostname);
      return statusFilter === 'Unchecked' ? !result : result?.status === statusFilter;
    });

    return sort === 'alpha' ? [...matches].sort((a, b) => a.hostname.localeCompare(b.hostname)) : matches;
  }, [subdomains, query, statusFilter, sort, verificationByHostname]);

  // Large result sets render in pages to keep the page responsive.
  const shown = filtered.slice(0, visible);

  const verifying = verification?.status === 'running';

  const verifyButton = canVerify && module?.status === 'success' && subdomains.length > 0 && (
    <button
      onClick={() => setConsentOpen(true)}
      disabled={verifying}
      className="flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {verifying ? <RefreshCw size={15} className="animate-spin" /> : <Zap size={15} />}
      {verifying ? 'Verifying...' : verification ? 'Verify Again' : 'Verify Subdomains'}
    </button>
  );

  return (
    <Panel
      title="Subdomain Enumeration"
      subtitle="Multi-source public domain intelligence"
      icon={Network}
      accent="cyan"
      actions={
        <>
          {module?.status === 'success' && (
            <span className="rounded-full bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold tabular-nums text-cyan-300">
              {formatNumber(subdomains.length)} discovered
            </span>
          )}
          {verifyButton}
        </>
      }
    >
      <ModuleBody module={module} label="subdomain information">
        {(data) => (
          <>
            <div className="mb-5 grid gap-3 sm:grid-cols-3">
              <Stat label="Total Discovered" value={data.totalFound ?? subdomains.length} icon={Layers} />
              <Stat label="Successful Sources" value={data.successfulSources ?? 0} icon={Activity} tone="text-emerald-400" />
              <Stat label="Failed Sources" value={data.failedSources ?? 0} icon={Globe} tone="text-amber-400" />
            </div>

            {verifyError && (
              <div className="mb-5">
                <Notice tone="amber" title="Verification could not start">{verifyError}</Notice>
              </div>
            )}

            {verification && <VerificationSummary verification={verification} onCancel={onCancelVerify} />}

            <div className="mb-5">
              <h5 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Intelligence sources</h5>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Object.entries(data.sources || {}).map(([name, info]) => {
                  const status = SOURCE_STATUS[info.status] || SOURCE_STATUS.failed;

                  return (
                    <div key={name} className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-200">{name}</span>
                        <span className={`rounded-full px-2 py-1 text-[9px] font-semibold ${status.className}`}>{status.label}</span>
                      </div>
                      <p className="text-xs tabular-nums text-slate-500">{formatNumber(info.totalFound ?? 0)} hostnames found</p>
                      {info.error && <p className="mt-2 break-words text-[10px] text-amber-400/80">{info.error}</p>}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="mb-4 flex flex-col gap-3 sm:flex-row">
              <div className="flex flex-1 items-center gap-3 rounded-lg border border-white/[0.08] bg-canvas px-3 transition focus-within:border-blue-500/50">
                <Filter size={15} className="shrink-0 text-slate-500" />
                <input
                  value={query}
                  onChange={(event) => { setQuery(event.target.value); setVisible(PAGE); }}
                  placeholder="Filter hostnames..."
                  className="w-full bg-transparent py-2.5 font-mono text-sm text-white outline-none placeholder:font-sans placeholder:text-slate-600"
                  aria-label="Filter hostnames"
                />
              </div>

              <select
                value={sort}
                onChange={(event) => setSort(event.target.value)}
                className="rounded-lg border border-white/[0.08] bg-canvas px-3 py-2.5 text-xs text-slate-300 outline-none"
                aria-label="Sort hostnames"
              >
                <option value="discovery">Discovery order</option>
                <option value="alpha">A–Z</option>
              </select>

              {verification && (
                <select
                  value={statusFilter}
                  onChange={(event) => { setStatusFilter(event.target.value); setVisible(PAGE); }}
                  className="rounded-lg border border-white/[0.08] bg-canvas px-3 py-2.5 text-xs text-slate-300 outline-none"
                  aria-label="Filter by verification status"
                >
                  {STATUS_FILTERS.map((option) => <option key={option}>{option}</option>)}
                </select>
              )}
            </div>

            <div className="mb-2 flex items-center justify-between">
              <h5 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Discovered hostnames</h5>
              <span className="text-xs tabular-nums text-slate-500">
                {filtered.length === subdomains.length
                  ? `${formatNumber(subdomains.length)} hostnames`
                  : `${formatNumber(filtered.length)} of ${formatNumber(subdomains.length)} match`}
              </span>
            </div>

            {filtered.length > 0 ? (
              <div className="overflow-hidden rounded-xl border border-white/[0.06]">
                <ul className="max-h-[32rem] divide-y divide-white/[0.04] overflow-y-auto">
                  {shown.map((item, index) => (
                    <SubdomainRow
                      key={item.hostname}
                      item={item}
                      index={index}
                      verification={verificationByHostname.get(item.hostname)}
                    />
                  ))}
                </ul>
                {filtered.length > shown.length && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-white/[0.02] px-4 py-2.5 text-xs text-slate-500">
                    <span className="tabular-nums">Showing {formatNumber(shown.length)} of {formatNumber(filtered.length)}</span>
                    <div className="flex gap-2">
                      <button onClick={() => setVisible((value) => value + PAGE * 4)} className="rounded-lg border border-white/10 px-3 py-1.5 text-slate-300 hover:bg-white/[0.05]">
                        Show {formatNumber(Math.min(PAGE * 4, filtered.length - shown.length))} more
                      </button>
                      <button onClick={() => setVisible(filtered.length)} className="rounded-lg px-3 py-1.5 text-blue-400 hover:bg-blue-500/10">
                        Show all
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] p-6 text-center">
                <Search size={22} className="mx-auto mb-3 text-slate-600" />
                <p className="text-sm text-slate-400">No matching subdomains found.</p>
              </div>
            )}

            <div className="mt-4 rounded-lg border border-amber-500/10 bg-amber-500/[0.04] p-3">
              <p className="text-[11px] leading-relaxed text-amber-400/80">
                These hostnames were collected from public intelligence sources. Verification checks DNS resolution and
                HTTP/HTTPS connectivity at the time of testing. An Active result does not establish ownership, security, or
                absence of vulnerabilities. An Unreachable result does not necessarily mean that a hostname does not exist.
              </p>
            </div>
          </>
        )}
      </ModuleBody>

      {consentOpen && (
        <VerificationConsentDialog
          domain={investigation.target}
          count={Math.min(subdomains.length, maxVerifyHosts)}
          total={subdomains.length}
          onClose={() => setConsentOpen(false)}
          onConfirm={() => {
            setConsentOpen(false);
            setVerifyError('');
            Promise.resolve(onVerify(investigation, subdomains.map((item) => item.hostname))).catch((error) =>
              setVerifyError(error.message)
            );
          }}
        />
      )}
    </Panel>
  );
}
