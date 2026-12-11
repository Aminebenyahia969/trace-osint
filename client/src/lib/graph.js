// Node type display metadata for the Intelligence Map. The graph itself
// is built and stored on the server (server/services/graphService.js).

export const NODE_TYPES = {
  domain: { label: 'Domain', color: '#60a5fa', radius: 17 },
  subdomain: { label: 'Subdomain', color: '#22d3ee', radius: 7 },
  ip: { label: 'IP Address', color: '#a78bfa', radius: 10 },
  hostname: { label: 'Reverse DNS', color: '#67e8f9', radius: 8 },
  network: { label: 'Network Owner', color: '#94a3b8', radius: 12 },
  nameserver: { label: 'Name Server', color: '#f59e0b', radius: 9 },
  mail: { label: 'Mail Server', color: '#fb923c', radius: 9 },
  technology: { label: 'Technology', color: '#f472b6', radius: 9 },
  certificate: { label: 'Certificate Authority', color: '#34d399', radius: 10 },
  registrar: { label: 'Registrar', color: '#c084fc', radius: 10 },
};
