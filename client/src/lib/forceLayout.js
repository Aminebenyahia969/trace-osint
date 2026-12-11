// Small force-directed layout (repulsion + springs + gravity).
// Runs synchronously; fine for the few hundred nodes TRACE draws.

function hash(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return (value >>> 0) / 4294967295;
}

const SPRING_LENGTH = {
  subdomain: 90,
  ip: 110,
  hostname: 70,
  network: 90,
};

// Groups node indexes into connected components (union-find).
function components(count, links) {
  const parent = Array.from({ length: count }, (_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));

  for (const { a, b } of links) parent[find(a)] = find(b);

  const groups = new Map();
  for (let i = 0; i < count; i++) {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(i);
  }

  return [...groups.values()].sort((x, y) => y.length - x.length);
}

// previous: Map id -> {x, y} so existing nodes keep their place.
export function layoutGraph(nodes, edges, { width = 1000, height = 700, iterations = 320, previous } = {}) {
  const cx = width / 2;
  const cy = height / 2;

  const index = new Map(nodes.map((node, i) => [node.id, i]));
  const types = new Map(nodes.map((node) => [node.id, node.type]));

  const links = edges
    .map((edge) => ({
      a: index.get(edge.source),
      b: index.get(edge.target),
      length: SPRING_LENGTH[types.get(edge.target)] || 100,
    }))
    .filter((link) => link.a !== undefined && link.b !== undefined);

  // Unrelated investigations form separate components. Each gets its own
  // centre (largest in the middle, others on a ring) so they don't overlap.
  const groups = components(nodes.length, links);
  const centers = new Array(nodes.length);

  groups.forEach((group, groupIndex) => {
    let center = { x: cx, y: cy };

    if (groupIndex > 0) {
      const ringSize = groups.length - 1;
      const angle = ((groupIndex - 1) / ringSize) * Math.PI * 2 - Math.PI / 2;
      const radius = 160 + 22 * Math.sqrt(groups[0].length) + 18 * Math.sqrt(group.length);
      center = { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius };
    }

    for (const i of group) centers[i] = center;
  });

  const points = nodes.map((node, i) => {
    const kept = previous?.get(node.id);
    if (kept) return { id: node.id, x: kept.x, y: kept.y, vx: 0, vy: 0 };

    // Deterministic start positions keep layouts stable between renders.
    const angle = hash(node.id) * Math.PI * 2;
    const distance = node.root ? 30 * hash(`${node.id}r`) : 80 + 160 * hash(`${node.id}d`);

    return {
      id: node.id,
      x: centers[i].x + Math.cos(angle) * distance,
      y: centers[i].y + Math.sin(angle) * distance,
      vx: 0,
      vy: 0,
    };
  });
  const count = points.length;
  const repulsion = 2600;

  for (let step = 0; step < iterations; step++) {
    const alpha = 1 - step / iterations;

    for (let i = 0; i < count; i++) {
      const p = points[i];

      for (let j = i + 1; j < count; j++) {
        const q = points[j];
        let dx = p.x - q.x;
        let dy = p.y - q.y;
        let distanceSq = dx * dx + dy * dy;

        if (distanceSq < 0.01) {
          dx = hash(`${p.id}${q.id}`) - 0.5;
          dy = 0.5 - hash(`${q.id}${p.id}`);
          distanceSq = 0.01;
        }

        if (distanceSq > 250000) continue;

        const force = repulsion / distanceSq;
        const distance = Math.sqrt(distanceSq);
        const fx = (dx / distance) * force;
        const fy = (dy / distance) * force;

        p.vx += fx;
        p.vy += fy;
        q.vx -= fx;
        q.vy -= fy;
      }
    }

    for (const link of links) {
      const p = points[link.a];
      const q = points[link.b];
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const distance = Math.sqrt(dx * dx + dy * dy) || 0.1;
      const force = (distance - link.length) * 0.04;
      const fx = (dx / distance) * force;
      const fy = (dy / distance) * force;

      p.vx += fx;
      p.vy += fy;
      q.vx -= fx;
      q.vy -= fy;
    }

    for (let i = 0; i < count; i++) {
      const p = points[i];
      p.vx += (centers[i].x - p.x) * 0.012;
      p.vy += (centers[i].y - p.y) * 0.012;

      // Cap per-step movement, cooling over time.
      const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
      const max = 30 * alpha + 1;

      if (speed > max) {
        p.vx = (p.vx / speed) * max;
        p.vy = (p.vy / speed) * max;
      }

      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.6;
      p.vy *= 0.6;
    }
  }

  return new Map(points.map((point) => [point.id, { x: point.x, y: point.y }]));
}
