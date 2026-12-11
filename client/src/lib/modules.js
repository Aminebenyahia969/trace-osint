// Modules run for each target type. The first is the primary lookup:
// if it fails the investigation fails; the rest run in parallel.
export const MODULES = {
  domain: ['dns', 'whois', 'ssl', 'subdomains', 'technologies'],
  ip: ['ip'],
};

export const MODULE_LABELS = {
  dns: 'DNS Records',
  ip: 'IP Intelligence',
  whois: 'WHOIS',
  ssl: 'SSL / TLS',
  subdomains: 'Subdomains',
  technologies: 'Technologies',
};
