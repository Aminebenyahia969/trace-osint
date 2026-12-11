import { LoadingBlock, Notice } from '../ui/Panel';

// Renders the loading / error / empty states shared by all modules,
// and calls children(data) once the module succeeded.
export default function ModuleBody({ module, label, children }) {
  if (!module || module.status === 'pending' || module.status === 'loading' || module.status === 'running') {
    return <LoadingBlock label={`Retrieving ${label}...`} />;
  }

  if (module.status === 'error') {
    return <Notice title={`${label} unavailable`}>{module.error || 'No data returned.'}</Notice>;
  }

  if (module.status === 'cancelled') {
    return <Notice title={`${label} cancelled`}>The investigation was cancelled before this module finished.</Notice>;
  }

  if (module.status === 'skipped') {
    return <Notice title={`${label} skipped`}>Skipped because the primary lookup failed.</Notice>;
  }

  return children(module.data);
}
