import { Server } from 'lucide-react';
import { CountChip, Panel } from '../ui/Panel';
import ModuleBody from './ModuleBody';

const ORDER = ['A', 'AAAA', 'MX', 'NS', 'TXT', 'CNAME', 'SOA'];
const DESCRIPTIONS = {
  A: 'IPv4 addresses',
  AAAA: 'IPv6 addresses',
  MX: 'Mail servers',
  NS: 'Authoritative name servers',
  TXT: 'Text records (SPF, verification, policies)',
  CNAME: 'Canonical names',
};

function sortRecords(entries) {
  return [...entries].sort(([a], [b]) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99));
}

function RecordRows({ type, items }) {
  if (items.length === 0) return <p className="px-4 py-3 text-xs text-slate-600">No records found.</p>;

  if (type === 'MX') {
    const sorted = [...items].sort((a, b) => (a?.priority ?? 0) - (b?.priority ?? 0));
    return (
      <table className="w-full text-left text-xs">
        <thead className="text-[10px] uppercase tracking-wider text-slate-500">
          <tr><th className="px-4 py-2 font-medium">Priority</th><th className="px-4 py-2 font-medium">Mail server</th></tr>
        </thead>
        <tbody className="divide-y divide-white/[0.04]">
          {sorted.map((record, index) => (
            <tr key={index}>
              <td className="w-20 px-4 py-2 tabular-nums text-slate-400">{record?.priority}</td>
              <td className="break-all px-4 py-2 font-mono text-slate-200">{record?.exchange}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <ul className="divide-y divide-white/[0.04]">
      {items.map((record, index) => (
        <li key={index} className="break-all px-4 py-2 font-mono text-xs leading-relaxed text-slate-200">
          {typeof record === 'object' ? JSON.stringify(record) : String(Array.isArray(record) ? record.join('') : record)}
        </li>
      ))}
    </ul>
  );
}

export default function DnsPanel({ module }) {
  return (
    <Panel title="DNS Records" subtitle="Public DNS records of the domain" icon={Server} accent="blue">
      <ModuleBody module={module} label="DNS records">
        {(data) => {
          const records = sortRecords(Object.entries(data.records || {}));

          return (
            <>
              <div className="mb-5 flex flex-wrap gap-2">
                {records.map(([type, items]) => (
                  <CountChip key={type} label={type} count={items.length} onClick={() => document.getElementById(`dns-${type}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
                ))}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                {records.map(([type, items]) => (
                  <section
                    key={type}
                    id={`dns-${type}`}
                    className={`scroll-mt-24 overflow-hidden rounded-xl border border-white/[0.06] bg-white/[0.015] ${type === 'TXT' ? 'lg:col-span-2' : ''}`}
                  >
                    <header className="flex items-center justify-between gap-3 border-b border-white/[0.05] px-4 py-3">
                      <div className="min-w-0">
                        <h5 className="text-sm font-semibold text-white">{type}</h5>
                        {DESCRIPTIONS[type] && <p className="truncate text-[11px] text-slate-500">{DESCRIPTIONS[type]}</p>}
                      </div>
                      <span className="shrink-0 rounded-md bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium tabular-nums text-blue-300">
                        {items.length} found
                      </span>
                    </header>
                    <div className="max-h-72 overflow-y-auto">
                      <RecordRows type={type} items={items} />
                    </div>
                  </section>
                ))}
              </div>
            </>
          );
        }}
      </ModuleBody>
    </Panel>
  );
}
