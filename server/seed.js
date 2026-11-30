// Seed data lives in client/src/lib/demoData.json — single source of truth shared
// by the demo API shim and the Express server, so demo and server mode always match.
//
// PRODUCTION SAFETY (audit L1): a fresh production deploy must NOT boot full of
// demo clinic data. In production, unless DEMO_SEED=1, we seed a CLEAN database:
// one empty clinic tenant + (optionally) one super-admin from env
// ADMIN_EMAIL / ADMIN_PASSWORD. If those env vars are absent, no staff exists —
// create the first admin with: node scripts/set-admin-password.js (after adding
// a staff row) or set the env vars and restart with a fresh DB file.
const data = require('../client/src/lib/demoData.json');

function cleanProductionSeed() {
  const empty = {};
  for (const k of Object.keys(data)) empty[k] = Array.isArray(data[k]) ? [] : data[k];
  empty.settings = {
    clinicName: 'My Dental Clinic',
    tagline: '',
    heroTitle: 'Dental care, explained clearly before you book',
    heroSubtitle: '',
    address: '', phone: '', email: '',
    services: [], faqs: [], goals: {}, monthly: {}
  };
  empty.tenants = [{
    id: 1, name: 'My Dental Clinic', slug: 'clinic', status: 'active',
    integrations: {}, settings: null, createdAt: new Date().toISOString()
  }];
  empty.staff = [];
  empty.nextId = 100;
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    empty.staff.push({
      id: 1, tenantId: 1, name: 'Clinic Admin', email: String(process.env.ADMIN_EMAIL).trim().toLowerCase(),
      role: 'admin', active: true, password: process.env.ADMIN_PASSWORD,
      mustChangePassword: true, createdAt: new Date().toISOString()
    });
  }
  return empty;
}

const seed = (process.env.NODE_ENV === 'production' && process.env.DEMO_SEED !== '1')
  ? cleanProductionSeed()
  : data;

module.exports = { seed, cleanProductionSeed };
