import { Building2, Server } from 'lucide-react';
import { Field, Notice, Panel } from '../ui/Panel';
import ModuleBody from './ModuleBody';

export default function IpPanel({ module }) {
  return (
    <ModuleBody module={module} label="IP intelligence">
      {(data) => (
        <div className="space-y-6">
          <Panel title="IP Address" subtitle="Address details and reverse DNS" icon={Server} accent="blue">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="IP Address" value={data.ip} mono />
              <Field label="IP Version" value={data.version} />
              <Field label="Address Scope" value={data.isPublic ? 'Public' : 'Private / reserved'} />
            </div>

            <div className="mt-4 rounded-lg border border-white/[0.07] bg-white/[0.02] p-4">
              <div className="mb-4 flex items-center justify-between">
                <h5 className="font-semibold text-blue-400">Reverse DNS / Hostnames</h5>
                <span className="rounded-md bg-blue-500/10 px-2 py-1 text-[10px] text-blue-400">
                  {data.hostnames?.length || 0} found
                </span>
              </div>

              {data.hostnames?.length > 0 ? (
                <div className="space-y-2">
                  {data.hostnames.map((hostname) => (
                    <div key={hostname} className="break-all rounded-lg bg-white/[0.03] p-3 text-sm text-slate-300">
                      {hostname}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No reverse DNS hostname found.</p>
              )}
            </div>
          </Panel>

          <Panel
            title="Network Ownership"
            subtitle="Registration data from the regional internet registry (RDAP)"
            icon={Building2}
            accent="purple"
          >
            {data.rdap ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Organization" value={data.rdap.organization} />
                <Field label="Network Name" value={data.rdap.networkName} />
                <Field label="Network Range" value={
                  data.rdap.startAddress && data.rdap.endAddress
                    ? `${data.rdap.startAddress} – ${data.rdap.endAddress}`
                    : null
                } mono />
                <Field label="CIDR" value={data.rdap.cidrs?.join(', ')} mono />
                <Field label="Allocation Type" value={data.rdap.type} />
                <Field label="Country" value={data.rdap.country} />
                <Field label="Network Handle" value={data.rdap.handle} mono />
                <Field label="Abuse Contact" value={data.rdap.abuseEmail} />
                <Field label="Registered" value={data.rdap.registered} />
                <Field label="Last Changed" value={data.rdap.lastChanged} />
                <Field label="Registry" value={data.rdap.registry} className="sm:col-span-2" />
              </div>
            ) : (
              <Notice title="Registration data unavailable">{data.rdapError}</Notice>
            )}
          </Panel>
        </div>
      )}
    </ModuleBody>
  );
}
