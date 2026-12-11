import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Network, RotateCcw } from 'lucide-react';
import { api } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import { useSettings } from '../../context/SettingsContext';
import IntelligenceMap from '../map/IntelligenceMap';
import { EmptyState, ErrorState, PageLoading } from '../ui/States';

const SAVE_DELAY = 800;

// Stored Intelligence Map of one run, with persisted node positions.
export default function RunMap({ investigationId, runId, refreshKey, readOnly = false }) {
  const { settings } = useSettings();
  const navigate = useNavigate();
  const [saveState, setSaveState] = useState('');
  const timer = useRef(null);
  const [layoutVersion, setLayoutVersion] = useState(0);

  const { data, error, loading, reload } = useApi(
    (signal) => api.getInvestigationGraph(investigationId, { runId, subdomainLimit: settings.mapSubdomainLimit }, { signal }),
    [investigationId, runId, settings.mapSubdomainLimit, refreshKey, layoutVersion]
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  const saveLayout = useCallback(
    (positions) => {
      clearTimeout(timer.current);
      setSaveState('Saving layout...');
      timer.current = setTimeout(() => {
        api
          .saveMapLayout(investigationId, positions)
          .then(() => setSaveState('Layout saved'))
          .catch((err) => setSaveState(`Layout not saved: ${err.message}`));
      }, SAVE_DELAY);
    },
    [investigationId]
  );

  async function resetLayout() {
    await api.resetMapLayout(investigationId);
    setSaveState('Layout reset');
    setLayoutVersion((value) => value + 1);
  }

  async function investigate(target) {
    const result = await api.createInvestigation({ target });
    navigate(`/investigations/${result.investigation.id}`);
  }

  if (loading && !data) return <PageLoading label="Loading map..." />;
  if (error && !data) return <ErrorState error={error} onRetry={reload} />;

  if (data.nodes.length === 0) {
    return (
      <EmptyState icon={Network} title="No map data for this run.">
        The map is built when a run completes. Failed runs have no mapped assets.
      </EmptyState>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-400">
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-white/[0.04] px-3 py-1.5">{data.nodes.length} assets</span>
          <span className="rounded-full bg-white/[0.04] px-3 py-1.5">{data.edges.length} relationships</span>
          {data.hiddenSubdomains > 0 && (
            <span className="rounded-full bg-amber-500/10 px-3 py-1.5 text-amber-400">
              {data.hiddenSubdomains} subdomains not shown (limit {settings.mapSubdomainLimit}, see Settings)
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {saveState && <span className="text-slate-500">{saveState}</span>}
          {!readOnly && <button
            onClick={resetLayout}
            disabled={Object.keys(data.positions).length === 0 && saveState !== 'Layout saved'}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 hover:bg-white/[0.04] disabled:opacity-30"
          >
            <RotateCcw size={12} /> Reset layout
          </button>}
        </div>
      </div>

      <IntelligenceMap
        graph={data}
        savedPositions={data.positions}
        onLayoutChange={readOnly ? undefined : saveLayout}
        onInvestigate={investigate}
      />
      <p className="mt-3 text-[10px] text-slate-600">
        {readOnly
          ? 'Read-only view: layout changes are not saved.'
          : 'Drag nodes to arrange the map; positions are saved with this investigation.'}
      </p>
    </div>
  );
}
