// Shared session helpers (used by admin auth, api shim, and server client).
const KEY = 'dentos-session-v1';

// Session expiry (audit A8): sessions live 12 hours (matches the server TTL).
// getSession() returns null once expired, so every guard bounces to login.
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function getSession() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.expiresAt && Date.now() > s.expiresAt) {
      localStorage.removeItem(KEY);
      return null;
    }
    return s;
  } catch (e) {
    return null;
  }
}

export function setSession(session) {
  const withExpiry = { ...session, expiresAt: session.expiresAt || Date.now() + SESSION_TTL_MS };
  localStorage.setItem(KEY, JSON.stringify(withExpiry));
  return withExpiry;
}

export function updateSession(patch) {
  const s = getSession() || {};
  return setSession({ ...s, ...patch });
}

export function clearSession() {
  localStorage.removeItem(KEY);
}

// White-label theming: tenant.brandColor is an HSL triple ("189 94% 43%")
// matching the shadcn --primary token in index.css.
export function applyTenantTheme(tenant) {
  const root = document.documentElement;
  if (tenant && tenant.brandColor) root.style.setProperty('--primary', tenant.brandColor);
  else root.style.removeProperty('--primary');
}

export const ROLE_LABELS = {
  super: 'Agency Owner',
  admin: 'Clinic Admin',
  dentist: 'Dentist',
  front: 'Receptionist'
};
