import { Globe } from 'lucide-react';
import { ExpiryBadge, Field, Panel } from '../ui/Panel';
import ModuleBody from './ModuleBody';
import { splitList } from '../../lib/format';

// EPP status codes, without the ICANN reference links registries append.
function domainStatuses(value) {
  if (!value || value === 'Not available') return [];
  const codes = String(value).split(/\s+/).filter((part) => part && !/^https?:/i.test(part));
  const seen = new Map(codes.map((code) => [code.toLowerCase(), code]));
  return [...seen.values()];
}

export default function WhoisPanel({ module }) {
  return (
    <Panel title="WHOIS Intelligence" subtitle="Domain registration information" icon={Globe} accent="purple">
      <ModuleBody module={module} label="WHOIS information">
        {({ information: info = {} }) => (
          <>
          {info.expirationDate && info.expirationDate !== 'Not available' && (
            <div className="mb-4"><ExpiryBadge date={info.expirationDate} label="Registration expires" /></div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Registrar" value={info.registrar} />
            <Field label="Creation Date" value={info.creationDate} />
            <Field label="Expiration Date" value={info.expirationDate} />
            <Field label="Last Updated" value={info.updatedDate} />
            <Field label="DNSSEC" value={info.dnssec} />
            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-4 py-3">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-500">Domain status</p>
              {domainStatuses(info.domainStatus).length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {domainStatuses(info.domainStatus).map((status) => (
                    <span key={status} className="rounded-md bg-white/[0.05] px-2 py-0.5 font-mono text-[11px] text-slate-300">{status}</span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-600">Not available</p>
              )}
            </div>

            <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-4 py-3 sm:col-span-2">
              <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Name servers {splitList(info.nameServers).length > 0 && `(${splitList(info.nameServers).length})`}
              </p>

              {splitList(info.nameServers).length > 0 ? (
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {splitList(info.nameServers).map((server) => (
                    <li key={server} className="break-all font-mono text-xs text-slate-200">{server.toLowerCase()}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-600">Not available</p>
              )}
            </div>
          </div>
          </>
        )}
      </ModuleBody>
    </Panel>
  );
}
