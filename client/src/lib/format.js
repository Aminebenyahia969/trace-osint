// Display helpers shared by panels, the map and reports.

// WHOIS fields may be an array, a space-separated string or "Not available".
export function splitList(value) {
  if (Array.isArray(value)) return value;
  if (!value || value === 'Not available') return [];
  return String(value).split(/\s+/).filter(Boolean);
}

export function formatCertificateName(value) {
  if (!value || typeof value !== 'object' || Object.keys(value).length === 0) {
    return 'Not available';
  }

  return Object.entries(value)
    .map(([key, item]) => `${key}: ${Array.isArray(item) ? item.join(' / ') : item}`)
    .join(', ');
}

const OPENSSL_DATE = /^[A-Z][a-z]{2} +\d{1,2} \d{2}:\d{2}:\d{2}(?:\.\d+)? \d{4} GMT$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

// 3471 -> "3,471"; non-numbers are returned unchanged.
export function formatNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : value;
}

// "2033-02-17T22:07:54Z" -> "17 Feb 2033" (locale aware).
export function formatDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

// Human-friendly display for values of unknown shape (WHOIS, RDAP...).
export function formatValue(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'string' && (ISO_DATE.test(value.trim()) || OPENSSL_DATE.test(value.trim()))) return formatDate(value.trim());
  return String(value);
}

// Days until a date (negative when past), or null.
export function daysUntil(value) {
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isNaN(time) ? null : Math.round((time - Date.now()) / 86400000);
}
