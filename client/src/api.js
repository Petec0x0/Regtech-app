/**
 * Single place where the app talks to the API.
 *
 * Two problems this removes:
 *
 * 1. `http://127.0.0.1:8080/...` was hardcoded in six components, so every
 *    thumbnail, document and video broke the moment the app was deployed
 *    anywhere else, and on an HTTPS origin the browser blocked them as
 *    mixed content. Everything is same-origin relative now.
 *
 * 2. Each component re-implemented fetch with its own 401 handling and used
 *    alert() for errors. Session expiry and error shape are handled once here.
 */

class ApiError extends Error {
  constructor(message, { status, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

let unauthorizedHandler = null;

/** Registered by the auth provider so a dead session can redirect. */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

async function request(path, { method = 'GET', body, form, headers = {} } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      // The session lives in an HttpOnly cookie, so it must be sent explicitly
      // whenever the SPA is served from a different origin than the API.
      credentials: 'include',
      headers: form ? headers : { Accept: 'application/json', 'Content-Type': 'application/json', ...headers },
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiError('Network error — the server could not be reached', { status: 0 });
  }

  const payload = await response.json().catch(() => ({}));

  if (response.status === 401 && unauthorizedHandler) unauthorizedHandler();

  if (!response.ok || payload.error) {
    throw new ApiError(payload.message || `Request failed (${response.status})`, {
      status: response.status,
      details: payload.details,
    });
  }
  return payload;
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body }),
  postForm: (path, form) => request(path, { method: 'POST', form }),

  login: (credentials) => request('/api/auth/login', { method: 'POST', body: credentials }),
  register: (details) => request('/api/auth/register', { method: 'POST', body: details }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  me: () => request('/api/auth/me'),

  customers: ({ page = 1, limit = 25, status = '', q = '' } = {}) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (status) params.set('status', status);
    if (q) params.set('q', q);
    return request(`/api/customer?${params}`);
  },
  customer: (linkId) => request(`/api/customer/${encodeURIComponent(linkId)}`),
  invite: (details) => request('/api/customer/onboard-customer', { method: 'POST', body: details }),
  setStatus: (linkId, status, note) =>
    request('/api/customer/update-customer-status', { method: 'POST', body: { linkId, status, note } }),

  submitOnboarding: (form) => request('/api/onboarding/upload', { method: 'POST', form }),
};

/**
 * URL for a KYC artifact. Documents and videos are no longer reachable by a
 * public path — the API checks the session and ownership and replies with
 * Content-Disposition: attachment.
 */
export const artifactUrl = (linkId, kind) =>
  linkId ? `/api/customer/${encodeURIComponent(linkId)}/artifact/${kind}` : undefined;

export { ApiError };
