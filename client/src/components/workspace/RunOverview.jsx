import { CheckCircle2, Clock, Cpu, Globe, Layers, Lock, Mail, Server, ShieldCheck } from 'lucide-react';
import { MODULE_LABELS } from '../../lib/modules';
import { moduleStatusLabel } from '../../lib/moduleStatus';
import { formatDateTime, formatDuration } from '../../lib/status';
import { formatValue } from '../../lib/format';
import { ModuleStatusIcon } from '../ui/Panel';

const ok = (module) => module?.status === 'success';

// Key findings of a run, each linking to its category section.
function findings(run) {
  const m = run.modules;

  if (run.type === 'ip') {
    const ip = m.ip?.data;
    return [
      { label: 'Scope', value: ip ? (ip.isPublic ? 'Public' : 'Private / reserved') : null, icon: Globe, section: 'ip' },
      { label: 'Reverse DNS', value: ip ? ip.hostnames?.length || 0 : null, icon: Server, section: 'ip' },
      { label: 'Network owner', value: ip?.rdap?.organization || ip?.rdap?.networkName, icon: Layers, section: 'ip' },
      { label: 'Country', value: ip?.rdap?.country, icon: Globe, section: 'ip' },
    ];
  }

  const records = m.dns?.data?.records || {};
  const cert = m.ssl?.data?.certificate;
  const whois = m.whois?.data?.information;
  const verification = run.verification;

  return [
    { label: 'IP addresses', value: ok(m.dns) ? (records.A?.length || 0) + (records.AAAA?.length || 0) : null, icon: Server, section: 'dns' },
    { label: 'Mail servers', value: ok(m.dns) ? records.MX?.length || 0 : null, icon: Mail, section: 'dns' },
    { label: 'Registrar', value: ok(m.whois) ? whois?.registrar : null, icon: Globe, section: 'whois' },
    { label: 'Domain expires', value: ok(m.whois) ? whois?.expirationDate : null, icon: Clock, section: 'whois' },
    {
      label: 'Certificate',
      value: ok(m.ssl) ? (cert?.certificateValid ? 'Valid' : 'Not fully valid') : null,
      tone: ok(m.ssl) ? (cert?.certificateValid ? 'text-emerald-400' : 'text-red-400') : undefined,
      icon: Lock,
      section: 'ssl',
    },
    { label: 'Technologies', value: ok(m.technologies) ? m.technologies.data.technologies?.length || 0 : null, icon: Cpu, section: 'technologies' },
    { label: 'Subdomains', value: ok(m.subdomains) ? m.subdomains.data.totalFound ?? m.subdomains.data.subdomains?.length : null, icon: Layers, section: 'subdomains' },
    {
      label: 'Verified active',
      value: verification ? `${verification.active} / ${verification.results?.length || 0}` : 'Not verified',
      icon: ShieldCheck,
      section: 'subdomains',
    },
  ];
}

export default function RunOverview({ run, onNavigate }) {
  const duration = formatDuration(run.startedAt, run.finishedAt);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {findings(run).map((item) => {
          const Icon = item.icon;
          const missing = item.value === null || item.value === undefined || item.value === '';

          return (
            <button
              key={item.label}
              onClick={() => onNavigate(item.section)}
              className="group rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3.5 text-left transition hover:border-blue-500/30 hover:bg-white/[0.04]"
            >
              <div className="flex items-center gap-2 text-slate-500">
                <Icon size={14} />
                <span className="text-[11px] font-medium uppercase tracking-wide">{item.label}</span>
              </div>
              <p className={`mt-1.5 truncate text-lg font-semibold tabular-nums ${missing ? 'text-slate-600' : item.tone || 'text-white'}`}>
                {missing ? 'Not available' : formatValue(item.value)}
              </p>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5">
          <h4 className="mb-3 text-sm font-semibold text-white">Modules</h4>
          <ul className="space-y-2">
            {Object.entries(run.modules).map(([key, module]) => (
              <li key={key}>
                <button
                  onClick={() => onNavigate(key)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-white/[0.03]"
                >
                  <ModuleStatusIcon status={module.status} />
                  <span className="flex-1 text-sm text-slate-300">{MODULE_LABELS[key]}</span>
                  <span className="text-[11px] text-slate-500">
                    {moduleStatusLabel(module.status)}
                    {formatDuration(module.startedAt, module.finishedAt) && ` · ${formatDuration(module.startedAt, module.finishedAt)}`}
                  </span>
                </button>
                {module.status === 'error' && module.error && (
                  <p className="px-10 pb-1 text-[11px] text-red-400/80">{module.error}</p>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-5">
          <h4 className="mb-3 text-sm font-semibold text-white">Run details</h4>
          <dl className="space-y-3 text-sm">
            {[
              ['Target', run.target],
              ['Type', run.type === 'domain' ? 'Domain' : 'IP address'],
              ['Created', formatDateTime(run.createdAt)],
              ['Started', formatDateTime(run.startedAt)],
              ['Finished', formatDateTime(run.finishedAt)],
              ['Duration', duration || '—'],
              ['Run ID', run.id],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-slate-500">{label}</dt>
                <dd className={`min-w-0 break-all text-right text-slate-300 ${label === 'Run ID' || label === 'Target' ? 'font-mono text-xs' : ''}`}>{value}</dd>
              </div>
            ))}
          </dl>
          {run.status === 'completed' && (
            <p className="mt-4 flex items-center gap-2 text-[11px] text-emerald-400/80">
              <CheckCircle2 size={13} /> All findings from this run are saved.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
