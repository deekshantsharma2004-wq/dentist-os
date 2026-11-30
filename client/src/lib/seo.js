import { useEffect } from 'react';

// Manual per-page meta (no helmet dep). SPA note: crawlers that run JS see these;
// static defaults live in index.html for non-JS crawlers.
let SITE = 'SmileCraft Dental Clinic';
let SITE_CITY = 'Bengaluru';
const BASE = 'https://deekshantsharma2004-wq.github.io/dentist-os/';

// Personalized public sites (e.g. ?clinic=anupama demo): PublicLayout calls
// this once settings load so tab/OG titles carry the right clinic name + city.
export function setSiteName(name, city) {
  if (city) SITE_CITY = city;
  if (!name || name === SITE) return;
  const prev = SITE;
  SITE = name;
  if (typeof document !== 'undefined' && document.title.includes(prev)) {
    document.title = document.title.split(prev).join(name);
  }
}

// When a personalized tenant is active, page descriptions written for the
// SmileCraft demo must not leak its name/city/price claims. Rewrite them
// tenant-aware; SmileCraft itself is untouched.
function tenantize(text) {
  if (!text || SITE === 'SmileCraft Dental Clinic') return text;
  return text
    .replaceAll('SmileCraft Dental Clinic, Bengaluru', SITE)
    .replaceAll('SmileCraft Dental Clinic', SITE)
    .replaceAll('SmileCraft', SITE)
    .replaceAll('Bengaluru', SITE_CITY)
    .replaceAll('with upfront pricing', 'with prices confirmed at consultation')
    .replaceAll('with upfront prices', 'with prices confirmed at consultation')
    .replaceAll(' — see the price first,', ' —')
    .replaceAll(' Demo prices shown.', '')
    .replaceAll(' Demo data shown.', '')
    .replaceAll(' Demo clinic website powered by Dentist OS.', ' Preview website — demo photos labelled.')
    .replaceAll('call +91 98765 43210 (demo)', 'call or WhatsApp the clinic')
    .replaceAll('Open Monday–Saturday, 09:00–18:00.', 'See clinic hours on this page.');
}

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

// Dynamic structured data from the ACTIVE tenant's settings (name, phone,
// address, hours, services, FAQs). Replaces nothing static: it lives in its
// own script tag so JS crawlers read the right clinic, not the demo default.
export function setClinicSchema(settings) {
  if (!settings || typeof document === 'undefined') return;
  const t = settings.timings || {};
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const closed = Array.isArray(t.closedWeekdays) ? t.closedWeekdays : [0];
  const openDays = days.filter((_, i) => !closed.includes(i));
  const dentist = {
    '@context': 'https://schema.org',
    '@type': 'Dentist',
    name: settings.clinicName || SITE,
    description: settings.tagline || '',
    telephone: settings.phone || '',
    email: settings.email || '',
    address: { '@type': 'PostalAddress', streetAddress: settings.address || '', addressLocality: SITE_CITY, addressCountry: 'IN' },
    openingHoursSpecification: t.openTime ? [{
      '@type': 'OpeningHoursSpecification', dayOfWeek: openDays, opens: t.openTime, closes: t.closeTime || '18:00'
    }] : undefined,
    makesOffer: (settings.services || []).map((s) => ({
      '@type': 'Offer',
      itemOffered: { '@type': 'MedicalProcedure', name: s.name },
      ...(typeof s.price === 'number' ? { price: String(s.price), priceCurrency: 'INR' } : {})
    }))
  };
  // Remove the static demo JSON-LD from index.html so a personalized clinic
  // never ships two conflicting Dentist entities.
  document.head.querySelectorAll('script[type="application/ld+json"]:not(#clinic-schema):not(#clinic-faq-schema)').forEach((n) => n.remove());
  let el = document.head.querySelector('script#clinic-schema');
  if (!el) { el = document.createElement('script'); el.type = 'application/ld+json'; el.id = 'clinic-schema'; document.head.appendChild(el); }
  el.textContent = JSON.stringify(dentist);
  const faqs = Array.isArray(settings.faqs) ? settings.faqs.filter((f) => f.q && f.a) : [];
  let fel = document.head.querySelector('script#clinic-faq-schema');
  if (faqs.length) {
    if (!fel) { fel = document.createElement('script'); fel.type = 'application/ld+json'; fel.id = 'clinic-faq-schema'; document.head.appendChild(fel); }
    fel.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } }))
    });
  } else if (fel) fel.remove();
}

export function usePageMeta({ title, description, path = '' }) {
  useEffect(() => {
    const fullTitle = title ? `${tenantize(title)} — ${SITE}` : `${SITE} — Dentist OS`;
    document.title = fullTitle;
    const desc = tenantize(description);
    if (desc) {
      setMeta('meta[name="description"]', ['name', 'description'], desc);
      setMeta('meta[property="og:description"]', ['property', 'og:description'], desc);
      setMeta('meta[name="twitter:description"]', ['name', 'twitter:description'], desc);
    }
    setMeta('meta[property="og:title"]', ['property', 'og:title'], fullTitle);
    setMeta('meta[name="twitter:title"]', ['name', 'twitter:title'], fullTitle);
    let canon = document.head.querySelector('link[rel="canonical"]');
    if (!canon) { canon = document.createElement('link'); canon.rel = 'canonical'; document.head.appendChild(canon); }
    canon.href = BASE + path;
  }, [title, description, path]);
}
