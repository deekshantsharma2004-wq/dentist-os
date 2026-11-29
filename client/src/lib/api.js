import { getSession, clearSession } from './auth';

const BASE = '/api';
const DEMO = import.meta.env.VITE_DEMO === '1';

// Demo shim (and its seed passwords) is loaded ONLY in demo builds, so
// server-mode bundles never ship demo credentials.
let demoPromise = null;
const loadDemo = () => (demoPromise ||= import('./api-demo').then((m) => m.apiDemo));
const apiDemoLazy = {
  get: async (p) => (await loadDemo()).get(p),
  post: async (p, b) => (await loadDemo()).post(p, b),
  put: async (p, b) => (await loadDemo()).put(p, b),
  del: async (p) => (await loadDemo()).del(p)
};

async function handle(res) {
  if (res.status === 401) clearSession(); // expired/invalid session → guards send user to login
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

const authHeaders = () => {
  const s = getSession();
  const h = { 'Content-Type': 'application/json' };
  if (s && s.token) h.Authorization = 'Bearer ' + s.token;
  return h;
};

const apiServer = {
  get: (path) => fetch(BASE + path, { headers: authHeaders() }).then(handle),
  post: (path, body) => fetch(BASE + path, { method: 'POST', headers: authHeaders(), body: JSON.stringify(body) }).then(handle),
  put: (path, body) => fetch(BASE + path, { method: 'PUT', headers: authHeaders(), body: JSON.stringify(body) }).then(handle),
  del: (path) => fetch(BASE + path, { method: 'DELETE', headers: authHeaders() }).then(handle)
};

export const api = DEMO ? apiDemoLazy : apiServer;
