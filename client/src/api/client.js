// Thin wrapper over the TRACE REST API.

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '') + '/api';

export class ApiError extends Error {
  constructor(message, status = 0, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

// Fired when the server reports the session is missing or expired;
// AuthContext listens and returns the user to the sign-in page.
export const UNAUTHENTICATED_EVENT = 'trace:unauthenticated';

export async function apiRequest(path, { method = 'GET', body, signal, quiet401 = false } = {}) {
  let response;

  try {
    response = await fetch(API_BASE + path, {
      method,
      signal,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('Could not connect to the TRACE backend.');
  }

  let data = null;

  try {
    data = await response.json();
  } catch {
    // Non-JSON response; handled below.
  }

  if (response.status === 401 && !quiet401) {
    window.dispatchEvent(new CustomEvent(UNAUTHENTICATED_EVENT));
  }

  if (!response.ok || data?.success === false) {
    throw new ApiError(
      data?.error || data?.message || `Request failed (HTTP ${response.status}).`,
      response.status,
      data
    );
  }

  return data;
}

const target = (value) => encodeURIComponent(value);

function query(params) {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }

  const text = search.toString();
  return text ? `?${text}` : '';
}

export const api = {
  health: (options) => apiRequest('/health', options),
  config: (options) => apiRequest('/config', options),
  dns: (domain, options) => apiRequest(`/investigate/domain/${target(domain)}`, options),
  ip: (ip, options) => apiRequest(`/investigate/ip/${target(ip)}`, options),
  whois: (domain, options) => apiRequest(`/investigate/whois/${target(domain)}`, options),
  ssl: (domain, options) => apiRequest(`/investigate/ssl/${target(domain)}`, options),
  subdomains: (domain, options) => apiRequest(`/investigate/subdomains/${target(domain)}`, options),
  technologies: (domain, options) => apiRequest(`/investigate/technologies/${target(domain)}`, options),
  verifySubdomains: (body, options) =>
    apiRequest('/investigate/verify-subdomains', { method: 'POST', body, ...options }),

  // ---- Authentication ----
  me: (options) => apiRequest('/auth/me', { ...options, quiet401: true }),
  login: (email, password) => apiRequest('/auth/login', { method: 'POST', body: { email, password }, quiet401: true }),
  register: (name, email, password) =>
    apiRequest('/auth/register', { method: 'POST', body: { name, email, password }, quiet401: true }),
  logout: () => apiRequest('/auth/logout', { method: 'POST', quiet401: true }),

  // ---- Persistent investigations ----
  listInvestigations: (params, options) => apiRequest(`/investigations${query(params)}`, options),
  createInvestigation: (body) => apiRequest('/investigations', { method: 'POST', body }),
  getInvestigation: (id, options) => apiRequest(`/investigations/${id}`, options),
  renameInvestigation: (id, name) => apiRequest(`/investigations/${id}`, { method: 'PATCH', body: { name } }),
  deleteInvestigation: (id) => apiRequest(`/investigations/${id}`, { method: 'DELETE' }),
  startRun: (id) => apiRequest(`/investigations/${id}/runs`, { method: 'POST' }),
  getInvestigationGraph: (id, params, options) => apiRequest(`/investigations/${id}/graph${query(params)}`, options),
  saveMapLayout: (id, positions) => apiRequest(`/investigations/${id}/map-layout`, { method: 'PUT', body: { positions } }),
  resetMapLayout: (id) => apiRequest(`/investigations/${id}/map-layout`, { method: 'DELETE' }),

  getRun: (runId, options) => apiRequest(`/runs/${runId}`, options),
  cancelRun: (runId) => apiRequest(`/runs/${runId}/cancel`, { method: 'POST' }),
  startVerification: (runId, limit) =>
    apiRequest(`/runs/${runId}/verification`, { method: 'POST', body: { authorizationConfirmed: true, limit } }),
  cancelVerification: (runId) => apiRequest(`/runs/${runId}/verification/cancel`, { method: 'POST' }),

  stats: (options) => apiRequest('/stats', options),
  graph: (params, options) => apiRequest(`/graph${query(params)}`, options),
  reportUrl: (runId) => `${API_BASE}/runs/${runId}/report.pdf`,

  // ---- Administration (server enforces the ADMIN role) ----
  adminStats: (options) => apiRequest('/admin/stats', options),
  adminUsers: (params, options) => apiRequest(`/admin/users${query(params)}`, options),
  adminUpdateUser: (id, changes) => apiRequest(`/admin/users/${id}`, { method: 'PATCH', body: changes }),
  adminInvestigations: (params, options) => apiRequest(`/admin/investigations${query(params)}`, options),
};
