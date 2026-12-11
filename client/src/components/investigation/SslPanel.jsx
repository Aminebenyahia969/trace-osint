import { Lock } from 'lucide-react';
import { ExpiryBadge, Field, Panel } from '../ui/Panel';
import ModuleBody from './ModuleBody';
import { formatCertificateName } from '../../lib/format';

export default function SslPanel({ module }) {
  return (
    <Panel title="SSL / TLS Certificate" subtitle="HTTPS certificate and connection security" icon={Lock} accent="emerald">
      <ModuleBody module={module} label="SSL/TLS information">
        {({ certificate: cert = {} }) => (
          <>
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  cert.certificateValid ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'
                }`}
              >
                {cert.certificateValid ? 'Certificate Valid' : 'Certificate Not Fully Valid'}
              </span>

              {cert.validUntil && <ExpiryBadge date={cert.validUntil} />}

              {cert.protocol && (
                <span className="rounded-full bg-blue-500/10 px-2.5 py-1 text-[11px] font-semibold text-blue-400">
                  {cert.protocol}
                </span>
              )}

              {cert.ipAddress && (
                <span className="rounded-full bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-slate-400">
                  Served by {cert.ipAddress}
                </span>
              )}
            </div>

            <div className="mb-3 grid gap-3 sm:grid-cols-2">
              <Field label="Certificate Subject" value={formatCertificateName(cert.subject)} />
              <Field label="Certificate Issuer" value={formatCertificateName(cert.issuer)} />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Valid From" value={cert.validFrom} />
              <Field label="Valid Until" value={cert.validUntil} />
              <Field label="Serial Number" value={cert.serialNumber} mono />
              <Field label="TLS Protocol" value={cert.protocol} />
              <Field label="Fingerprint (SHA-256)" value={cert.fingerprint} mono />
              <Field label="Authorization Error" value={cert.authorizationError || 'None'} />
            </div>

            {cert.subjectAltNames?.length > 0 && (
              <div className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-4 py-3">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-slate-500">
                  Subject Alternative Names ({cert.subjectAltNames.length})
                </p>
                <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
                  {cert.subjectAltNames.map((name) => (
                    <span key={name} className="rounded-md bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-slate-300">
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-4 py-3">
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">Trust verification</p>
              <p className={`text-sm font-medium ${cert.authorized ? 'text-emerald-400' : 'text-red-400'}`}>
                {cert.authorized
                  ? 'Certificate trusted by the local system.'
                  : `Certificate trust issue: ${cert.authorizationError || 'Unknown error'}`}
              </p>
            </div>
          </>
        )}
      </ModuleBody>
    </Panel>
  );
}
