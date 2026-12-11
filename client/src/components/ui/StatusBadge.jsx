import { runStatus } from '../../lib/status';

export default function StatusBadge({ status, className = '' }) {
  const view = runStatus(status);

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${view.badge} ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${view.dot}`} />
      {view.label}
    </span>
  );
}
