import { useEffect } from 'react';

// Manual per-page meta (no helmet dep). SPA note: crawlers that run JS see these;
// static defaults live in index.html for non-JS crawlers.
const SITE = 'SmileCraft Dental Clinic';
const BASE = 'https://deekshantsharma2004-wq.github.io/dentist-os/';

function setMeta(selector, attr, value) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    const [k, v] = attr;
    el.setAttribute(k, v);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

export function usePageMeta({ title, description, path = '' }) {
  useEffect(() => {
    const fullTitle = title ? `${title} — ${SITE}` : `${SITE} — Dentist OS`;
    document.title = fullTitle;
    if (description) {
      setMeta('meta[name="description"]', ['name', 'description'], description);
      setMeta('meta[property="og:description"]', ['property', 'og:description'], description);
      setMeta('meta[name="twitter:description"]', ['name', 'twitter:description'], description);
    }
    setMeta('meta[property="og:title"]', ['property', 'og:title'], fullTitle);
    setMeta('meta[name="twitter:title"]', ['name', 'twitter:title'], fullTitle);
    let canon = document.head.querySelector('link[rel="canonical"]');
    if (!canon) { canon = document.createElement('link'); canon.rel = 'canonical'; document.head.appendChild(canon); }
    canon.href = BASE + path;
  }, [title, description, path]);
}
