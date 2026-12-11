import { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Maximize2, Minus, Plus, Search, Tags, X } from 'lucide-react';
import { NODE_TYPES } from '../../lib/graph';
import { layoutGraph } from '../../lib/forceLayout';

const VIEW_W = 1000;
const VIEW_H = 640;

// Remembers node positions across re-layouts (live updates, re-renders),
// so the map does not reshuffle every time a module finishes.
const positionCache = new Map();

const ALWAYS_LABELED = new Set(['domain', 'ip', 'network', 'registrar', 'certificate', 'technology', 'nameserver', 'mail']);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function fitView(positions) {
  if (positions.size === 0) return { x: 0, y: 0, k: 1 };

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  for (const { x, y } of positions.values()) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }

  const padding = 90;
  const k = clamp(
    Math.min(VIEW_W / (maxX - minX + padding * 2), VIEW_H / (maxY - minY + padding * 2)),
    0.25,
    1.6
  );

  return {
    k,
    x: VIEW_W / 2 - ((minX + maxX) / 2) * k,
    y: VIEW_H / 2 - ((minY + maxY) / 2) * k,
  };
}

function svgPoint(svg, event) {
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  return point.matrixTransform(svg.getScreenCTM().inverse());
}

function NodeDetails({ node, connections, onSelect, onInvestigate, onClose }) {
  const type = NODE_TYPES[node.type];

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span
            className="mb-2 inline-block rounded-full px-2 py-1 text-[10px] font-semibold"
            style={{ color: type.color, backgroundColor: `${type.color}1a` }}
          >
            {type.label}
          </span>
          <h4 className="break-all text-sm font-semibold text-white">{node.label}</h4>
        </div>
        <button onClick={onClose} className="text-slate-500 hover:text-white" aria-label="Close details">
          <X size={16} />
        </button>
      </div>

      {node.details.length > 0 && (
        <dl className="mb-4 space-y-2">
          {node.details.map(([label, value]) => (
            <div key={label} className="rounded-lg bg-white/[0.03] p-2">
              <dt className="text-[10px] text-slate-500">{label}</dt>
              <dd className="break-words text-xs text-slate-300">{String(value)}</dd>
            </div>
          ))}
        </dl>
      )}

      {node.investigable && (
        <button
          onClick={() => onInvestigate(node.investigable.target)}
          className="mb-4 flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500"
        >
          <Search size={13} /> Investigate {node.value}
        </button>
      )}

      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        Connections ({connections.length})
      </p>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
        {connections.map(({ edge, other }) => (
          <button
            key={edge.id}
            onClick={() => onSelect(other.id)}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white/[0.04]"
          >
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: NODE_TYPES[other.type].color }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs text-slate-300">{other.label}</span>
              <span className="block text-[10px] text-slate-500">{edge.label}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function MapCanvas({ graph, onInvestigate, savedPositions, onLayoutChange }) {
  const svgRef = useRef(null);
  const gesture = useRef(null);

  // Saved positions (from the database) win over the computed layout.
  const basePositions = useMemo(() => {
    const saved = savedPositions || {};
    const previous = new Map(positionCache);
    for (const [id, point] of Object.entries(saved)) previous.set(id, point);

    const positions = layoutGraph(graph.nodes, graph.edges, { width: VIEW_W, height: VIEW_H, previous });
    for (const [id, point] of Object.entries(saved)) {
      if (positions.has(id)) positions.set(id, { x: point.x, y: point.y });
    }
    return positions;
  }, [graph, savedPositions]);

  const [overrides, setOverrides] = useState(() => new Map());
  const [view, setView] = useState(() => fitView(basePositions));
  const [selectedId, setSelectedId] = useState(null);
  const [hoverId, setHoverId] = useState(null);
  const [hiddenTypes, setHiddenTypes] = useState(() => new Set());
  const [query, setQuery] = useState('');
  const [labelsOn, setLabelsOn] = useState(false);
  // Button-driven view changes animate; drag and wheel stay immediate.
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    for (const [id, point] of basePositions) positionCache.set(id, point);
  }, [basePositions]);

  // Wheel zoom around the pointer (needs a non-passive listener).
  useEffect(() => {
    const svg = svgRef.current;

    const onWheel = (event) => {
      event.preventDefault();
      setAnimate(false);
      const point = svgPoint(svg, event);

      setView((current) => {
        const k = clamp(current.k * (event.deltaY < 0 ? 1.15 : 1 / 1.15), 0.2, 4);
        const gx = (point.x - current.x) / current.k;
        const gy = (point.y - current.y) / current.k;
        return { k, x: point.x - gx * k, y: point.y - gy * k };
      });
    };

    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const positionOf = (id) => overrides.get(id) || basePositions.get(id);

  const nodesById = useMemo(() => new Map(graph.nodes.map((node) => [node.id, node])), [graph]);
  const visibleNodes = graph.nodes.filter((node) => !hiddenTypes.has(node.type));
  const visibleIds = new Set(visibleNodes.map((node) => node.id));
  const visibleEdges = graph.edges.filter((edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target));

  const needle = query.trim().toLowerCase();
  const matches = needle ? visibleNodes.filter((node) => node.label.toLowerCase().includes(needle)) : [];
  const matchIds = new Set(matches.map((node) => node.id));

  const focusId = selectedId || hoverId;
  const neighbors = new Set();

  if (focusId) {
    neighbors.add(focusId);
    for (const edge of visibleEdges) {
      if (edge.source === focusId) neighbors.add(edge.target);
      if (edge.target === focusId) neighbors.add(edge.source);
    }
  }

  const typeCounts = graph.nodes.reduce((counts, node) => {
    counts[node.type] = (counts[node.type] || 0) + 1;
    return counts;
  }, {});

  const selected = selectedId ? nodesById.get(selectedId) : null;

  const connections = selected
    ? graph.edges
        .filter((edge) => edge.source === selected.id || edge.target === selected.id)
        .map((edge) => ({ edge, other: nodesById.get(edge.source === selected.id ? edge.target : edge.source) }))
    : [];

  // ---------- pointer handling ----------

  function toGraph(event) {
    const point = svgPoint(svgRef.current, event);
    return { x: (point.x - view.x) / view.k, y: (point.y - view.y) / view.k, raw: point };
  }

  function handleNodeDown(event, id) {
    event.stopPropagation();
    setAnimate(false);
    svgRef.current.setPointerCapture(event.pointerId);
    gesture.current = { type: 'node', id, moved: false };
  }

  function handleBackgroundDown(event) {
    setAnimate(false);
    svgRef.current.setPointerCapture(event.pointerId);
    gesture.current = { type: 'pan', start: svgPoint(svgRef.current, event), view0: view, moved: false };
  }

  function handleMove(event) {
    const current = gesture.current;
    if (!current) return;

    if (current.type === 'node') {
      const { x, y } = toGraph(event);
      current.moved = true;
      current.last = { x, y };
      setOverrides((previous) => new Map(previous).set(current.id, { x, y }));
    } else {
      const point = svgPoint(svgRef.current, event);
      const dx = point.x - current.start.x;
      const dy = point.y - current.start.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) current.moved = true;
      setView({ ...current.view0, x: current.view0.x + dx, y: current.view0.y + dy });
    }
  }

  function handleUp() {
    const current = gesture.current;
    gesture.current = null;
    if (!current) return;

    if (current.type === 'node') {
      if (current.moved && current.last) {
        positionCache.set(current.id, current.last);

        if (onLayoutChange) {
          const layout = {};
          for (const node of graph.nodes) {
            const point = node.id === current.id ? current.last : positionOf(node.id);
            if (point) layout[node.id] = { x: point.x, y: point.y };
          }
          onLayoutChange(layout);
        }
      } else {
        setSelectedId(current.id);
      }
    } else if (!current.moved) {
      setSelectedId(null);
    }
  }

  function zoomBy(factor) {
    setAnimate(true);
    setView((current) => {
      const k = clamp(current.k * factor, 0.2, 4);
      const gx = (VIEW_W / 2 - current.x) / current.k;
      const gy = (VIEW_H / 2 - current.y) / current.k;
      return { k, x: VIEW_W / 2 - gx * k, y: VIEW_H / 2 - gy * k };
    });
  }

  function fit() {
    setAnimate(true);
    const positions = new Map(visibleNodes.map((node) => [node.id, positionOf(node.id)]));
    setView(fitView(positions));
  }

  function centerOn(id) {
    const point = positionOf(id);
    if (!point) return;
    setAnimate(true);
    setSelectedId(id);
    setView((current) => {
      const k = Math.max(current.k, 1);
      return { k, x: VIEW_W / 2 - point.x * k, y: VIEW_H / 2 - point.y * k };
    });
  }

  function toggleType(type) {
    setHiddenTypes((current) => {
      const next = new Set(current);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  }

  const showAllLabels = labelsOn || view.k > 1.3;

  function handleKey(event) {
    if (event.target.tagName === 'INPUT') return;
    if (event.key === 'Escape') { setSelectedId(null); setQuery(''); }
    else if (event.key === '+' || event.key === '=') zoomBy(1.25);
    else if (event.key === '-') zoomBy(0.8);
    else if (event.key === '0' || event.key.toLowerCase() === 'f') fit();
    else return;
    event.preventDefault();
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
      <div
        className="relative overflow-hidden rounded-xl border border-white/[0.07] bg-[#060912] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
        tabIndex={0}
        onKeyDown={handleKey}
        aria-label="Intelligence map. Use plus and minus to zoom, F to fit, Escape to clear selection."
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="block h-[420px] w-full cursor-grab touch-none select-none active:cursor-grabbing sm:h-[540px] xl:h-[640px]"
          onPointerDown={handleBackgroundDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          role="img"
          aria-label="Intelligence relationship map"
        >
          <defs>
            <pattern id="trace-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(148,163,184,0.05)" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width={VIEW_W} height={VIEW_H} fill="url(#trace-grid)" />

          <g
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
              transformOrigin: '0 0',
              transition: animate ? 'transform 260ms cubic-bezier(0.2, 0.7, 0.2, 1)' : 'none',
            }}
          >
            {visibleEdges.map((edge) => {
              const a = positionOf(edge.source);
              const b = positionOf(edge.target);
              const active = focusId && (edge.source === focusId || edge.target === focusId);

              return (
                <line
                  key={edge.id}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={active ? 'rgba(96,165,250,0.7)' : 'rgba(148,163,184,0.18)'}
                  strokeWidth={(active ? 1.6 : 1) / Math.sqrt(view.k)}
                  opacity={focusId && !active ? 0.35 : 1}
                />
              );
            })}

            {visibleNodes.map((node) => {
              const point = positionOf(node.id);
              const type = NODE_TYPES[node.type];
              const matched = matchIds.has(node.id);
              const dimmed = (focusId && !neighbors.has(node.id)) || (needle && !matched && !neighbors.has(node.id));
              const isSelected = node.id === selectedId;
              const showLabel = showAllLabels || matched || ALWAYS_LABELED.has(node.type) || neighbors.has(node.id);
              const ring = node.status === 'Active' ? '#34d399' : node.status === 'Unreachable' ? '#f87171' : null;

              return (
                <g
                  key={node.id}
                  transform={`translate(${point.x} ${point.y})`}
                  opacity={dimmed ? 0.2 : 1}
                  className="cursor-pointer"
                  onPointerDown={(event) => handleNodeDown(event, node.id)}
                  onPointerEnter={() => setHoverId(node.id)}
                  onPointerLeave={() => setHoverId(null)}
                >
                  {matched && !isSelected && (
                    <circle r={type.radius + 7} fill="none" stroke="#fbbf24" strokeOpacity={0.8} strokeWidth={1.5} />
                  )}
                  {(node.root || isSelected) && (
                    <circle r={type.radius + 7} fill="none" stroke={type.color} strokeOpacity={isSelected ? 0.8 : 0.35} strokeWidth={1.5} />
                  )}
                  {ring && (
                    <circle
                      r={type.radius + 3}
                      fill="none"
                      stroke={ring}
                      strokeWidth={1.5}
                      strokeDasharray={node.status === 'Unreachable' ? '3 2' : undefined}
                    />
                  )}
                  <circle r={type.radius} fill={type.color} fillOpacity={0.22} stroke={type.color} strokeWidth={1.5} />
                  {showLabel && (
                    <text
                      y={type.radius + 13}
                      textAnchor="middle"
                      fontSize={node.root ? 12 : 10}
                      fontWeight={node.root ? 600 : 400}
                      fill={node.root ? '#ffffff' : '#cbd5e1'}
                      style={{ paintOrder: 'stroke', stroke: '#060912', strokeWidth: 3 }}
                    >
                      {node.label.length > 34 ? `${node.label.slice(0, 32)}…` : node.label}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        <form
          className="absolute left-3 top-3 flex w-[min(260px,calc(100%-4.5rem))] items-center gap-2 rounded-lg border border-white/[0.08] bg-surface/95 px-2.5 backdrop-blur"
          onSubmit={(event) => {
            event.preventDefault();
            if (matches[0]) centerOn(matches[0].id);
          }}
        >
          <Search size={14} className="shrink-0 text-slate-500" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && setQuery('')}
            placeholder="Find asset..."
            className="w-full min-w-0 bg-transparent py-2 text-xs text-white outline-none placeholder:text-slate-500"
            aria-label="Find an asset on the map"
          />
          {needle && (
            <span className="shrink-0 text-[10px] tabular-nums text-slate-500">{matches.length}</span>
          )}
          {needle && (
            <button type="button" onClick={() => setQuery('')} className="shrink-0 text-slate-500 hover:text-white" aria-label="Clear search">
              <X size={13} />
            </button>
          )}
        </form>

        <div className="absolute right-3 top-3 flex flex-col gap-1">
          {[
            [Plus, () => zoomBy(1.25), 'Zoom in (+)'],
            [Minus, () => zoomBy(0.8), 'Zoom out (-)'],
            [Maximize2, fit, 'Fit to view (F)'],
            [Tags, () => setLabelsOn((value) => !value), labelsOn ? 'Hide extra labels' : 'Show all labels'],
          ].map(([Icon, action, label]) => (
            <button
              key={label}
              onClick={action}
              aria-label={label}
              title={label}
              aria-pressed={Icon === Tags ? labelsOn : undefined}
              className={`rounded-lg border border-white/[0.08] bg-surface/90 p-2 transition hover:text-white ${
                Icon === Tags && labelsOn ? 'text-blue-300' : 'text-slate-400'
              }`}
            >
              <Icon size={15} />
            </button>
          ))}
          <span className="mt-1 rounded-md bg-surface/90 py-0.5 text-center text-[10px] tabular-nums text-slate-500">
            {Math.round(view.k * 100)}%
          </span>
        </div>

        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap gap-1.5">
          {Object.entries(NODE_TYPES)
            .filter(([type]) => typeCounts[type])
            .map(([type, info]) => (
              <button
                key={type}
                onClick={() => toggleType(type)}
                className={`flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-surface/90 px-2.5 py-1 text-[10px] transition ${
                  hiddenTypes.has(type) ? 'text-slate-600 line-through' : 'text-slate-300'
                }`}
                title={hiddenTypes.has(type) ? `Show ${info.label}` : `Hide ${info.label}`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: info.color, opacity: hiddenTypes.has(type) ? 0.3 : 1 }} />
                {info.label} ({typeCounts[type]})
              </button>
            ))}
        </div>
      </div>

      <aside className="max-h-[520px] min-h-[220px] overflow-y-auto rounded-xl border border-white/[0.07] bg-canvas p-4 xl:h-[640px] xl:max-h-none">
        {selected ? (
          <NodeDetails
            node={selected}
            connections={connections}
            onSelect={centerOn}
            onInvestigate={onInvestigate}
            onClose={() => setSelectedId(null)}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Crosshair size={26} className="mb-3 text-slate-600" />
            <p className="text-sm text-slate-400">Select a node</p>
            <p className="mt-2 max-w-[220px] text-xs text-slate-500">
              Click any asset to see its details and connections. Drag to pan, scroll to zoom, drag nodes to rearrange.
              Use the legend to hide asset types and the search box to find an asset.
            </p>
          </div>
        )}
      </aside>
    </div>
  );
}

// Re-mounts the canvas when the set of nodes changes so local view state
// resets cleanly; node positions persist through positionCache.
export default function IntelligenceMap({ graph, onInvestigate, savedPositions, onLayoutChange }) {
  const graphKey = useMemo(
    () => `${graph.nodes.map((node) => node.id).join(',')}#${graph.edges.length}`,
    [graph]
  );

  return (
    <MapCanvas
      key={graphKey}
      graph={graph}
      onInvestigate={onInvestigate}
      savedPositions={savedPositions}
      onLayoutChange={onLayoutChange}
    />
  );
}
