// Public-tenant detection + first-paint brand preset (UX fix round 2026-11-30).
//
// Problem fixed: the public site first painted with SmileCraft fallbacks
// (teal HeartPulse logo, "SmileCraft Dental Clinic", demo phone/address)
// until /settings arrived — on personalized demos (?clinic=anupama) that
// flash showed the WRONG clinic. This module runs synchronously at import
// time: it reads the clinic choice from the URL (search OR hash query),
// applies the tenant's brand CSS variables immediately, and hands
// PublicLayout a preset so the very first paint already carries the right
// logo/name/theme. Real settings replace the preset when they load.
//
// Demo mode only in effect: server mode serves one tenant via
// PUBLIC_TENANT_ID and the preset simply never matches a slug.

const SLUGS = { smilecraft: 1, citydent: 2, whitefield: 3, anupama: 4 };
const LS_TENANT = 'dentos-public-tenant';

function clinicParam() {
  try {
    const fromSearch = new URLSearchParams(window.location.search).get('clinic');
    if (fromSearch) return fromSearch;
    // HashRouter links are sometimes shared as #/page?clinic=anupama
    const hash = window.location.hash || '';
    const q = hash.indexOf('?');
    if (q >= 0) return new URLSearchParams(hash.slice(q + 1)).get('clinic');
  } catch { /* non-browser */ }
  return null;
}

export const PUBLIC_TENANT_ID = (() => {
  try {
    const q = clinicParam();
    if (q) {
      const id = SLUGS[String(q).toLowerCase()] || Number(q);
      if (id) {
        // Persist in BOTH storages: sessionStorage alone is per-tab, so a
        // pitch link opened in a new tab (or a cache-bypass ?v=N URL)
        // silently fell back to SmileCraft — the live branding FAIL.
        window.sessionStorage.setItem(LS_TENANT, String(id));
        window.localStorage.setItem(LS_TENANT, String(id));
        return id;
      }
    }
    const saved = Number(window.sessionStorage.getItem(LS_TENANT)) || Number(window.localStorage.getItem(LS_TENANT));
    return saved || 1;
  } catch {
    return 1;
  }
})();

// First-paint presets for the known demo tenants. Values mirror the seed
// settings in demoData.json (single source of truth stays the seed; this
// only covers the milliseconds before /settings resolves).
const PRESETS = {
  4: {
    clinicName: "Dr Anupama's Dental & Facial Aesthetics",
    logoText1: "Dr Anupama's",
    logoText2: 'Dental & Facial Aesthetics',
    logoIcon: 'tooth-profile',
    brandTheme: {
      primary: '0 72% 42%',
      ring: '0 72% 42%',
      accent: '340 80% 95%',
      secondary: '340 60% 97%',
      background: '340 70% 98.5%'
    },
    phone: '+91 79763 46051',
    whatsapp: '+91 79763 46051',
    phones: ['+91 79763 46051', '+91 95717 50906', '+91 87640 60028'],
    email: 'dranupamasoni@gmail.com',
    address: 'Medispa, D-145, Behind Power House, Amrapali Circle, Vaishali Nagar, Jaipur 302021',
    hours: '10:00 AM – 1:30 PM, 5:00 – 7:00 PM',
    daysOpen: 'Mon – Sat (Sunday closed)',
    city: 'Jaipur'
  }
};

const THEME_KEYS = ['primary', 'ring', 'accent', 'secondary', 'background', 'foreground', 'card', 'muted', 'border', 'input'];

export function applyBrandTheme(theme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  // Clear any previously applied tenant vars first so switching tenants
  // never leaves a stale colour behind.
  for (const k of THEME_KEYS) root.style.removeProperty(`--${k}`);
  if (theme) {
    for (const [k, v] of Object.entries(theme)) root.style.setProperty(`--${k}`, v);
  }
}

export function tenantPreset() {
  return PRESETS[PUBLIC_TENANT_ID] || null;
}

// Apply the preset theme the moment this module loads (before first paint
// of the app shell) when a personalized tenant is active.
const _preset = tenantPreset();
if (_preset?.brandTheme) applyBrandTheme(_preset.brandTheme);
