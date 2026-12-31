const TOKEN_STORAGE_KEY = 'job_verify_ai_token';
const API_BASE_URL = (
  String(import.meta.env?.VITE_API_URL || '').trim() ||
  'https://job-verify-ai-cse3292.onrender.com'
).replace(/\/$/, '');

export function resolveApiUrl(path) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path) || path.startsWith('blob:') || path.startsWith('data:')) {
    return path;
  }
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function getDashboardPath(role) {
  if (role === 'admin') return '/admin';
  if (role === 'recruiter') return '/recruiter';
  return '/candidate';
}

export async function fetchAuthenticatedBlobUrl(url) {
  if (!url) return '';
  const target = resolveApiUrl(url);
  if (!url.startsWith('/api/')) {
    return target;
  }
  const token = getStoredToken();
  const response = await fetch(target, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    let errMsg = `Failed to load file (${response.status})`;
    try {
      const json = await response.json();
      if (json?.error) errMsg = json.error;
    } catch {
      // Ignore JSON parse error
    }
    throw new Error(errMsg);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export async function downloadAuthenticatedFile(url, fallbackFilename = 'download.pdf') {
  const token = getStoredToken();
  const response = await fetch(resolveApiUrl(url), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    let errMsg = `Download failed (${response.status})`;
    try {
      const json = await response.json();
      if (json?.error) errMsg = json.error;
    } catch {
      // Ignore JSON parse error on binary error
    }
    throw new Error(errMsg);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fallbackFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function createVerificationStream(verificationId, { onEvent, onConnectionChange } = {}) {
  if (!verificationId || typeof EventSource === 'undefined') {
    return () => {};
  }
  let closed = false;
  let es = null;

  try {
    const { streamToken } = await apiRequest(`/api/verifications/${verificationId}/stream-token`, {
      method: 'POST',
    });
    if (closed || !streamToken) return () => {};

    es = new EventSource(
      resolveApiUrl(`/api/verifications/${verificationId}/events?streamToken=${encodeURIComponent(streamToken)}`)
    );
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        if (parsed.eventType === 'CONNECTED') {
          onConnectionChange?.(true);
        } else {
          onEvent?.(parsed);
        }
      } catch {
        // Ignore heartbeat parse errors
      }
    };
    es.onerror = () => {
      onConnectionChange?.(false);
    };
  } catch {
    onConnectionChange?.(false);
  }

  return () => {
    closed = true;
    onConnectionChange?.(false);
    if (es) es.close();
  };
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const isFormData = options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const response = await fetch(resolveApiUrl(path), {
    ...options,
    headers,
    body: isFormData
      ? options.body
      : options.body && typeof options.body !== 'string'
        ? JSON.stringify(options.body)
        : options.body,
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!response.ok) {
    const err = new Error(data?.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}
