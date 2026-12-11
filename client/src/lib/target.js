// Parses user input (domain, IP, or URL) into an investigation target.

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const DOMAIN = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function isValidDomain(value) {
  return DOMAIN.test(value);
}

export function parseTarget(input) {
  let value = String(input || '').trim();

  if (!value) {
    return { error: 'Enter a domain, IP address or URL.' };
  }

  // Bare or bracketed IPv6 literal.
  const bare = value.replace(/^\[|\]$/g, '');

  if (/^[0-9a-f:.]+$/i.test(bare) && bare.split(':').length > 2) {
    return { type: 'ip', target: bare.toLowerCase() };
  }

  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    value = `http://${value}`;
  }

  let host;

  try {
    host = new URL(value).hostname;
  } catch {
    return { error: 'Please enter a valid domain, IP address or URL.' };
  }

  host = host.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');

  if (IPV4.test(host) || host.includes(':')) {
    return { type: 'ip', target: host };
  }

  if (DOMAIN.test(host)) {
    return { type: 'domain', target: host };
  }

  return { error: 'Please enter a valid domain, IP address or URL.' };
}
