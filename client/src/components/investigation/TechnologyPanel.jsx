import { Cpu } from 'lucide-react';
import { Field, Panel } from '../ui/Panel';
import ModuleBody from './ModuleBody';

const CONFIDENCE_CLASS = {
  High: 'bg-emerald-500/10 text-emerald-400',
  Medium: 'bg-amber-500/10 text-amber-400',
  Low: 'bg-slate-500/10 text-slate-400',
};

export default function TechnologyPanel({ module }) {
  return (
    <Panel title="Technology Detection" subtitle="Fingerprints from public response headers and HTML" icon={Cpu} accent="pink">
      <ModuleBody module={module} label="technology fingerprints">
        {(data) => (
          <>
            <div className="mb-5 grid gap-4 sm:grid-cols-4">
              <Field label="Final URL" value={data.connection?.finalUrl} className="sm:col-span-2" />
              <Field label="HTTP Status" value={data.connection?.httpStatus} />
              <Field label="Redirects Followed" value={data.redirects?.total ?? 0} />
            </div>

            {data.redirects?.chain?.length > 0 && (
              <div className="mb-5 rounded-lg border border-white/[0.07] bg-white/[0.02] p-4">
                <p className="mb-3 text-xs text-slate-500">Redirect Chain</p>
                <ol className="space-y-1 text-[11px] text-slate-400">
                  {data.redirects.chain.map((step, index) => (
                    <li key={index} className="break-all">
                      <span className="text-pink-400">{step.statusCode}</span> {step.from} → {step.to}
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {data.technologies?.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.technologies.map((tech) => (
                  <div key={tech.name} className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{tech.name}</span>
                      <span className={`rounded-full px-2 py-1 text-[9px] font-semibold ${CONFIDENCE_CLASS[tech.confidence] || CONFIDENCE_CLASS.Low}`}>
                        {tech.confidence}
                      </span>
                    </div>
                    <p className="text-[11px] text-pink-400/80">{tech.category}</p>
                    <p className="mt-2 break-words text-[11px] text-slate-500">{tech.evidence}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">No known technology fingerprints were observed.</p>
            )}

            {data.note && (
              <p className="mt-4 text-[11px] leading-relaxed text-slate-500">{data.note}</p>
            )}
          </>
        )}
      </ModuleBody>
    </Panel>
  );
}
