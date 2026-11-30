const express = require('express');
const crypto = require('crypto');
const { load, save, get } = require('./db');
const { seed } = require('./seed');
const { PASSWORD_HASH_PREFIX, hashPassword, verifyPassword } = require('./passwords');
const bot = require('./bot');

// Fresh-seed date shifting (audit D1): demoData.json dates are anchored to the
// seed authoring date; on a FRESH database shift every date by (today - anchor)
// so the demo never looks stale. Existing db.json files are untouched.
const SEED_ANCHOR = '2026-11-29';
function shiftSeedDates(data) {
  const istFmtTmp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
  const today = istFmtTmp.format(new Date());
  const delta = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(SEED_ANCHOR + 'T00:00:00Z')) / 86400000);
  if (!delta) return data;
  const clone = JSON.parse(JSON.stringify(data));
  const shiftDate = (d) => new Date(Date.parse(d + 'T00:00:00Z') + delta * 86400000).toISOString().slice(0, 10);
  const walk = (v, key) => {
    if (typeof v === 'string') {
      if (/^(dob|dateOfBirth)$/i.test(key || '')) return v;
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return shiftDate(v);
      const m = v.match(/^(\d{4}-\d{2}-\d{2})(T.*)$/);
      if (m) return shiftDate(m[1]) + m[2];
      return v;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === 'object') { Object.keys(v).forEach((k) => { v[k] = walk(v[k], k); }); return v; }
    return v;
  };
  return walk(clone, '');
}
load(() => shiftSeedDates(seed));

const router = express.Router();
const db = get();
for (const table of ['legalRequests', 'securityIncidents', 'botDrafts', 'botLogs']) db[table] = db[table] || [];
// Permanently purge banned automation rules (discount/coupon inducements are
// NDC/NMC-banned; they must never exist, let alone run).
{
  const before = (db.automations || []).length;
  db.automations = (db.automations || []).filter((r) => !bot.isBannedRule(r));
  // Backfill executor keys on pre-existing rows (seeded before keys existed).
  const KEY_BY_NAME = {
    'appointment reminder': 'appointment_reminder', 'recall nudge': 'recall_nudge',
    'birthday wishes': 'birthday_wish', 'new lead welcome': 'new_lead_welcome',
    'post-treatment follow-up': 'post_treatment', 'review request': 'review_request',
    'no-show recovery': 'no_show_recovery', 'payment reminder': 'payment_reminder',
    'new patient onboarding': 'new_patient_onboarding', 'monthly report': 'monthly_report'
  };
  let changed = db.automations.length !== before;
  for (const r of db.automations) {
    if (!r.key) {
      const k = Object.keys(KEY_BY_NAME).find((n) => String(r.name || '').toLowerCase().includes(n));
      if (k) { r.key = KEY_BY_NAME[k]; changed = true; }
    }
  }
  if (changed) save();
}
// The clinic that owns the public website. Per-clinic production deploys set
// PUBLIC_TENANT_ID (e.g. 4 for the Anupama personalized build); demo equivalent
// is ?clinic=<slug> in client/src/lib/api-demo.js.
const PUBLIC_TENANT = Number(process.env.PUBLIC_TENANT_ID) || 1;

// ---- Auth: in-memory token sessions (demo-grade; swap for JWT in production hardening) ----
const SESSIONS = {}; // token -> { staff, tenant, viewTenantId, expiresAt }
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const LOGIN_ATTEMPTS = {}; // key -> { count, windowStart }
const LOGIN_LIMIT = 10; // attempts per window (per email+IP)
const LOGIN_EMAIL_LIMIT = 30; // attempts per window (per email, all IPs — distributed guessing)
const LOGIN_WINDOW_MS = 60 * 1000;
// Precomputed scrypt hash of a random string, used only to equalize login timing.
const DUMMY_PASSWORD_HASH = hashPassword(crypto.randomBytes(16).toString('hex'));

const TABLES = [
  'patients', 'dentists', 'appointments', 'treatmentPlans', 'invoices', 'leads', 'reviews',
  'tasks', 'inventory', 'automations', 'recall', 'socialPosts', 'tenants', 'staff',
  'whatsappChats', 'qrCodes', 'legalRequests', 'securityIncidents',
  'labCases', 'prescriptions', 'clinicalNotes', 'consents', 'estimates',
  'expenses', 'waitlist', 'waitlistOffers', 'intakeSubmissions', 'missedCalls', 'paymentLinks',
  'blogPosts', 'auditLogs', 'xrayImages'
];
const TENANT_TABLES = new Set(TABLES.filter((t) => t !== 'tenants' && t !== 'staff'));
for (const t of TABLES) db[t] = db[t] || []; // new tables on old db.json
const SUPER_TABLES = new Set(['tenants']); // staff: admin manages own clinic (gate below)
const COMPLIANCE_TABLES = new Set(['legalRequests', 'securityIncidents']);
const PUBLIC_TABLES = new Set(['dentists', 'reviews']);

// ---- Role matrix (audit S3, 2026-11-30): per-table read/write/delete ----
// Roles: super (agency owner, bypasses table matrix), admin (clinic admin),
// dentist, front (receptionist). statusGuardError still applies on top
// (e.g. only a dentist approves prescriptions — even super cannot).
const TABLE_ACCESS = {
  patients:          { read: ['admin', 'front', 'dentist'], write: ['admin', 'front', 'dentist'], del: ['admin'] },
  dentists:          { read: ['admin', 'front', 'dentist'], write: ['admin'], del: ['admin'] },
  appointments:      { read: ['admin', 'front', 'dentist'], write: ['admin', 'front', 'dentist'], del: ['admin'] },
  treatmentPlans:    { read: ['admin', 'dentist'], write: ['admin', 'dentist'], del: ['admin'] },
  invoices:          { read: ['admin', 'front'], write: ['admin', 'front'], del: ['admin'] },
  leads:             { read: ['admin', 'front'], write: ['admin', 'front'], del: ['admin'] },
  reviews:           { read: ['admin', 'front'], write: ['admin', 'front'], del: ['admin'] },
  tasks:             { read: ['admin', 'front', 'dentist'], write: ['admin', 'front', 'dentist'], del: ['admin'] },
  inventory:         { read: ['admin', 'dentist'], write: ['admin', 'dentist'], del: ['admin'] },
  automations:       { read: ['admin'], write: ['admin'], del: ['admin'] },
  recall:            { read: ['admin', 'front'], write: ['admin', 'front'], del: ['admin'] },
  socialPosts:       { read: ['admin'], write: ['admin'], del: ['admin'] },
  whatsappChats:     { read: ['admin', 'front'], write: ['admin', 'front'], del: ['admin'] },
  qrCodes:           { read: ['admin', 'front'], write: ['admin', 'front'], del: ['admin'] },
  labCases:          { read: ['admin', 'front', 'dentist'], write: ['admin', 'front', 'dentist'], del: ['admin'] },
  prescriptions:     { read: ['admin', 'dentist'], write: ['admin', 'dentist'], del: ['admin'] },
  clinicalNotes:     { read: ['admin', 'dentist'], write: ['admin', 'dentist'], del: ['admin'] },
  consents:          { read: ['admin', 'front', 'dentist'], write: ['admin', 'front', 'dentist'], del: ['admin'] },
  estimates:         { read: ['admin', 'front', 'dentist'], write: ['admin', 'front', 'dentist'], del: ['admin'] },
  expenses:          { read: ['admin'], write: ['admin'], del: ['admin'] },
  waitlist:          { read: ['admin', 'front'], write: ['admin', 'front'], del: ['admin'] },
  waitlistOffers:    { read: ['admin', 'front'], write: ['admin', 'front'], del: ['admin'] },
  intakeSubmissions: { read: ['admin', 'front', 'dentist'], write: ['admin', 'front', 'dentist'], del: ['admin'] },
  missedCalls:       { read: ['admin', 'front'], write: ['admin', 'front'], del: ['admin'] },
  paymentLinks:      { read: ['admin', 'front'], write: ['admin', 'front'], del: ['admin'] },
  blogPosts:         { read: ['admin', 'dentist'], write: ['admin'], del: ['admin'] },
  auditLogs:         { read: ['admin'], write: [], del: [] },
  // Staff accounts: generic CRUD must never delete a staff account
  // (deactivate via PUT /staff/:id instead).
  staff:            { read: ['admin'], write: ['admin'], del: [] },
  // X-ray vault: clinical images. Front desk may upload/view (scanning at
  // reception), only admin may delete — and delete is soft (clinical record).
  xrayImages:        { read: ['admin', 'dentist', 'front'], write: ['admin', 'dentist', 'front'], del: ['admin'] }
};
function roleAllowed(table, action, role) {
  // Audit log is append-only via logAudit() — never writable via generic CRUD,
  // not even by super (a forgeable audit trail is no audit trail).
  if (table === 'auditLogs' && action !== 'read') return false;
  if (role === 'super') return true;
  const a = TABLE_ACCESS[table];
  if (!a) return true; // tenants/staff/legal handled by their own gates
  return (a[action] || []).includes(role);
}
function roleGateError(table, action, role) {
  return roleAllowed(table, action, role) ? null : { status: 403, error: 'Your role does not have access to this section. Ask the clinic admin.' };
}

// Soft-delete: key clinical/financial/operational records are marked deleted
// (deletedAt/deletedBy) instead of being erased; lists hide them by default.
const SOFT_DELETE_TABLES = new Set(['patients', 'appointments', 'invoices', 'prescriptions', 'consents', 'estimates', 'treatmentPlans', 'clinicalNotes', 'expenses', 'leads', 'xrayImages']);
const isDeleted = (x) => !!(x && x.deletedAt);

// Audit trail: who changed what (audit F4). Capped so the JSON DB stays lean.
function logAudit(s, action, table, recordId, summary) {
  try {
    db.auditLogs = db.auditLogs || [];
    db.auditLogs.push({
      id: nextId(),
      tenantId: (s && s.staff && s.staff.role !== 'super' ? s.staff.tenantId : (s && s.viewTenantId) || PUBLIC_TENANT),
      actorId: s && s.staff ? s.staff.id : null,
      actorName: s && s.staff ? s.staff.name : 'system',
      actorRole: s && s.staff ? s.staff.role : 'system',
      action, table, recordId: recordId === undefined ? null : recordId,
      summary: String(summary || '').slice(0, 200),
      at: new Date().toISOString()
    });
    if (db.auditLogs.length > 2000) db.auditLogs.splice(0, db.auditLogs.length - 2000);
  } catch (_) { /* audit must never break the main action */ }
}

const BOOKING_SLOTS = ['09:00', '09:45', '10:30', '11:15', '12:00', '14:00', '14:45', '15:30', '16:15', '17:00', '17:45'];
const TOOTH_STATES = new Set(['healthy', 'filled', 'crowned', 'rootcanal', 'implant', 'extracted']);
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Appointment statuses that do NOT block a slot / count as conflicts.
const INACTIVE_APPT = new Set(['cancelled', 'no-show', 'no show']);
const BOOKING_CONSENT_VERSION = '2026-09-06';

function nextId() {
  db.nextId = (db.nextId || 1000) + 1;
  return db.nextId;
}

// ---- IST date helpers (correct regardless of the server's own timezone) ----
// Uses Intl with an explicit IANA zone instead of offset arithmetic:
// the old (getTimezoneOffset()+330) trick silently returned UTC's date when
// the server itself ran on IST (or any other non-UTC zone).
const istFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
});

function istToday() {
  return istFmt.format(new Date()); // YYYY-MM-DD
}

function istDaysAgo(n) {
  const [y, m, d] = istToday().split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

function lastMonths(count) {
  const [y, m] = istToday().split('-').map(Number);
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push({ key: dt.toISOString().slice(0, 7), label: MONTH_NAMES[dt.getUTCMonth()] });
  }
  return out;
}

function isIsoDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// Normalize an Indian phone number to a bare 10-digit string (or null if invalid).
function normalizePhone(raw) {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9][0-9]{9}$/.test(ten) ? ten : null;
}

function sessionOf(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  const s = token && SESSIONS[token];
  if (!s) return null;
  if (Date.now() > s.expiresAt) { delete SESSIONS[token]; return null; }
  // Revalidate against the live staff record on every request: deactivated or
  // demoted staff (or a suspended clinic) must lose access NOW, not at expiry.
  if (s.staff && s.staff.id) {
    const live = (db.staff || []).find((x) => String(x.id) === String(s.staff.id));
    if (!live || live.active === false) { delete SESSIONS[token]; return null; }
    s.staff = { ...s.staff, role: live.role, tenantId: live.tenantId, name: live.name, email: live.email, mustChangePassword: !!live.mustChangePassword };
    if (live.role !== 'super') {
      const tn = (db.tenants || []).find((x) => String(x.id) === String(live.tenantId));
      if (tn && tn.status === 'suspended') { delete SESSIONS[token]; return null; }
    }
    // Forced password change: block everything except change-password/me/logout.
    s.mustChangeBlocked = !!live.mustChangePassword && req.path
      && !['/auth/change-password', '/auth/me', '/auth/logout'].includes(req.path);
  }
  return s;
}

function staff(req) {
  const s = sessionOf(req);
  if (!s || !s.staff) return null;
  if (s.mustChangeBlocked) return null;
  return s;
}

// Role gate helper for custom routes (mirrors TABLE_ACCESS intent).
function requireRole(req, roles) {
  const s = staff(req);
  if (!s) return null;
  if (s.staff.role === 'super') return s;
  return roles.includes(s.staff.role) ? s : null;
}
function roleDeny(res) {
  return res.status(403).json({ error: 'Your role does not have access to this action. Ask the clinic admin.' });
}

function tid(req) {
  const s = sessionOf(req);
  if (!s || !s.staff) return PUBLIC_TENANT;
  if (s.staff.role === 'super') return s.viewTenantId || null;
  return s.staff.tenantId || PUBLIC_TENANT;
}

// Tenant scope filter. Records without a tenantId are treated as belonging to
// the public tenant — previously they were visible to EVERY tenant.
function sc(arr, t, includeDeleted = false) {
  const scoped = (t === null || t === undefined) ? arr : arr.filter((x) => String(x.tenantId || PUBLIC_TENANT) === String(t));
  return includeDeleted ? scoped : scoped.filter((x) => !x.deletedAt);
}

function tenantSettings(t) {
  const tn = (db.tenants || []).find((x) => String(x.id) === String(t));
  return (tn && tn.settings) ? tn.settings : db.settings;
}

// ---- Clinic timings → booking slots (admin-controllable, 2026-11-29) ----
// settings.timings drives the slot engine on BOTH server and demo (keep in sync
// with client/src/lib/api-demo.js). Defaults reproduce the original fixed list:
// 09:00–18:00, 45-min slots, lunch 13:00–14:00, closed Sundays.
const DEFAULT_TIMINGS = {
  openTime: '09:00', closeTime: '18:00', slotMinutes: 45,
  lunchStart: '13:00', lunchEnd: '14:00', closedWeekdays: [0] // 0 = Sunday
};
const SLOT_MINUTE_CHOICES = [15, 20, 30, 45, 60];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function normalizeTimings(settings) {
  const t = (settings && settings.timings) || {};
  const pick = (v, d) => (typeof v === 'string' && TIME_RE.test(v) ? v : d);
  return {
    openTime: pick(t.openTime, DEFAULT_TIMINGS.openTime),
    closeTime: pick(t.closeTime, DEFAULT_TIMINGS.closeTime),
    slotMinutes: SLOT_MINUTE_CHOICES.includes(Number(t.slotMinutes)) ? Number(t.slotMinutes) : DEFAULT_TIMINGS.slotMinutes,
    lunchStart: pick(t.lunchStart, DEFAULT_TIMINGS.lunchStart),
    lunchEnd: pick(t.lunchEnd, DEFAULT_TIMINGS.lunchEnd),
    closedWeekdays: Array.isArray(t.closedWeekdays)
      ? [...new Set(t.closedWeekdays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
      : [...DEFAULT_TIMINGS.closedWeekdays]
  };
}

function generateSlots(settings, dateISO) {
  const t = normalizeTimings(settings);
  const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const toStr = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  if (dateISO) {
    const wd = new Date(dateISO + 'T00:00:00Z').getUTCDay();
    if (t.closedWeekdays.includes(wd)) return [];
  }
  const open = toMin(t.openTime), close = toMin(t.closeTime);
  const ls = toMin(t.lunchStart), le = toMin(t.lunchEnd), step = t.slotMinutes;
  const out = [];
  if (ls > open && le > ls && le < close) {
    for (let s = open; s + step <= ls; s += step) out.push(toStr(s)); // morning: whole slot before lunch
    for (let s = le; s < close; s += step) out.push(toStr(s));        // afternoon: starts before close
  } else {
    for (let s = open; s < close; s += step) out.push(toStr(s));      // no valid lunch window → single session
  }
  return out;
}

function isClinicClosedOn(settings, dateISO) {
  const t = normalizeTimings(settings);
  return t.closedWeekdays.includes(new Date(dateISO + 'T00:00:00Z').getUTCDay());
}

// Offers/announcement text must never carry discount-inducement or guarantee
// language (NDC/DCI rules — same spirit as the bot banned-word filter).
const OFFER_BANNED_RE = /(discount|coupon|%\s*off|guarantee|painless|100%)/i;

function validateSettingsPatch(patch) {
  if (patch.timings !== undefined) {
    const t = patch.timings || {};
    for (const k of ['openTime', 'closeTime', 'lunchStart', 'lunchEnd']) {
      if (t[k] !== undefined && !(typeof t[k] === 'string' && TIME_RE.test(t[k]))) {
        return { error: `Timings: ${k} must be HH:MM (24-hour).` };
      }
    }
    if (t.slotMinutes !== undefined && !SLOT_MINUTE_CHOICES.includes(Number(t.slotMinutes))) {
      return { error: 'Timings: slot length must be 15, 20, 30, 45 or 60 minutes.' };
    }
    const norm = normalizeTimings({ timings: t });
    const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
    if (toMin(norm.openTime) >= toMin(norm.closeTime)) return { error: 'Timings: opening time must be before closing time.' };
    if (toMin(norm.lunchStart) >= toMin(norm.lunchEnd)) return { error: 'Timings: lunch start must be before lunch end.' };
    if (norm.closedWeekdays.length >= 7) return { error: 'Timings: the clinic cannot be closed on all 7 days.' };
    patch.timings = norm;
  }
  if (patch.faqs !== undefined) {
    if (!Array.isArray(patch.faqs) || patch.faqs.length > 12) return { error: 'FAQs: send a list of up to 12 questions.' };
    patch.faqs = patch.faqs
      .map((f) => ({ q: String(f?.q || '').slice(0, 200).trim(), a: String(f?.a || '').slice(0, 1000).trim() }))
      .filter((f) => f.q && f.a);
  }
  if (patch.offersText !== undefined) {
    const txt = String(patch.offersText || '').slice(0, 300).trim();
    if (txt && OFFER_BANNED_RE.test(txt)) {
      return { error: 'Announcement text cannot contain discount, coupon, % off, guarantee, painless or 100% claims (advertising rules).' };
    }
    patch.offersText = txt;
  }
  if (patch.phones !== undefined) {
    if (!Array.isArray(patch.phones)) return { error: 'Phones must be a list.' };
    patch.phones = patch.phones.slice(0, 5).map((x) => String(x || '').slice(0, 30).trim()).filter(Boolean);
  }
  if (patch.googleReviewsUrl !== undefined) {
    const u = String(patch.googleReviewsUrl || '').slice(0, 500).trim();
    if (u && !/^https:\/\//i.test(u)) return { error: 'Google reviews link must start with https://' };
    patch.googleReviewsUrl = u;
  }
  if (patch.services !== undefined) {
    if (!Array.isArray(patch.services)) return { error: 'Services must be a list.' };
    patch.services = patch.services.slice(0, 40).map((s) => ({
      name: String(s?.name || '').slice(0, 120).trim(),
      // Blank price = "Price on consultation" (null) — never invent a price.
      price: (s?.price === null || s?.price === undefined || s?.price === '') ? null : Math.max(0, Number(s.price) || 0),
      desc: String(s?.desc || '').slice(0, 500),
      ...(s?.photo ? { photo: String(s.photo).slice(0, 500) } : {}),
      ...(s?.duration ? { duration: String(s.duration).slice(0, 60) } : {})
    })).filter((s) => s.name);
  }
  return {};
}

// ---- Clinic audit / analyze numbers (real records only — no invented figures) ----
function getAudit(t) {
  const S = (arr) => sc(arr, t);
  const today = istToday();
  const month = today.slice(0, 7);
  const prev = lastMonths(2)[0].key; // lastMonths(2) = [prevMonth, thisMonth]
  const inMonth = (d, m) => String(d || '').startsWith(m);
  const statusOf = (a) => String(a.status || '').toLowerCase();

  const appts = S(db.appointments);
  const thisMonthAppts = appts.filter((a) => inMonth(a.date, month));
  const byStatus = {};
  thisMonthAppts.forEach((a) => { const k = a.status || 'Unknown'; byStatus[k] = (byStatus[k] || 0) + 1; });
  const noShows = thisMonthAppts.filter((a) => ['no-show', 'no show'].includes(statusOf(a))).length;
  const finished = thisMonthAppts.filter((a) => ['completed', 'no-show', 'no show', 'cancelled'].includes(statusOf(a))).length;

  const pendingInv = S(db.invoices).filter((i) => String(i.status || '').toLowerCase() === 'pending');
  const paidThisMonth = S(db.invoices).filter((i) => String(i.status || '').toLowerCase() === 'paid' && inMonth(i.date, month));
  const paidPrevMonth = S(db.invoices).filter((i) => String(i.status || '').toLowerCase() === 'paid' && inMonth(i.date, prev));

  const recalls = S(db.recall || []);
  const recallDueNow = recalls.filter((r) => String(r.status || '').toLowerCase() === 'due' && String(r.dueDate || '') <= today);
  const in7 = (() => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 7); return d.toISOString().slice(0, 10); })();
  const recallNext7 = recalls.filter((r) => String(r.status || '').toLowerCase() === 'due' && String(r.dueDate || '') > today && String(r.dueDate || '') <= in7);

  const leads = S(db.leads);
  const leadsByStatus = {};
  leads.forEach((l) => { const k = l.status || 'Unknown'; leadsByStatus[k] = (leadsByStatus[k] || 0) + 1; });
  const leadsBySource = {};
  leads.forEach((l) => { const k = l.source || 'unknown'; leadsBySource[k] = (leadsBySource[k] || 0) + 1; });

  const procCount = {};
  thisMonthAppts.filter((a) => !INACTIVE_APPT.has(statusOf(a))).forEach((a) => {
    const k = String(a.procedure || 'checkup').trim() || 'checkup';
    procCount[k] = (procCount[k] || 0) + 1;
  });
  const topServices = Object.entries(procCount).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 5);

  return {
    generatedAt: today,
    month,
    bookings: {
      thisMonth: thisMonthAppts.length,
      prevMonth: appts.filter((a) => inMonth(a.date, prev)).length,
      byStatus,
      upcoming: appts.filter((a) => String(a.date || '') >= today && !INACTIVE_APPT.has(statusOf(a))).length
    },
    noShow: {
      count: noShows,
      finishedThisMonth: finished,
      ratePct: finished ? Math.round((noShows / finished) * 100) : 0
    },
    invoices: {
      pendingCount: pendingInv.length,
      pendingAmount: pendingInv.reduce((s, i) => s + (i.amount || 0), 0),
      collectedThisMonth: paidThisMonth.reduce((s, i) => s + (i.amount || 0), 0),
      collectedPrevMonth: paidPrevMonth.reduce((s, i) => s + (i.amount || 0), 0)
    },
    recall: { dueNow: recallDueNow.length, dueNext7Days: recallNext7.length, totalOpen: recalls.filter((r) => String(r.status || '').toLowerCase() === 'due').length },
    leads: {
      total: leads.length,
      converted: leads.filter((l) => l.status === 'Converted').length,
      conversionPct: leads.length ? Math.round((leads.filter((l) => l.status === 'Converted').length / leads.length) * 100) : 0,
      byStatus: leadsByStatus,
      bySource: leadsBySource
    },
    topServices,
    patients: { total: S(db.patients).length, active: S(db.patients).filter((p) => p.status === 'Active').length },
    reviews: {
      published: S(db.reviews).filter((r) => r.status === 'published').length,
      pending: S(db.reviews).filter((r) => r.status === 'pending').length
    }
  };
}

// ---- X-ray vault validation (big-rounds 2026-11-30) ----
// Storage only — the system NEVER reads/diagnoses an image. Diagnosis is the
// dentist's job; no AI claim anywhere near this table.
const XRAY_DATA_RE = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/;
const XRAY_MAX_CHARS = 2800000; // ~2.1 MB binary — JSON DB + demo localStorage stay sane
function xrayGuardError(body, tenantId, existing) {
  const merged = { ...(existing || {}), ...(body || {}) };
  if (!merged.patientId) return { status: 400, error: 'patientId is required — X-rays are stored per patient.' };
  const patient = sc(db.patients, tenantId).find((p) => String(p.id) === String(merged.patientId) && !isDeleted(p));
  if (!patient) return { status: 404, error: 'Patient not found.' };
  const hasData = typeof merged.imageData === 'string' && merged.imageData.length > 0;
  const hasUrl = typeof merged.imageUrl === 'string' && /^https?:\/\//i.test(merged.imageUrl);
  if (!hasData && !hasUrl) return { status: 400, error: 'Upload an image file or give an image URL.' };
  if (hasData) {
    if (!XRAY_DATA_RE.test(merged.imageData)) return { status: 400, error: 'Only PNG/JPG/WebP images are allowed.' };
    if (merged.imageData.length > XRAY_MAX_CHARS) return { status: 400, error: 'Image is too large. Please upload a smaller photo (under ~2 MB).' };
  }
  if (merged.date !== undefined && merged.date !== '' && !isIsoDate(merged.date)) {
    return { status: 400, error: 'Invalid date. Use YYYY-MM-DD.' };
  }
  return null;
}

// Consultant share % on a dentist record: admin-set, 0–100, null = not set.
function shareGuardError(body) {
  if (body.sharePercent === undefined || body.sharePercent === null || body.sharePercent === '') return null;
  const n = Number(body.sharePercent);
  if (!Number.isFinite(n) || n < 0 || n > 100) return { status: 400, error: 'Share % must be between 0 and 100.' };
  return null;
}

// ---- Consultant payouts (big-rounds 2026-11-30) ----
// Per-dentist monthly summary from real records: appointments done, PAID
// invoices attributed via invoice.dentistId, payout = collected × share%.
// Invoices without a dentistId are reported as unattributed — never silently
// assigned. This is a calculation report only; the clinic pays outside.
function getPayouts(t, month) {
  const S = (arr) => sc(arr, t);
  const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : istToday().slice(0, 7);
  const inMonth = (d) => String(d || '').startsWith(m);
  const statusOf = (a) => String(a.status || '').toLowerCase();
  const appts = S(db.appointments).filter((a) => inMonth(a.date) && !isDeleted(a));
  const paid = S(db.invoices).filter((i) => statusOf(i) === 'paid' && inMonth(i.date) && !isDeleted(i));
  const rows = S(db.dentists).map((d) => {
    const mine = appts.filter((a) => String(a.dentistId) === String(d.id));
    const myPaid = paid.filter((i) => String(i.dentistId) === String(d.id));
    const collected = myPaid.reduce((s, i) => s + (Number(i.totalAmount ?? i.amount) || 0), 0);
    const share = (d.sharePercent === undefined || d.sharePercent === null || d.sharePercent === '') ? null : Number(d.sharePercent);
    return {
      dentistId: d.id,
      dentistName: d.name,
      specialty: d.specialty || '',
      appointments: mine.filter((a) => !INACTIVE_APPT.has(statusOf(a))).length,
      completed: mine.filter((a) => statusOf(a) === 'completed').length,
      paidInvoices: myPaid.length,
      collected,
      sharePercent: share,
      payout: share === null ? null : Math.round(collected * share / 100)
    };
  });
  const unattributed = paid.filter((i) => !i.dentistId || !S(db.dentists).some((d) => String(d.id) === String(i.dentistId)));
  return {
    month: m,
    rows,
    unattributed: {
      paidInvoices: unattributed.length,
      collected: unattributed.reduce((s, i) => s + (Number(i.totalAmount ?? i.amount) || 0), 0)
    },
    totalCollected: paid.reduce((s, i) => s + (Number(i.totalAmount ?? i.amount) || 0), 0),
    totalPayout: rows.reduce((s, r) => s + (r.payout || 0), 0)
  };
}

function stripSecrets(u) {
  const { password, ...rest } = u;
  return rest;
}

function safeTenant(t) {
  if (!t) return t;
  return { ...t, integrations: maskIntegrations(t.integrations) };
}

const PUBLIC_RATE = {};
// Periodic sweep so the in-memory rate-limit/session maps cannot grow without
// bound on a long-lived process (attacker rotates IPs/emails → memory DoS).
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of Object.entries(PUBLIC_RATE)) if (now - v.windowStart > 10 * 60 * 1000) delete PUBLIC_RATE[k];
  for (const [k, v] of Object.entries(LOGIN_ATTEMPTS)) if (now - v.windowStart > LOGIN_WINDOW_MS) delete LOGIN_ATTEMPTS[k];
  for (const [k, v] of Object.entries(SESSIONS)) if (now > v.expiresAt) delete SESSIONS[k];
  for (const [k, v] of Object.entries(OTP_REQUESTS)) if (now - v.windowStart > OTP_WINDOW_MS) delete OTP_REQUESTS[k];
  for (const [k, v] of Object.entries(PORTAL_OTPS)) if (now > v.expiresAt) delete PORTAL_OTPS[k];
}, 5 * 60 * 1000).unref();

function publicRateLimited(req, bucket, limit, windowMs = 10 * 60 * 1000) {
  const key = `${bucket}:${req.ip || 'unknown'}`;
  const now = Date.now();
  const rec = PUBLIC_RATE[key];
  if (!rec || now - rec.windowStart > windowMs) {
    PUBLIC_RATE[key] = { count: 1, windowStart: now };
    return false;
  }
  rec.count += 1;
  return rec.count > limit;
}

function migrateLegacyPasswords() {
  let changed = false;
  for (const u of db.staff || []) {
    if (typeof u.password === 'string' && !u.password.startsWith(PASSWORD_HASH_PREFIX)) {
      u.password = hashPassword(u.password);
      // Legacy/plaintext (incl. seeded demo) passwords must be rotated on first real login.
      if (u.mustChangePassword === undefined) u.mustChangePassword = true;
      changed = true;
    }
  }
  if (changed) save();
}

migrateLegacyPasswords();

function prepareStaffBody(body) {
  const out = { ...(body || {}) };
  if (typeof out.password === 'string' && out.password.length > 0 && !out.password.startsWith(PASSWORD_HASH_PREFIX)) {
    out.password = hashPassword(out.password);
    if (out.mustChangePassword === undefined) out.mustChangePassword = true;
  }
  return out;
}

function newToken() {
  return 'tok_' + crypto.randomBytes(24).toString('hex');
}

function loginRateLimited(key, limit = LOGIN_LIMIT) {
  const now = Date.now();
  const rec = LOGIN_ATTEMPTS[key];
  if (!rec || now - rec.windowStart > LOGIN_WINDOW_MS) {
    LOGIN_ATTEMPTS[key] = { count: 1, windowStart: now };
    return false;
  }
  rec.count += 1;
  return rec.count > limit;
}

function clearLoginAttempts(key) {
  delete LOGIN_ATTEMPTS[key];
}

// Fields a client may never set/overwrite on generic CRUD routes.
const PROTECTED_FIELDS = ['id', 'created_date', 'created_by', 'tenantId',
  'deletedAt', 'deletedBy', 'number', 'paidAt', 'paidVia', 'executions', 'lastRun',
  // Invoice money is server-computed only (applyInvoiceTax); never client-set.
  'taxAmount', 'totalAmount', 'gstin'];

function sanitizeBody(body, opts = {}) {
  const out = { ...(body || {}) };
  PROTECTED_FIELDS.forEach((f) => delete out[f]);
  // Super admins may assign records to a clinic via tenantId (e.g. creating staff).
  if (opts.allowTenantId) out.tenantId = (body || {}).tenantId;
  return out;
}

function isSlotStillOpen(date, time, dentistId) {
  return !sc(db.appointments, PUBLIC_TENANT).some((a) =>
    a.date === date
    && a.time === time
    && !INACTIVE_APPT.has(String(a.status || '').toLowerCase())
    && (a.dentistId == null || dentistId == null || String(a.dentistId) === String(dentistId))
  );
}

// ---- Role guards on sensitive status transitions (audit S1/S2, 2026-11-30) ----
// Generic CRUD must not let any logged-in staff perform medicolegal or
// moderation actions: only a dentist approves prescriptions; only a clinic
// admin (or the agency owner) publishes/unpublishes reviews. A recall can
// never be marked "Sent" by hand — it becomes Sent only via the reminder-draft
// approval flow or the reminder job after an actual send.

// Money guard (audit M2): negative/zero amounts never saved on money tables.
function moneyGuardError(table, body) {
  const moneyFields = { invoices: ['amount'], expenses: ['amount'], appointments: ['fee'], estimates: ['total', 'amount'], treatmentPlans: ['cost', 'totalCost'] };
  const fields = moneyFields[table];
  if (!fields) return null;
  for (const f of fields) {
    if (body[f] !== undefined && body[f] !== null && body[f] !== '') {
      const n = Number(body[f]);
      if (!Number.isFinite(n) || n < 0) return { status: 400, error: `${f} cannot be negative.` };
      if ((table === 'invoices' || table === 'expenses') && f === 'amount' && n === 0) return { status: 400, error: 'Amount must be more than zero.' };
    }
  }
  return null;
}
function statusGuardError(table, existing, body, role) {
  const next = body.status !== undefined ? String(body.status) : undefined;
  const cur = existing ? String(existing.status || '') : '';
  const changed = next !== undefined && next.toLowerCase() !== cur.toLowerCase();
  if (table === 'prescriptions') {
    const wantsApproval = (changed && next.toLowerCase() === 'approved')
      || (cur.toLowerCase() === 'approved' && changed)
      || body.approvedBy !== undefined || body.approvedAt !== undefined;
    if (wantsApproval && role !== 'dentist') {
      return { status: 403, error: 'Only a dentist can approve a prescription or change an approved one.' };
    }
    if (!existing && next !== undefined && next.toLowerCase() !== 'draft' && role !== 'dentist') {
      return { status: 403, error: 'New prescriptions start as Draft. Only a dentist can approve.' };
    }
  }
  if (table === 'reviews') {
    if (changed && !['admin', 'super'].includes(role)) {
      return { status: 403, error: 'Only a clinic admin can publish or unpublish reviews.' };
    }
    if (!existing && next !== undefined && next.toLowerCase() !== 'pending' && !['admin', 'super'].includes(role)) {
      return { status: 403, error: 'New reviews start as pending. Only a clinic admin can publish reviews.' };
    }
  }
  if (table === 'appointments' && existing && changed) {
    const terminal = ['completed', 'cancelled', 'no-show', 'no show'];
    if (terminal.includes(cur.toLowerCase()) && next.toLowerCase() === 'scheduled') {
      return { status: 400, error: 'A finished appointment cannot be moved back to Scheduled. Create a new appointment instead.' };
    }
  }
  if (table === 'invoices' && existing && changed && cur.toLowerCase() === 'paid' && next.toLowerCase() !== 'paid') {
    return { status: 400, error: 'A paid invoice cannot be moved back to unpaid.' };
  }
  if (table === 'invoices' && existing && cur.toLowerCase() === 'paid'
      && (body.amount !== undefined || body.taxRate !== undefined || body.items !== undefined)) {
    return { status: 400, error: 'A paid invoice cannot be edited. Issue a credit note to correct it.' };
  }
  if (table === 'prescriptions' && existing && cur.toLowerCase() === 'approved' && role !== 'dentist') {
    const editsClinical = ['medicines', 'dosage', 'notes', 'advice', 'patientId'].some((f) => body[f] !== undefined);
    if (editsClinical) {
      return { status: 403, error: 'An approved prescription can only be changed by a dentist.' };
    }
  }
  if (table === 'reviews' && existing && cur.toLowerCase() === 'published' && !['admin', 'super'].includes(role)) {
    const editsContent = ['text', 'rating', 'name'].some((f) => body[f] !== undefined);
    if (editsContent) {
      return { status: 403, error: 'A published review can only be edited by a clinic admin.' };
    }
  }
  if (table === 'recall' && changed && next.toLowerCase() === 'sent') {
    return { status: 400, error: 'A recall cannot be marked Sent directly. Create a reminder draft instead; it becomes Sent only after approval and an actual send.' };
  }
  return null;
}

// ---- Hard-delete guard for clinical/financial records (audit S5, 2026-11-30) ----
function deleteGuardError(table, item) {
  const st = String(item.status || '').toLowerCase();
  if (table === 'invoices' && st === 'paid') {
    return { status: 400, error: 'A paid invoice cannot be deleted — it is a financial record.' };
  }
  if (table === 'prescriptions' && st === 'approved') {
    return { status: 400, error: 'An approved prescription cannot be deleted — it is a clinical record.' };
  }
  if (table === 'consents' && st === 'accepted') {
    return { status: 400, error: 'An accepted consent cannot be deleted — it is a clinical record.' };
  }
  if (table === 'estimates' && st === 'approved') {
    return { status: 400, error: 'An approved estimate cannot be deleted — it is a financial record.' };
  }
  return null;
}

// Social posts are never actually posted by this system, so a "published"
// status would be a false claim. Normalize any such write to "draft-ready".
function normalizeSocialStatus(body) {
  if (body && typeof body.status === 'string' && body.status.toLowerCase() === 'published') {
    body.status = 'draft-ready';
  }
}

router.post('/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const key = String(email || '').toLowerCase().trim() + '@' + (req.ip || 'unknown');
  if (loginRateLimited(key) || loginRateLimited('email:' + String(email || '').toLowerCase().trim(), LOGIN_EMAIL_LIMIT)) {
    return res.status(429).json({ error: 'Too many attempts. Try again in a minute.' });
  }
  const user = db.staff.find(
    (u) => u.active !== false && String(u.email).toLowerCase() === String(email || '').trim().toLowerCase()
  );
  // Timing equalization: run a dummy scrypt when the account does not exist,
  // so response time does not reveal whether an email is registered.
  if (!user && password) verifyPassword(String(password), DUMMY_PASSWORD_HASH);
  // `!password` blocks the old undefined-vs-undefined bypass on passwordless staff records.
  if (!user || !password || !verifyPassword(String(password), user.password)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  const tenant = db.tenants.find((t) => t.id === user.tenantId) || null;
  if (user.role !== 'super' && tenant && String(tenant.status || '').toLowerCase() === 'suspended') {
    return res.status(403).json({ error: 'This clinic is suspended. Contact the agency owner.' });
  }
  clearLoginAttempts(key);
  clearLoginAttempts('email:' + String(email || '').toLowerCase().trim());
  const token = newToken();
  SESSIONS[token] = {
    staff: stripSecrets(user), tenant, viewTenantId: null,
    expiresAt: Date.now() + SESSION_TTL_MS
  };
  res.json({ staff: stripSecrets(user), tenant: safeTenant(tenant), token, mustChangePassword: !!user.mustChangePassword, expiresAt: SESSIONS[token].expiresAt });
});

router.post('/auth/change-password', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }
  const user = db.staff.find((u) => String(u.id) === String(s.staff.id));
  if (!user) return res.status(404).json({ error: 'Staff record not found.' });
  if (!currentPassword || !verifyPassword(String(currentPassword), user.password)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }
  user.password = hashPassword(String(newPassword));
  user.mustChangePassword = false;
  save();
  s.staff = stripSecrets(user);
  res.json({ ok: true, staff: stripSecrets(user) });
});

router.post('/auth/logout', (req, res) => {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (token) delete SESSIONS[token];
  res.json({ ok: true });
});

router.get('/auth/me', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  res.json({ staff: s.staff, tenant: safeTenant(s.tenant), viewTenantId: s.viewTenantId || null });
});

function staffManageGate(req, res, body) {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  if (!['admin', 'super'].includes(s.staff.role)) return res.status(403).json({ error: 'Clinic administrator access only.' });
  const t = tid(req);
  if (t === null) return res.status(400).json({ error: 'Choose a clinic first.' });
  return { s, t };
}
// Super-admin tenant switching
router.put('/auth/view-tenant', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  if (s.staff.role !== 'super') return res.status(403).json({ error: 'Agency owner only.' });
  const t = (req.body || {}).tenantId || null;
  if (t !== null && !db.tenants.find((x) => String(x.id) === String(t))) {
    return res.status(404).json({ error: 'Clinic not found.' });
  }
  s.viewTenantId = t;
  res.json({ ok: true, viewTenantId: t });
});


// ---- Staff management (clinic admin: own clinic only; super: any clinic) ----
router.get('/staff', (req, res) => {
  const g = staffManageGate(req, res); if (!g.s) return;
  res.json(JSON.parse(JSON.stringify(db.staff.filter((u) => String(u.tenantId) === String(g.t)).map(stripSecrets))));
});
router.post('/staff', (req, res) => {
  const g = staffManageGate(req, res); if (!g.s) return;
  const body = req.body || {};
  if (!body.name || !body.email) return res.status(400).json({ error: 'Name and email are required.' });
  if (!['admin', 'dentist', 'front'].includes(body.role)) return res.status(400).json({ error: 'Role must be admin, dentist or front desk.' });
  if (db.staff.some((u) => String(u.email).toLowerCase() === String(body.email).toLowerCase())) return res.status(400).json({ error: 'A staff account with this email already exists.' });
  let tempPassword = null;
  let pw = body.password;
  if (!pw) { tempPassword = crypto.randomBytes(6).toString('base64url') + '9'; pw = tempPassword; }
  if (String(pw).length < 10 || String(pw).length > 128) return res.status(400).json({ error: 'Password must be 10–128 characters.' });
  const rec = { id: nextId(), tenantId: g.t, name: body.name, email: String(body.email).trim().toLowerCase(), role: body.role, active: true, password: pw, mustChangePassword: true, createdAt: new Date().toISOString() };
  db.staff.push(prepareStaffBody(rec)); save();
  logAudit(g.s, 'create', 'staff', rec.id, `Staff added: ${rec.name} (${rec.role})`);
  const out = stripSecrets(rec);
  if (tempPassword) out.tempPassword = tempPassword; // shown ONCE to the admin; never stored/logged
  res.status(201).json(out);
});
router.put('/staff/:id', (req, res) => {
  const g = staffManageGate(req, res); if (!g.s) return;
  const u = db.staff.find((x) => String(x.id) === String(req.params.id) && String(x.tenantId) === String(g.t));
  if (!u) return res.status(404).json({ error: 'Staff member not found.' });
  const body = req.body || {};
  if (String(u.id) === String(g.s.staff.id) && (body.active === false || (body.role && body.role !== u.role))) {
    return res.status(400).json({ error: 'You cannot deactivate or change the role of your own account.' });
  }
  if (body.role !== undefined && !['admin', 'dentist', 'front'].includes(body.role)) return res.status(400).json({ error: 'Role must be admin, dentist or front desk.' });
  if (body.role === 'admin' && u.role !== 'admin') {
    const admins = db.staff.filter((x) => String(x.tenantId) === String(g.t) && x.role === 'admin' && x.active !== false);
    if (admins.length === 0) return res.status(400).json({ error: 'Clinic must keep at least one active admin.' });
  }
  if (u.role === 'admin' && (body.active === false || (body.role && body.role !== 'admin'))) {
    const others = db.staff.filter((x) => String(x.tenantId) === String(g.t) && x.role === 'admin' && x.active !== false && String(x.id) !== String(u.id));
    if (others.length === 0) return res.status(400).json({ error: 'Clinic must keep at least one active admin.' });
  }
  ['name', 'email', 'role', 'active'].forEach((k) => { if (body[k] !== undefined) u[k] = body[k]; });
  if (body.password) { u.password = body.password; u.mustChangePassword = true; }
  const idx = db.staff.indexOf(u); db.staff[idx] = prepareStaffBody(u); save();
  logAudit(g.s, 'update', 'staff', u.id, `Staff updated: ${u.name} (${u.role}${u.active === false ? ', deactivated' : ''})`);
  res.json(stripSecrets(db.staff[idx]));
});

// ---- Integrations hub (per-clinic connector credentials) ----
const SECRET_KEY_RE = /key|token|secret|password|pass/i;
const SECRET_MASK = '••••••••';

function maskIntegrations(integrations) {
  const out = {};
  Object.entries(integrations || {}).forEach(([k, v]) => {
    out[k] = {
      ...v,
      config: Object.fromEntries(Object.entries(v.config || {}).map(([ck, cv]) => [
        ck, SECRET_KEY_RE.test(ck) && cv ? SECRET_MASK : cv
      ]))
    };
  });
  return out;
}

router.get('/integrations', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  if (!['admin', 'super'].includes(s.staff.role)) return res.status(403).json({ error: 'Clinic administrator access only.' });
  const t = tid(req);
  if (t === null) {
    return res.json(db.tenants.map((tn) => ({ id: tn.id, name: tn.name, integrations: maskIntegrations(tn.integrations) })));
  }
  const tn = db.tenants.find((x) => String(x.id) === String(t));
  if (!tn) return res.status(404).json({ error: 'Clinic not found.' });
  res.json({ id: tn.id, name: tn.name, integrations: maskIntegrations(tn.integrations) });
});

router.put('/integrations', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  if (!['admin', 'super'].includes(s.staff.role)) return res.status(403).json({ error: 'Clinic administrator access only.' });
  const { tenantId, key, config, disconnect } = req.body || {};
  if (!key) return res.status(400).json({ error: 'Missing connector key.' });
  const targetId = tenantId !== undefined ? tenantId : tid(req);
  if (targetId === null) return res.status(400).json({ error: 'Pick a clinic first.' });
  if (s.staff.role !== 'super' && String(s.staff.tenantId) !== String(targetId)) {
    return res.status(403).json({ error: 'You can only configure connectors for your own clinic.' });
  }
  const tn = db.tenants.find((x) => String(x.id) === String(targetId));
  if (!tn) return res.status(404).json({ error: 'Clinic not found.' });
  tn.integrations = tn.integrations || {};
  if (disconnect) delete tn.integrations[key];
  else {
    const prev = (tn.integrations[key] && tn.integrations[key].config) || {};
    const merged = { ...(config || {}) };
    // If the client round-tripped a masked secret back to us, keep the stored value.
    Object.keys(merged).forEach((ck) => {
      if (merged[ck] === SECRET_MASK) merged[ck] = prev[ck] || '';
    });
    tn.integrations[key] = { status: 'configured', config: merged, connectedAt: istToday() };
  }
  save();
  logAudit(s, disconnect ? 'integration.disconnect' : 'integration.save', 'integrations', key, `${key} ${disconnect ? 'disconnected' : 'credentials saved'} for clinic ${targetId}`);
  save();
  res.json({ ok: true, integrations: maskIntegrations(tn.integrations) });
});

// Test-connection (audit A9): honest config-completeness check ONLY. It never
// contacts Meta/MSG91/Razorpay and never sends anything — the founder/clinic
// connects real accounts later; until a live test is run from the production
// server with real keys, the status stays "configured, not live-tested".
const INTEGRATION_REQUIRED = {
  whatsapp: ['phoneNumberId', 'apiKey'],
  sms: ['senderId', 'authKey', 'templateId'],
  razorpay: ['keyId', 'keySecret'],
  calendar: ['calendarId', 'serviceEmail'],
  email: ['smtpHost', 'username', 'password'],
  reviews: ['placeId']
};
router.post('/integrations/test', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  if (!['admin', 'super'].includes(s.staff.role)) return res.status(403).json({ error: 'Clinic administrator access only.' });
  const { key, tenantId } = req.body || {};
  if (!key || !INTEGRATION_REQUIRED[key]) return res.status(400).json({ error: 'Unknown connector.' });
  const targetId = tenantId !== undefined ? tenantId : tid(req);
  if (targetId === null) return res.status(400).json({ error: 'Pick a clinic first.' });
  if (s.staff.role !== 'super' && String(s.staff.tenantId) !== String(targetId)) {
    return res.status(403).json({ error: 'You can only test connectors for your own clinic.' });
  }
  const tn = db.tenants.find((x) => String(x.id) === String(targetId));
  if (!tn) return res.status(404).json({ error: 'Clinic not found.' });
  const cfg = (tn.integrations && tn.integrations[key] && tn.integrations[key].config) || {};
  const missing = INTEGRATION_REQUIRED[key].filter((f) => !cfg[f]);
  if (missing.length) {
    return res.json({ ok: false, status: 'not_configured', missing, message: `Not configured — missing: ${missing.join(', ')}. Nothing was sent.` });
  }
  res.json({ ok: true, status: 'configured_not_live_tested', missing: [], message: 'All required fields are saved. Live connection test runs from the production server after the clinic connects its real account — no message was sent by this check.' });
});

// ---- WhatsApp webhook: verification, inbound messages, delivery status ----
function whatsappTenantByConfig(value) {
  return (db.tenants || []).find((t) => {
    const c = t.integrations?.whatsapp?.config || {};
    return [c.phoneNumberId, c.phoneNumber, c.businessNumber].filter(Boolean).some((v) => String(v) === String(value));
  });
}

router.get('/webhooks/whatsapp', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  // Constant-time compare so the verify token cannot be guessed byte-by-byte.
  const tenant = typeof token === 'string' && (db.tenants || []).find((t) => {
    const expected = t.integrations?.whatsapp?.config?.webhookVerifyToken;
    if (typeof expected !== 'string' || !expected) return false;
    const a = Buffer.from(token); const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  if (mode === 'subscribe' && tenant && challenge) return res.status(200).send(String(challenge));
  return res.sendStatus(403);
});

router.post('/webhooks/whatsapp', (req, res) => {
  const signature = req.headers['x-hub-signature-256'];
  const raw = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
  const entries = req.body?.entry || [];
  const phoneId = entries[0]?.changes?.[0]?.value?.metadata?.phone_number_id;
  const tenant = whatsappTenantByConfig(phoneId);
  const secret = tenant?.integrations?.whatsapp?.config?.appSecret;
  if (!tenant || !secret || typeof signature !== 'string' || !signature.startsWith('sha256=')) return res.sendStatus(403);
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(signature); const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.sendStatus(403);
  db.whatsappMessages = db.whatsappMessages || [];
  for (const entry of entries) for (const change of entry.changes || []) {
    const value = change.value || {};
    for (const status of value.statuses || []) {
      const msg = db.whatsappMessages.find((m) => m.providerMessageId === status.id && String(m.tenantId) === String(tenant.id));
      if (msg) { msg.status = status.status || msg.status; msg.statusAt = new Date().toISOString(); }
    }
    for (const incoming of value.messages || []) {
      const from = normalizePhone(incoming.from);
      if (!from) continue;
      const patient = sc(db.patients, tenant.id).find((p) => p.phone === from);
      const inboundText = incoming.text?.body || '';
      // Meta retries webhook deliveries — dedupe on provider message id.
      const alreadyStored = incoming.id && (db.whatsappMessages || []).some((m2) => m2.providerMessageId === incoming.id);
      if (!alreadyStored) db.whatsappMessages.push({
        id: nextId(), tenantId: tenant.id, patientId: patient?.id || null, phone: from,
        direction: 'in', type: incoming.type || 'text', text: String(inboundText || '').slice(0, 4096),
        providerMessageId: incoming.id || null, status: 'received', createdAt: new Date().toISOString()
      });
      if (/^(stop|unsubscribe|opt[- ]?out|போதும்)$/i.test(String(inboundText).trim())) {
        db.consentLogs = db.consentLogs || [];
        db.consentLogs.push({
          id: nextId(), tenantId: tenant.id, patientId: patient?.id || null, phone: from,
          scope: 'marketing', status: 'withdrawn', consentType: 'whatsapp_opt_out',
          purpose: 'Patient requested WhatsApp marketing opt-out', source: 'whatsapp_inbound',
          withdrawnAt: new Date().toISOString(), capturedAt: new Date().toISOString()
        });
        db.botLogs.push({ id: nextId(), tenantId: tenant.id, phone: from, patientId: patient?.id || null, flow: 'opt-out', inbound: inboundText, draftId: null, outcome: 'opt-out-recorded', createdAt: new Date().toISOString() });
      } else if (inboundText.trim()) {
        // Draft-only bot: classify + draft into the approval queue. NEVER auto-send.
        createBotDraft({ tenantId: tenant.id, patient, phone: from, inboundText, source: 'webhook' });
      }
    }
  }
  save();
  return res.sendStatus(200);
});

// ---- WhatsApp outbound transport ----
// Messages are only sent when the clinic has configured Meta Cloud API credentials.
// Without credentials the API refuses the send instead of pretending delivery.
//
// Two payload modes, mirroring the Meta Cloud API:
//   1. Free-form text:    { phone, patientId, text, category }
//      Meta only delivers free-form text inside the 24-hour customer-service
//      window that opens when the patient last messages the clinic.
//   2. Approved template: { phone, patientId, template: { name, language, components }, category }
//      `name` must be the exact name of a template Meta has ALREADY approved for
//      the clinic's WhatsApp Business Account; it is passed through verbatim.
//      Deliverable outside the 24-hour window. The server cannot verify template
//      approval upfront — Meta rejects unknown/unapproved templates at send time
//      and the send is recorded as failed.
// Both modes share the same consent gate: a DPDP consent log (scope "service" for
// category utility, "marketing" for category marketing) must be on file for the
// recipient, otherwise the send is refused with 403.
const TEMPLATE_NAME_RE = /^[A-Za-z0-9_]{1,60}$/;
const TEMPLATE_LANG_RE = /^[A-Za-z0-9_-]{2,20}$/;
const TEMPLATE_COMPONENT_TYPES = new Set(['header', 'body', 'button']);
const TEMPLATE_MAX_COMPONENTS = 10;
const TEMPLATE_MAX_JSON_CHARS = 4096; // template payload cap
const DEFAULT_TEMPLATE_LANGUAGE = 'en';

function templateRequestError(template) {
  if (!template || typeof template !== 'object' || Array.isArray(template)) {
    return 'template must be an object: { name, language?, components? }.';
  }
  if (!TEMPLATE_NAME_RE.test(String(template.name || ''))) {
    return 'Invalid template name. Use the exact name of a Meta-approved template (letters, numbers, underscores).';
  }
  const language = template.language === undefined || template.language === null
    ? DEFAULT_TEMPLATE_LANGUAGE
    : String(template.language);
  if (!TEMPLATE_LANG_RE.test(language)) {
    return 'Invalid template language code (e.g. "en", "en_US", "hi").';
  }
  if (template.components !== undefined && template.components !== null) {
    if (!Array.isArray(template.components) || template.components.length > TEMPLATE_MAX_COMPONENTS) {
      return 'template.components must be an array of at most 10 items.';
    }
    for (const c of template.components) {
      if (!c || typeof c !== 'object' || Array.isArray(c) || !TEMPLATE_COMPONENT_TYPES.has(String(c.type || ''))) {
        return 'Each template component needs a valid type: header, body or button.';
      }
    }
  }
  if (JSON.stringify(template).length > TEMPLATE_MAX_JSON_CHARS) {
    return 'Template payload is too large.';
  }
  return null;
}

router.post('/whatsapp/send', async (req, res) => {
  const s = requireRole(req, ['admin', 'front']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  const { phone, patientId, text, template, category = 'utility' } = req.body || {};
  const normalizedPhone = normalizePhone(phone);
  const templateMode = template !== undefined && template !== null;
  if (!normalizedPhone) return res.status(400).json({ error: 'A valid 10-digit Indian mobile number is required.' });
  if (templateMode && typeof text === 'string' && text.trim()) {
    return res.status(400).json({ error: 'Send either free-form text or an approved template, not both.' });
  }
  if (templateMode) {
    const terr = templateRequestError(template);
    if (terr) return res.status(400).json({ error: terr });
  } else {
    if (typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'A message or an approved template is required.' });
    }
    if (text.length > 4096) return res.status(400).json({ error: 'Message is too long.' });
    if (bot.containsBanned(text)) return res.status(400).json({ error: 'Message contains a banned word/claim (painless/best/100%/guarantee/discount/offer). Edit it before sending.' });
  }
  if (!['utility', 'marketing'].includes(category)) return res.status(400).json({ error: 'Invalid message category.' });
  const tenantId = tid(req);
  if (tenantId === null) return res.status(400).json({ error: 'Pick a clinic first.' });
  const patient = sc(db.patients, tenantId).find((p) => p.phone === normalizedPhone || (patientId && String(p.id) === String(patientId)));
  const phoneForSend = patient?.phone || normalizedPhone;
  // Build the Meta Cloud API payload from the request (free-form text or an
  // approved template). This used to reference an undefined `payload` variable,
  // which crashed every send with a ReferenceError (500).
  const templateLanguage = template?.language === undefined || template?.language === null
    ? DEFAULT_TEMPLATE_LANGUAGE
    : String(template.language);
  const payload = templateMode
    ? {
        messaging_product: 'whatsapp',
        type: 'template',
        template: {
          name: String(template.name),
          language: { code: templateLanguage },
          ...(Array.isArray(template.components) && template.components.length
            ? { components: template.components }
            : {})
        }
      }
    : { messaging_product: 'whatsapp', type: 'text', text: { preview_url: false, body: text } };
  // Consent gate + provider dispatch live in deliverWhatsApp (shared with the
  // scheduler-ready reminder job below) so both paths enforce identical rules.
  const result = await deliverWhatsApp({ tenantId, patient, phone: phoneForSend, category, payload });
  if (result.ok) return res.json({ message: { ...result.message, apiKey: undefined } });
  if (result.skipped) {
    if (result.reason === 'no-consent') return res.status(403).json({ error: `No ${category} consent is on file for this number.` });
    if (result.reason === 'whatsapp-not-configured') return res.status(503).json({ error: 'WhatsApp is not configured. Add the Meta access token and phone number ID in Settings.' });
    return res.status(400).json({ error: 'A valid 10-digit Indian mobile number is required.' });
  }
  return res.status(502).json({ error: result.error, message: { id: result.message.id, status: result.message.status } });
});

// ---- Consent-aware WhatsApp transport (shared) ----
// Used by POST /whatsapp/send above and the reminder/recall job below, so the
// consent gate can never drift between them:
//   * no DPDP consent on file         -> { ok:false, skipped:true, reason:'no-consent' }
//   * no Meta credentials configured  -> { ok:false, skipped:true, reason:'whatsapp-not-configured' }
//   * dryRun                          -> { ok:true, dryRun:true }  (writes nothing, consumes no ids)
//   * provider accepted               -> { ok:true, status:'sent', message }
//   * provider rejected / offline     -> { ok:false, status:'failed', error, message } (recorded as failed)
// The function never throws; callers map outcomes to their own responses.
async function deliverWhatsApp({ tenantId, patient, phone, category, payload, jobRef = null, dryRun = false }) {
  const phoneForSend = (patient && patient.phone) || normalizePhone(phone);
  if (!phoneForSend) return { ok: false, skipped: true, reason: 'invalid-phone' };
  const consent = findEffectiveConsent(tenantId, patient, phoneForSend, category);
  if (!consent) return { ok: false, skipped: true, reason: 'no-consent' };
  const tenant = db.tenants.find((t) => String(t.id) === String(tenantId));
  const config = tenant?.integrations?.whatsapp?.config || {};
  if (!config.apiKey || !config.phoneNumberId) return { ok: false, skipped: true, reason: 'whatsapp-not-configured' };
  if (dryRun) {
    return {
      ok: true, dryRun: true,
      message: {
        tenantId, patientId: patient?.id || null, phone: phoneForSend, direction: 'out',
        type: payload.type, category, jobRef, consentId: consent.id
      }
    };
  }
  const message = {
    id: nextId(), tenantId, patientId: patient?.id || null, phone: phoneForSend, direction: 'out',
    type: payload.type, category,
    text: payload.type === 'text' ? payload.text.body : null,
    ...(payload.type === 'template' ? {
      templateName: payload.template.name,
      templateLanguage: payload.template.language.code,
      templateComponents: payload.template.components || []
    } : {}),
    ...(jobRef ? { jobRef } : {}),
    consentId: consent.id, status: 'queued', createdAt: new Date().toISOString()
  };
  try {
    const response = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(config.phoneNumberId)}/messages`, {
      method: 'POST', headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
      // Meta Cloud API requires the recipient in `to` (full intl format).
      body: JSON.stringify({ ...payload, to: '91' + phoneForSend }),
      signal: AbortSignal.timeout(10000)
    });
    const providerPayload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(providerPayload?.error?.message || 'WhatsApp provider rejected the message.');
    message.status = 'sent'; message.providerMessageId = providerPayload.messages?.[0]?.id || null;
    db.whatsappMessages = db.whatsappMessages || [];
    db.whatsappMessages.push(message); save();
    return { ok: true, status: 'sent', message };
  } catch (e) {
    message.status = 'failed'; message.error = String(e.message).slice(0, 300);
    db.whatsappMessages = db.whatsappMessages || [];
    db.whatsappMessages.push(message); save();
    return { ok: false, status: 'failed', error: message.error, message };
  }
}

// Consent resolution shared by every outbound WhatsApp path. The LATEST consent
// log for (tenant, patient-or-phone, scope) wins, so a WhatsApp "STOP" (a
// webhook-written log with status 'withdrawn') blocks sends even when an older
// grant exists — previously a withdrawn log still passed the gate.
// Logs may be linked by patientId (booking flow) or by phone (webhook opt-out).
function findEffectiveConsent(tenantId, patient, phone, category) {
  const scope = category === 'utility' ? 'service' : 'marketing';
  const logs = (db.consentLogs || []).filter((c) => {
    if (String(c.tenantId || PUBLIC_TENANT) !== String(tenantId)) return false;
    if (c.scope !== scope) return false;
    if (patient && c.patientId != null && String(c.patientId) === String(patient.id)) return true;
    if (phone && c.phone === phone) return true;
    return false;
  });
  if (!logs.length) return null;
  const latest = logs.reduce((a, b) => (String(b.capturedAt || '') > String(a.capturedAt || '') ? b : a));
  return String(latest.status || '').toLowerCase() === 'withdrawn' ? null : latest;
}

// ---- Scheduler-ready reminder job: appointment reminders + recall sends ----
// POST /jobs/run — auth is either a staff session (clinic-scoped; the agency
// owner with "All clinics" selected runs every tenant) or an external scheduler
// sending the x-cron-secret header matching $CRON_SECRET (runs every tenant;
// leave CRON_SECRET unset to disable that path entirely).
//
//   body: { type: 'appointment-reminders' | 'recall-sends' | 'all',
//           dryRun?: boolean (default false), days?: 0-14 lookahead (default 1),
//           limit?: 1-200 max recipients (default 50) }
//
// Safety properties (mirror the /whatsapp/send contract — no fake sends):
//   * recipients without DPDP consent are SKIPPED with reason 'no-consent';
//   * clinics without Meta credentials are SKIPPED with 'whatsapp-not-configured';
//   * dryRun plans the exact sends but writes nothing (no ids consumed);
//   * re-runs are idempotent: each send carries jobRef 'appt-reminder-<id>' /
//     'recall-send-<id>' and a second run reports 'already-sent' instead of
//     double-texting the patient;
//   * suspended clinics are skipped entirely;
//   * free-form text only delivers inside Meta's 24-hour service window —
//     clinics that need reminders outside it should send via an approved
//     template (POST /whatsapp/send { template }) once Meta approves one.
// ---- WhatsApp bot: draft-only + human-approve queue (research/18) ----
// createBotDraft classifies the inbound text, builds a Hinglish draft via
// server/bot.js, stores it as PENDING and logs the exchange for weekly human
// review. Nothing is ever sent from here; sends happen only in
// POST /bot/drafts/:id/approve via the shared deliverWhatsApp gate.
function createBotDraft({ tenantId, patient, phone, inboundText, source, flowOverride = null, categoryOverride = null }) {
  const settings = tenantSettings(tenantId);
  const cls = flowOverride
    ? { flow: flowOverride, escalate: flowOverride === 'medical-escalation', reason: `Automation flow: ${flowOverride}` }
    : bot.classify(inboundText);
  const built = bot.buildDraft({
    flow: cls.flow, clinic: settings.clinicName || 'clinic',
    patientName: patient?.name || '', services: settings.services || [],
    hours: settings.hours || '09:00 - 18:00', inboundText
  });
  const draft = {
    id: nextId(), tenantId, patientId: patient?.id || null, phone,
    flow: cls.flow, escalate: !!cls.escalate, reason: cls.reason, source: source || 'manual',
    inbound: String(inboundText || '').slice(0, 1000),
    draftText: built.text, blocked: !!built.blocked, blockReason: built.reason || null,
    category: categoryOverride || (cls.flow === 'recall' || cls.flow === 'review-ask' ? 'marketing' : 'utility'),
    status: built.blocked ? 'blocked' : 'pending',
    createdAt: new Date().toISOString(), decidedAt: null, decidedBy: null, messageId: null, sendError: null
  };
  db.botDrafts.push(draft);
  db.botLogs.push({
    id: nextId(), tenantId, phone, patientId: draft.patientId, flow: cls.flow,
    inbound: draft.inbound, draftId: draft.id, outcome: built.blocked ? 'blocked' : 'draft-pending',
    createdAt: draft.createdAt
  });
  return draft;
}

router.post('/bot/draft', (req, res) => {
  const s = requireRole(req, ['admin', 'front']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  const tenantId = tid(req);
  if (tenantId === null) return res.status(400).json({ error: 'Pick a clinic first.' });
  const phone = normalizePhone(req.body?.phone);
  const text = String(req.body?.text || '').trim();
  if (!phone) return res.status(400).json({ error: 'A valid 10-digit Indian mobile number is required.' });
  if (!text) return res.status(400).json({ error: 'Inbound message text is required.' });
  if (bot.STOP_RE.test(text)) {
    // Manual STOP entry must ALSO record the opt-out (webhook does; this path didn't).
    const patient0 = sc(db.patients, tenantId).find((p) => p.phone === phone);
    db.consentLogs = db.consentLogs || [];
    for (const scope of ['marketing', 'service']) {
      db.consentLogs.push({ id: nextId(), tenantId, patientId: patient0?.id || null, phone, scope, status: 'withdrawn', consentType: 'whatsapp_opt_out', purpose: 'Patient requested WhatsApp opt-out (recorded by staff)', source: 'manual_entry', withdrawnAt: new Date().toISOString(), capturedAt: new Date().toISOString() });
    }
    save();
    return res.status(400).json({ error: 'STOP recorded as opt-out for this number. No draft created.' });
  }
  const patient = sc(db.patients, tenantId).find((p) => p.phone === phone);
  const draft = createBotDraft({ tenantId, patient, phone, inboundText: text, source: 'manual' });
  save();
  res.status(201).json({ draft });
});

router.get('/bot/drafts', (req, res) => {
  const s = requireRole(req, ['admin', 'front']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  const status = String(req.query.status || '');
  let rows = sc(db.botDrafts, tid(req));
  if (status) rows = rows.filter((d) => d.status === status);
  res.json(rows.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))));
});

router.get('/bot/logs', (req, res) => {
  const s = requireRole(req, ['admin', 'front']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  res.json(sc(db.botLogs, tid(req)).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))));
});

router.post('/bot/drafts/:id/approve', async (req, res) => {
  const s = requireRole(req, ['admin', 'front']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  const draft = db.botDrafts.find((d) => String(d.id) === String(req.params.id));
  if (!draft) return res.status(404).json({ error: 'Draft not found.' });
  const t = tid(req);
  if (t !== null && String(draft.tenantId) !== String(t)) return res.status(403).json({ error: 'This draft belongs to another clinic.' });
  if (draft.status !== 'pending') return res.status(400).json({ error: `Draft is already ${draft.status}.` });
  // Separation of duties: medical-escalation drafts need a different approver.
  if (draft.flow === 'medical-escalation' && draft.createdBy && String(draft.createdBy) === String(s.staff.email || s.staff.name)) {
    return res.status(403).json({ error: 'A medical-escalation draft must be approved by a different staff member.' });
  }
  // Atomic claim BEFORE the network send — double-click / two staff cannot double-send.
  draft.status = 'sending'; save();
  const edited = typeof req.body?.editedText === 'string' ? req.body.editedText.trim() : '';
  const text = edited || draft.draftText;
  if (!text) return res.status(400).json({ error: 'No draft text to send.' });
  if (bot.containsBanned(text)) return res.status(400).json({ error: 'Message contains a banned word/claim (painless/best/100%/guarantee/discount). Edit it before approving.' });
  const patient = sc(db.patients, draft.tenantId).find((p) => p.phone === draft.phone);
  const result = await deliverWhatsApp({
    tenantId: draft.tenantId, patient, phone: draft.phone, category: draft.category,
    payload: { messaging_product: 'whatsapp', type: 'text', text: { preview_url: false, body: text } }
  });
  draft.decidedAt = new Date().toISOString();
  draft.decidedBy = s.staff.email || s.staff.name || 'staff';
  if (result.ok) {
    draft.status = 'sent'; draft.messageId = result.message.id; draft.sentText = text;
    // A recall reminder draft that actually sent closes its recall entry.
    if (draft.recallId) {
      const recall = (db.recall || []).find((r) => String(r.id) === String(draft.recallId) && String(r.tenantId || PUBLIC_TENANT) === String(draft.tenantId));
      if (recall) { recall.status = 'Sent'; recall.sentAt = draft.decidedAt.slice(0, 10); recall.messageId = result.message.id; }
    }
    db.botLogs.push({ id: nextId(), tenantId: draft.tenantId, phone: draft.phone, patientId: draft.patientId, flow: draft.flow, inbound: draft.inbound, draftId: draft.id, outcome: 'approved-sent', createdAt: draft.decidedAt });
    save();
    return res.json({ draft });
  }
  // Honest failure — restore pending so staff can fix config/consent and retry.
  draft.status = 'pending';
  draft.sendError = result.reason || result.error || 'send-failed';
  db.botLogs.push({ id: nextId(), tenantId: draft.tenantId, phone: draft.phone, patientId: draft.patientId, flow: draft.flow, inbound: draft.inbound, draftId: draft.id, outcome: `approve-send-failed:${draft.sendError}`, createdAt: draft.decidedAt });
  save();
  if (result.skipped && result.reason === 'whatsapp-not-configured') return res.status(503).json({ error: 'WhatsApp is not configured. Add the Meta access token and phone number ID in Settings. Draft kept pending — nothing was sent.', draft });
  if (result.skipped && result.reason === 'no-consent') return res.status(403).json({ error: `No ${draft.category} consent is on file for this number. Draft kept pending — nothing was sent.`, draft });
  return res.status(502).json({ error: result.error || 'WhatsApp provider rejected the message.', draft });
});

router.post('/bot/drafts/:id/reject', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  const draft = db.botDrafts.find((d) => String(d.id) === String(req.params.id));
  if (!draft) return res.status(404).json({ error: 'Draft not found.' });
  const t = tid(req);
  if (t !== null && String(draft.tenantId) !== String(t)) return res.status(403).json({ error: 'This draft belongs to another clinic.' });
  if (draft.status !== 'pending') return res.status(400).json({ error: `Draft is already ${draft.status}.` });
  draft.status = 'rejected';
  draft.decidedAt = new Date().toISOString();
  draft.decidedBy = s.staff.email || s.staff.name || 'staff';
  db.botLogs.push({ id: nextId(), tenantId: draft.tenantId, phone: draft.phone, patientId: draft.patientId, flow: draft.flow, inbound: draft.inbound, draftId: draft.id, outcome: 'rejected', createdAt: draft.decidedAt });
  save();
  res.json({ draft });
});

// ---- Recall reminder draft (audit A2 fix, 2026-11-30) ----
// "Send Reminder" used to just flip the recall status to Sent without sending
// anything. Now it creates a PENDING bot draft in the approval queue and marks
// the recall DraftCreated. The recall becomes Sent only when a human approves
// the draft and the shared deliverWhatsApp gate actually sends it.
router.post('/recall/:id/reminder-draft', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  const tenantId = tid(req);
  if (tenantId === null) return res.status(400).json({ error: 'Pick a clinic first.' });
  const recall = sc(db.recall || [], tenantId).find((r) => String(r.id) === String(req.params.id));
  if (!recall) return res.status(404).json({ error: 'Recall entry not found.' });
  if (String(recall.status || '').toLowerCase() === 'sent') {
    return res.status(400).json({ error: 'This recall reminder has already been sent.' });
  }
  const patient = sc(db.patients, tenantId).find((p) => String(p.id) === String(recall.patientId));
  const phone = patient ? normalizePhone(patient.phone) : null;
  if (!patient || !phone) {
    return res.status(400).json({ error: 'Patient phone number not found for this recall. Add a valid 10-digit number first.' });
  }
  if (recall.draftId) {
    const existing = db.botDrafts.find((d) => String(d.id) === String(recall.draftId));
    if (existing && existing.status === 'pending') {
      return res.status(400).json({ error: 'A reminder draft for this recall is already waiting for approval (Automations → Approval Queue).' });
    }
  }
  const draft = createBotDraft({
    tenantId, patient, phone,
    inboundText: `[recall:${recall.type || 'checkup'}]`,
    source: 'recall', flowOverride: 'recall', categoryOverride: 'marketing'
  });
  draft.recallId = recall.id;
  recall.status = 'DraftCreated';
  recall.draftId = draft.id;
  save();
  res.status(201).json({ ok: true, draft, recall, note: 'Draft created for approval. Nothing has been sent yet.' });
});

// ---- Automations executor ----
// Runs the tenant's ACTIVE automation rows by their `key` (see AUTOMATION_RULES
// in server/bot.js). 'direct' rules attempt a send through deliverWhatsApp
// (consent + Meta-config gated — honest skip without config, never fake-sent).
// 'approval' rules only create PENDING drafts. 'internal' rules create a task.
// Banned rules are purged at load and refused here too. Idempotent per
// (ruleKey, recordId) via jobRef / existing-draft check.
function automationCandidates(ruleKey, tenantId, today) {
  const P = (arr) => sc(arr || [], tenantId);
  switch (ruleKey) {
    case 'appointment_reminder':
      return P(db.appointments).filter((a) => a.date === istAddDays(today, 1) && !INACTIVE_APPT.has(String(a.status || '').toLowerCase()))
        .map((record) => ({ record, patientId: record.patientId, ref: `appt-reminder-${record.id}` }));
    case 'recall_nudge':
      return P(db.recall).filter((r) => String(r.status || '').toLowerCase() !== 'sent' && isIsoDate(r.dueDate) && r.dueDate <= today)
        .map((record) => ({ record, patientId: record.patientId, ref: `recall-send-${record.id}` }));
    case 'birthday_wish':
      return P(db.patients).filter((p) => String(p.dob || '').slice(5) === today.slice(5))
        .map((record) => ({ record, patientId: record.id, ref: `birthday-${record.id}-${today.slice(0, 4)}` }));
    case 'new_lead_welcome':
      return P(db.leads).filter((l) => ['new', ''].includes(String(l.status || 'new').toLowerCase()))
        .map((record) => ({ record, patientId: null, phone: record.phone, ref: `lead-welcome-${record.id}` }));
    case 'post_treatment':
      return P(db.appointments).filter((a) => String(a.status || '').toLowerCase() === 'completed' && a.date === istAddDays(today, -2))
        .map((record) => ({ record, patientId: record.patientId, ref: `post-treatment-${record.id}` }));
    case 'review_request':
      return P(db.appointments).filter((a) => String(a.status || '').toLowerCase() === 'completed' && a.date === istAddDays(today, -1))
        .map((record) => ({ record, patientId: record.patientId, ref: `review-ask-${record.id}` }));
    case 'no_show_recovery':
      return P(db.appointments).filter((a) => ['no-show', 'no show'].includes(String(a.status || '').toLowerCase()))
        .map((record) => ({ record, patientId: record.patientId, ref: `no-show-${record.id}` }));
    case 'payment_reminder':
      return P(db.invoices).filter((i) => String(i.status || '').toLowerCase() === 'overdue')
        .map((record) => ({ record, patientId: record.patientId, ref: `payment-reminder-${record.id}` }));
    case 'new_patient_onboarding':
      return P(db.patients).filter((p) => String(p.created_date || p.registeredOn || '').slice(0, 10) === today)
        .map((record) => ({ record, patientId: record.id, ref: `onboarding-${record.id}` }));
    default:
      return [];
  }
}

async function runAutomations({ dryRun = false, limit = JOB_DEFAULT_LIMIT, tenantIds = [] }) {
  const today = istToday();
  const results = [];
  const totals = { planned: 0, sent: 0, drafts: 0, tasks: 0, skipped: 0, failed: 0, processed: 0 };
  const reasons = {};
  let seen = 0;
  for (const tenantId of tenantIds) {
    const tenant = db.tenants.find((t) => String(t.id) === String(tenantId));
    if (!tenant || String(tenant.status || '').toLowerCase() === 'suspended') continue;
    const clinic = tenantSettings(tenantId).clinicName || tenant.name;
    const rules = sc(db.automations || [], tenantId).filter((r) => r.active && !bot.isBannedRule(r));
    for (const rule of rules) {
      const def = bot.AUTOMATION_RULES[rule.key];
      if (!def) { results.push({ tenantId, rule: rule.name, outcome: 'skipped', reason: 'unknown-rule-key' }); totals.skipped += 1; continue; }
      if (def.sendMode === 'internal') {
        if (!dryRun) {
          db.tasks = db.tasks || [];
          const monthRef = `monthly_report:${today.slice(0, 7)}`;
          if (!db.tasks.some((x) => String(x.tenantId) === String(tenantId) && x.automationRef === monthRef)) {
            db.tasks.push({ id: nextId(), tenantId, title: `${def.label}: ${clinic} monthly summary taiyaar karo`, status: 'Open', dueDate: today, automationRef: monthRef, created_date: new Date().toISOString() });
          }
          rule.executions = (rule.executions || 0) + 1; rule.lastRun = today;
        }
        totals.tasks += 1;
        results.push({ tenantId, rule: rule.name, outcome: dryRun ? 'planned' : 'task-created' });
        continue;
      }
      for (const cand of automationCandidates(rule.key, tenantId, today)) {
        if (seen >= limit) break;
        seen += 1;
        const patient = cand.patientId != null
          ? sc(db.patients, tenantId).find((p) => String(p.id) === String(cand.patientId))
          : sc(db.patients, tenantId).find((p) => p.phone === normalizePhone(cand.phone));
        const phone = patient?.phone || normalizePhone(cand.phone);
        const base = { tenantId, rule: rule.name, key: rule.key, patientId: patient?.id ?? cand.patientId ?? null, patientName: patient?.name || cand.record?.name || 'Unknown', phone, ref: cand.ref };
        if (!phone) { totals.skipped += 1; reasons['no-phone'] = (reasons['no-phone'] || 0) + 1; results.push({ ...base, outcome: 'skipped', reason: 'no-phone' }); continue; }
        if (def.sendMode === 'approval') {
          const exists = db.botDrafts.some((d) => String(d.tenantId) === String(tenantId) && d.automationRef === cand.ref && ['pending', 'sent'].includes(d.status));
          if (exists) { totals.skipped += 1; reasons['already-drafted'] = (reasons['already-drafted'] || 0) + 1; results.push({ ...base, outcome: 'skipped', reason: 'already-drafted' }); continue; }
          if (dryRun) { totals.planned += 1; results.push({ ...base, outcome: 'planned-draft' }); continue; }
          const draft = createBotDraft({ tenantId, patient, phone, inboundText: `[automation:${rule.key}]`, source: 'automation', flowOverride: def.flow, categoryOverride: def.category });
          draft.automationRef = cand.ref;
          rule.executions = (rule.executions || 0) + 1; rule.lastRun = today;
          totals.drafts += 1;
          results.push({ ...base, outcome: 'draft-created', draftId: draft.id });
          continue;
        }
        // direct mode — still fully gated by deliverWhatsApp
        if (jobAlreadySent(tenantId, cand.ref)) { totals.skipped += 1; reasons['already-sent'] = (reasons['already-sent'] || 0) + 1; results.push({ ...base, outcome: 'skipped', reason: 'already-sent' }); continue; }
        const built = bot.buildDraft({ flow: def.flow, clinic, patientName: patient?.name || '', services: tenantSettings(tenantId).services || [], hours: tenantSettings(tenantId).hours, inboundText: '' });
        if (built.blocked) { totals.failed += 1; results.push({ ...base, outcome: 'failed', error: built.reason }); continue; }
        const outcome = await deliverWhatsApp({ tenantId, patient, phone, category: def.category, jobRef: cand.ref, dryRun, payload: { messaging_product: 'whatsapp', type: 'text', text: { preview_url: false, body: built.text } } });
        if (outcome.ok && outcome.dryRun) { totals.planned += 1; results.push({ ...base, outcome: 'planned' }); }
        else if (outcome.ok) { totals.sent += 1; rule.executions = (rule.executions || 0) + 1; rule.lastRun = today; results.push({ ...base, outcome: 'sent', messageId: outcome.message.id }); }
        else if (outcome.skipped) { totals.skipped += 1; reasons[outcome.reason] = (reasons[outcome.reason] || 0) + 1; results.push({ ...base, outcome: 'skipped', reason: outcome.reason }); }
        else { totals.failed += 1; results.push({ ...base, outcome: 'failed', error: outcome.error }); }
      }
    }
  }
  if (!dryRun) save();
  totals.processed = seen;
  return { ok: true, job: { type: 'automations', dryRun, limit, ranOn: today }, tenants: tenantIds, totals, reasons, results };
}

const JOB_TYPES = new Set(['all', 'appointment-reminders', 'recall-sends', 'automations']);
const SENT_LIKE = new Set(['sent', 'queued', 'simulated', 'delivered', 'read']);
const JOB_DEFAULT_DAYS = 1;   // reminders for today + tomorrow
const JOB_MAX_DAYS = 14;
const JOB_DEFAULT_LIMIT = 50;
const JOB_MAX_LIMIT = 200;

function istAddDays(iso, n) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function prettyDate(iso) {
  const [y, m, d] = String(iso || '').slice(0, 10).split('-').map(Number);
  return `${d} ${MONTH_NAMES[m - 1]} ${y}`;
}

function jobAlreadySent(tenantId, jobRef) {
  return (db.whatsappMessages || []).some((m) =>
    String(m.tenantId) === String(tenantId) && m.jobRef === jobRef && SENT_LIKE.has(String(m.status || '').toLowerCase())
  );
}

function reminderText(kind, patient, clinic, record) {
  const firstName = String(patient.name || 'there').split(' ')[0];
  if (kind === 'appointment') {
    const when = `${prettyDate(record.date)}${record.time ? ` at ${record.time}` : ''}`;
    return `Hi ${firstName}, a reminder from ${clinic}: your appointment is on ${when}. Reply here or call the clinic to reschedule.`;
  }
  return `Hi ${firstName}, ${clinic} here. You're due for: ${record.type}. Reply here or call the clinic to book a time that suits you.`;
}

async function runReminderJob({ type = 'all', dryRun = false, days = JOB_DEFAULT_DAYS, limit = JOB_DEFAULT_LIMIT, tenantIds = [] }) {
  const today = istToday();
  const until = istAddDays(today, days);
  const results = [];
  const totals = { planned: 0, sent: 0, skipped: 0, failed: 0 };
  const reasons = {};
  const skippedTenants = [];
  let seen = 0;

  for (const tenantId of tenantIds) {
    const tenant = db.tenants.find((t) => String(t.id) === String(tenantId));
    if (!tenant) continue;
    if (String(tenant.status || '').toLowerCase() === 'suspended') {
      skippedTenants.push({ id: tenant.id, name: tenant.name, reason: 'suspended' });
      continue;
    }
    const clinic = tenantSettings(tenantId).clinicName || tenant.name;
    const candidates = [];
    if (type !== 'recall-sends') {
      sc(db.appointments, tenantId)
        .filter((a) => isIsoDate(a.date) && a.date >= today && a.date <= until
          && !INACTIVE_APPT.has(String(a.status || '').toLowerCase()))
        .sort((a, b) => String(a.date + a.time).localeCompare(String(b.date + b.time)))
        .forEach((a) => candidates.push({ kind: 'appointment', record: a }));
    }
    if (type !== 'appointment-reminders') {
      sc(db.recall || [], tenantId)
        .filter((r) => String(r.status || '').toLowerCase() !== 'sent' && isIsoDate(r.dueDate) && r.dueDate <= today)
        .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
        .forEach((r) => candidates.push({ kind: 'recall', record: r }));
    }

    for (const { kind, record } of candidates) {
      if (seen >= limit) break;
      seen += 1;
      const patient = sc(db.patients, tenantId).find((p) => String(p.id) === String(record.patientId));
      const base = {
        tenantId, kind, clinic,
        appointmentId: kind === 'appointment' ? record.id : undefined,
        recallId: kind === 'recall' ? record.id : undefined,
        patientId: patient?.id ?? record.patientId ?? null,
        patientName: patient?.name || 'Unknown',
        phone: patient?.phone || null,
        channel: kind === 'recall' ? String(record.channel || 'WhatsApp') : 'WhatsApp'
      };
      if (!patient) {
        totals.skipped += 1;
        reasons['patient-not-found'] = (reasons['patient-not-found'] || 0) + 1;
        results.push({ ...base, outcome: 'skipped', reason: 'patient-not-found' });
        continue;
      }
      // SMS recalls stay visible in the report (operators can send them by hand
      // once the SMS gateway lands in Phase 10) but are never sent from here.
      if (kind === 'recall' && base.channel.toLowerCase() !== 'whatsapp') {
        totals.skipped += 1;
        reasons['sms-channel-not-supported'] = (reasons['sms-channel-not-supported'] || 0) + 1;
        results.push({ ...base, outcome: 'skipped', reason: 'sms-channel-not-supported' });
        continue;
      }
      const jobRef = kind === 'appointment' ? `appt-reminder-${record.id}` : `recall-send-${record.id}`;
      if (jobAlreadySent(tenantId, jobRef)) {
        totals.skipped += 1;
        reasons['already-sent'] = (reasons['already-sent'] || 0) + 1;
        results.push({ ...base, outcome: 'skipped', reason: 'already-sent' });
        continue;
      }
      const category = kind === 'appointment' ? 'utility' : 'marketing';
      const text = reminderText(kind, patient, clinic, record);
      const outcome = await deliverWhatsApp({
        tenantId, patient, phone: base.phone, category, jobRef, dryRun,
        payload: { messaging_product: 'whatsapp', type: 'text', text: { preview_url: false, body: text } }
      });
      if (outcome.ok && outcome.dryRun) {
        totals.planned += 1;
        results.push({ ...base, category, jobRef, text, outcome: 'planned' });
      } else if (outcome.ok) {
        totals.sent += 1;
        if (kind === 'recall') { record.status = 'Sent'; record.sentAt = today; record.messageId = outcome.message.id; }
        results.push({ ...base, category, jobRef, text, outcome: 'sent', messageId: outcome.message.id });
      } else if (outcome.skipped) {
        totals.skipped += 1;
        reasons[outcome.reason] = (reasons[outcome.reason] || 0) + 1;
        results.push({ ...base, category, jobRef, text, outcome: 'skipped', reason: outcome.reason });
      } else {
        totals.failed += 1;
        results.push({ ...base, category, jobRef, text, outcome: 'failed', error: outcome.error });
      }
    }
  }
  if (!dryRun) save();
  return {
    ok: true,
    job: { type, dryRun, days, limit, ranOn: today, window: type === 'recall-sends' ? null : { from: today, to: until } },
    tenants: tenantIds,
    skippedTenants,
    totals: { ...totals, processed: seen },
    reasons,
    results
  };
}

router.post('/jobs/run', async (req, res) => {
  // Mass sends are admin-only for staff-triggered runs; the scheduler uses CRON_SECRET.
  const cronOk = process.env.CRON_SECRET && req.headers['x-cron-secret'] === process.env.CRON_SECRET;
  if (!cronOk) {
    const s = requireRole(req, ['admin']);
    if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  }
  const { type = 'all', dryRun = false, days = JOB_DEFAULT_DAYS, limit = JOB_DEFAULT_LIMIT } = req.body || {};
  if (!JOB_TYPES.has(type)) {
    return res.status(400).json({ error: "Unknown job type. Use 'appointment-reminders', 'recall-sends', 'automations' or 'all'." });
  }
  if (typeof dryRun !== 'boolean') return res.status(400).json({ error: 'dryRun must be true or false.' });
  if (!Number.isInteger(days) || days < 0 || days > JOB_MAX_DAYS) {
    return res.status(400).json({ error: `days must be an integer between 0 and ${JOB_MAX_DAYS}.` });
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > JOB_MAX_LIMIT) {
    return res.status(400).json({ error: `limit must be an integer between 1 and ${JOB_MAX_LIMIT}.` });
  }
  // Scheduler auth: constant-time compared shared secret. Unset CRON_SECRET
  // (the default) disables this path entirely — then only staff can run jobs.
  const cronSecret = process.env.CRON_SECRET;
  const cronHeader = req.headers['x-cron-secret'];
  let tenantIds = null;
  if (cronSecret && typeof cronHeader === 'string' && cronHeader.length === cronSecret.length) {
    if (crypto.timingSafeEqual(Buffer.from(cronHeader), Buffer.from(cronSecret))) {
      tenantIds = db.tenants.map((t) => t.id);
    }
  }
  if (tenantIds === null) {
    const s = staff(req);
    if (!s) return res.status(401).json({ error: 'Please sign in.' });
    const t = tid(req);
    tenantIds = t === null ? db.tenants.map((x) => x.id) : [t];
  }
  try {
    if (type === 'automations') return res.json(await runAutomations({ dryRun, limit, tenantIds }));
    res.json(await runReminderJob({ type, dryRun, days, limit, tenantIds }));
  } catch (e) {
    console.error('[jobs/run] failed:', String(e.message || e).slice(0, 200));
    return res.status(500).json({ error: 'The reminder job failed to complete. No further messages were sent.' });
  }
});


// ---- Public legal/data-rights requests ----
router.post('/privacy/requests', (req, res) => {
  if (publicRateLimited(req, 'privacy-request', 8)) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  const { name, email, phone, type, details } = req.body || {};
  const allowed = new Set(['access', 'correction', 'withdraw-consent', 'deletion', 'grievance']);
  if (!name || !email || !allowed.has(type)) return res.status(400).json({ error: 'Name, email and a valid request type are required.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email))) return res.status(400).json({ error: 'Enter a valid email address.' });
  const item = {
    id: nextId(), created_date: new Date().toISOString(), tenantId: PUBLIC_TENANT,
    name: String(name).trim().slice(0, 120), email: String(email).trim().toLowerCase().slice(0, 160),
    phone: String(phone || '').replace(/[^0-9+ -]/g, '').slice(0, 30), type,
    details: String(details || '').trim().slice(0, 2000), status: 'Open', assignedTo: null, resolution: '', resolvedAt: null
  };
  db.legalRequests.push(item); save();
  res.status(201).json({ ok: true, requestId: item.id, message: 'Your request has been recorded. The clinic will verify your identity before taking action.' });
});

// ---- EMI / staged payments (research/10 #11, research/21 C3) ----
// Schedule only — no interest/charge claim is made by the system. The clinic
// decides its own terms; the schedule simply splits the invoice amount.
const EMI_MONTHS_ALLOWED = new Set([2, 3, 4, 6, 9, 12]);
function buildEmiSchedule(amount, months, startIso) {
  const total = Math.round(Number(amount) || 0);
  const base = Math.floor(total / months);
  const out = [];
  const [y, m, d] = String(startIso || istToday()).slice(0, 10).split('-').map(Number);
  for (let i = 0; i < months; i++) {
    const dt = new Date(Date.UTC(y, m - 1 + i, d));
    out.push({
      n: i + 1,
      dueDate: dt.toISOString().slice(0, 10),
      amount: i === months - 1 ? total - base * (months - 1) : base,
      status: 'Pending'
    });
  }
  return out;
}
// Admin appointment guard (audit A6): double-booking + past-date check on the
// generic appointments routes (public /bookings already had its own check).
function appointmentCheck(body, excludeId, tenantId, existing) {
  const date = body.date; const time = body.time;
  if (date !== undefined) {
    if (!isIsoDate(date)) return { status: 400, error: 'Invalid date. Use YYYY-MM-DD.' };
    // Editing an OLD appointment (mark Completed, add notes) must not fail on
    // its past date — only a changed date/time is validated against today.
    const dateChanged = !existing || existing.date !== date || existing.time !== time;
    if (dateChanged && date < istToday()) return { status: 400, error: 'Appointment date is in the past.' };
  }
  if (date && time) {
    const conflict = sc(db.appointments, tenantId).some((a) =>
      String(a.id) !== String(excludeId)
      && !isDeleted(a)
      && a.date === date && a.time === time
      && !INACTIVE_APPT.has(String(a.status || '').toLowerCase())
      && (a.dentistId == null || body.dentistId == null || String(a.dentistId) === String(body.dentistId)));
    if (conflict) return { status: 409, error: 'That dentist already has an appointment at this date and time.' };
  }
  return null;
}

// Sequential invoice numbering (audit A5): prefix from clinic billing profile,
// per-tenant counter so numbers never repeat after deletes.
function nextInvoiceNumber(tenantId) {
  const settings = tenantSettings(tenantId);
  const prefix = String((settings.billingProfile && settings.billingProfile.invoicePrefix) || 'INV').toUpperCase();
  db.invoiceCounters = db.invoiceCounters || {};
  const key = String(tenantId || PUBLIC_TENANT);
  const existingMax = sc(db.invoices, tenantId).reduce((m, inv) => {
    const mm = String(inv.number || '').match(/-(\d+)$/);
    return mm ? Math.max(m, parseInt(mm[1], 10)) : m;
  }, 0);
  const next = Math.max(db.invoiceCounters[key] || 0, existingMax) + 1;
  db.invoiceCounters[key] = next;
  return `${prefix}-${istToday().slice(0, 4)}-${String(next).padStart(3, '0')}`;
}

// GST fields (audit A5): taxRate from body or clinic billing default (0–28%),
// taxAmount + totalAmount computed server-side. amount stays the subtotal.
function applyInvoiceTax(body, tenantId, existing) {
  const settings = tenantSettings(tenantId);
  const amount = body.amount !== undefined ? Number(body.amount) : (existing ? Number(existing.amount) : undefined);
  if (amount === undefined) return null;
  if (!Number.isFinite(amount) || amount < 0) return 'Invalid invoice amount.';
  let rate = body.taxRate !== undefined ? Number(body.taxRate)
    : (existing && existing.taxRate !== undefined ? Number(existing.taxRate)
    : Number((settings.billingProfile && settings.billingProfile.defaultTaxRate) || 0));
  if (!Number.isFinite(rate) || rate < 0 || rate > 28) return 'GST rate must be between 0 and 28.';
  body.amount = amount;
  body.taxRate = rate;
  body.taxAmount = Math.round(amount * rate) / 100;
  body.totalAmount = Math.round((amount + body.taxAmount) * 100) / 100;
  if (settings.billingProfile && settings.billingProfile.gstin) body.gstin = settings.billingProfile.gstin;
  return null;
}

function applyInvoicePlan(body) {
  // Returns an error string or null; mutates body to attach the EMI schedule.
  if (body.paymentPlan === undefined) return null;
  if (!['Full', 'EMI'].includes(body.paymentPlan)) return 'Invalid payment plan. Use Full or EMI.';
  if (body.paymentPlan === 'EMI') {
    const months = Number(body.emiMonths);
    if (!EMI_MONTHS_ALLOWED.has(months)) return 'EMI months must be one of 2, 3, 4, 6, 9, 12.';
    body.emiMonths = months;
    const emiBase = body.totalAmount !== undefined ? body.totalAmount : body.amount;
    if (emiBase !== undefined) body.emiSchedule = buildEmiSchedule(emiBase, months, body.date);
  } else {
    body.emiMonths = null;
    body.emiSchedule = [];
  }
  return null;
}

// ---- Blog (SEO/GEO/AEO articles — draft-first, admin publishes, never auto) ----
// Mirrors client/src/lib/api-demo.js validateBlogPost().
const BLOG_BANNED_RE = /(discount|coupon|%\s*off|guarantee|painless|100%|best dentist|cheapest)/i;
const BLOG_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function blogSlugify(title) {
  return String(title || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

function validateBlogPost(req, clean, existingId) {
  const title = String(clean.title || '').trim().slice(0, 160);
  if (!title) return 'Blog: title is required.';
  clean.title = title;
  let slug = String(clean.slug || '').trim().toLowerCase();
  if (!slug) slug = blogSlugify(title);
  if (!BLOG_SLUG_RE.test(slug)) return 'Blog: slug must be lowercase letters, numbers and hyphens.';
  clean.slug = slug;
  clean.excerpt = String(clean.excerpt || '').slice(0, 400);
  clean.body = String(clean.body || '').slice(0, 20000);
  if (!clean.body.trim()) return 'Blog: article body is required.';
  clean.author = String(clean.author || 'Clinic Team').slice(0, 80);
  clean.serviceName = String(clean.serviceName || '').slice(0, 120);
  clean.tags = Array.isArray(clean.tags) ? clean.tags.map((t) => String(t).slice(0, 40)).filter(Boolean).slice(0, 8) : [];
  if (clean.status !== undefined && !['draft', 'published'].includes(clean.status)) return 'Blog: status must be draft or published.';
  if (BLOG_BANNED_RE.test(`${clean.title} ${clean.excerpt} ${clean.body}`)) {
    return 'Blog: discount/coupon/% off/guarantee/painless/100%/best/cheapest claims are banned in articles (advertising rules).';
  }
  const t = tid(req) ?? PUBLIC_TENANT;
  const dup = sc(db.blogPosts, t).some((p) => p.slug === slug && String(p.id) !== String(existingId || ''));
  if (dup) return 'Blog: this slug is already used by another article.';
  return null;
}

// Public blog article by slug — published only, tenant 1 (before generic CRUD)
router.get('/blogPosts/:slug', (req, res) => {
  const s = staff(req);
  if (s) {
    const item = sc(db.blogPosts, tid(req)).find((p) => String(p.id) === req.params.slug || p.slug === req.params.slug);
    if (!item) return res.status(404).json({ error: 'Not found' });
    return res.json(item);
  }
  const post = sc(db.blogPosts, PUBLIC_TENANT).find((p) => p.slug === req.params.slug && p.status === 'published');
  if (!post) return res.status(404).json({ error: 'Article not found.' });
  res.json(post);
});

// ---- Generic CRUD (tenant-scoped) ----
TABLES.forEach((t) => {
  router.get('/' + t, (req, res) => {
    const s = staff(req);
    if (!s) {
      // Unauthenticated: only the public read-view of tenant 1 is exposed.
      if (t === 'reviews') return res.json(sc(db.reviews, PUBLIC_TENANT).filter((r) => r.status === 'published'));
      if (t === 'blogPosts') return res.json(sc(db.blogPosts, PUBLIC_TENANT).filter((p) => p.status === 'published').sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))));
      if (PUBLIC_TABLES.has(t)) return res.json(sc(db[t], PUBLIC_TENANT));
      return res.status(401).json({ error: 'Please sign in.' });
    }
    if (SUPER_TABLES.has(t) && s.staff.role !== 'super') {
      return res.status(403).json({ error: 'Agency owner access only.' });
    }
    if (COMPLIANCE_TABLES.has(t) && !['admin', 'super'].includes(s.staff.role)) {
      return res.status(403).json({ error: 'Clinic administrator access only.' });
    }
    const rg = roleGateError(t, 'read', s.staff.role);
    if (rg) return res.status(rg.status).json({ error: rg.error });
    if (t === 'staff') return res.json(sc(db.staff, tid(req)).map(stripSecrets));
    if (t === 'tenants') return res.json(db.tenants.map(safeTenant));
    const includeDeleted = req.query.includeDeleted === '1' && ['admin', 'super'].includes(s.staff.role);
    let rows = sc(db[t], tid(req), includeDeleted);
    if (t === 'xrayImages' && req.query.patientId) {
      rows = rows.filter((x) => String(x.patientId) === String(req.query.patientId));
    }
    res.json(t === 'auditLogs' ? rows.slice(-300).reverse() : rows);
  });

  // Single-record GET (parity with demo api-demo.js parts.length===2;
  // Patient Profile page needs /patients/:id — big-rounds 2026-11-30).
  // NOTE: /blogPosts/:slug is registered earlier and still wins for blogPosts.
  router.get('/' + t + '/:id', (req, res) => {
    const s = staff(req);
    if (!s) return res.status(401).json({ error: 'Please sign in.' });
    if (SUPER_TABLES.has(t) && s.staff.role !== 'super') {
      return res.status(403).json({ error: 'Agency owner access only.' });
    }
    if (COMPLIANCE_TABLES.has(t) && !['admin', 'super'].includes(s.staff.role)) {
      return res.status(403).json({ error: 'Clinic administrator access only.' });
    }
    const rg = roleGateError(t, 'read', s.staff.role);
    if (rg) return res.status(rg.status).json({ error: rg.error });
    const includeDeleted = req.query.includeDeleted === '1' && ['admin', 'super'].includes(s.staff.role);
    const item = sc(db[t], tid(req), includeDeleted).find((x) => String(x.id) === req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });
    res.json(t === 'staff' ? stripSecrets(item) : (t === 'tenants' ? safeTenant(item) : item));
  });

  router.post('/' + t, (req, res) => {
    const s = staff(req);
    if (!s) return res.status(401).json({ error: 'Please sign in.' });
    if (SUPER_TABLES.has(t) && s.staff.role !== 'super') {
      return res.status(403).json({ error: 'Agency owner access only.' });
    }
    if (COMPLIANCE_TABLES.has(t) && !['admin', 'super'].includes(s.staff.role)) {
      return res.status(403).json({ error: 'Clinic administrator access only.' });
    }
    if (TENANT_TABLES.has(t) && tid(req) === null) {
      return res.status(400).json({ error: 'Pick a clinic first.' });
    }
    const rgPost = roleGateError(t, 'write', s.staff.role);
    if (rgPost) return res.status(rgPost.status).json({ error: rgPost.error });
    let body = sanitizeBody(req.body, { allowTenantId: s.staff.role === 'super' });
    if (t === 'staff') body = prepareStaffBody(body);
    const sgErr = statusGuardError(t, null, body, s.staff.role) || moneyGuardError(t, body)
      || (t === 'xrayImages' ? xrayGuardError(body, tid(req), null) : null)
      || (t === 'dentists' ? shareGuardError(body) : null);
    if (sgErr) return res.status(sgErr.status).json({ error: sgErr.error });
    if (t === 'socialPosts') normalizeSocialStatus(body);
    if (t === 'automations') {
      if (bot.isBannedRule(body)) return res.status(400).json({ error: 'Discount/coupon/offer automation rules are banned (NDC/NMC) and cannot be created.' });
      if (body.key !== undefined && !bot.AUTOMATION_RULES[body.key]) return res.status(400).json({ error: 'Unknown automation key. Use a registered rule key.' });
    }
    // Basic sanity validation for money-bearing fields.
    if (t === 'invoices' && body.amount !== undefined) {
      const amt = Number(body.amount);
      if (!Number.isFinite(amt) || amt < 0) return res.status(400).json({ error: 'Invalid invoice amount.' });
      body.amount = amt;
    }
    if (t === 'invoices') {
      const planErr = applyInvoicePlan(body);
      if (planErr) return res.status(400).json({ error: planErr });
    }
    if (t === 'expenses' && body.amount !== undefined) {
      const amt = Number(body.amount);
      if (!Number.isFinite(amt) || amt < 0) return res.status(400).json({ error: 'Invalid expense amount.' });
      body.amount = amt;
    }
    if (t === 'blogPosts') {
      const bErr = validateBlogPost(req, body, null);
      if (bErr) return res.status(400).json({ error: bErr });
      body.status = body.status || 'draft';
      body.publishedAt = body.status === 'published' ? new Date().toISOString() : null;
      body.createdAt = new Date().toISOString();
      body.updatedAt = body.createdAt;
    }
    if (t === 'patients' && body.phone !== undefined && body.phone !== '') {
      const np = normalizePhone(body.phone);
      if (!np) return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
      body.phone = np;
    }
    if (t === 'appointments') {
      const aErr = appointmentCheck(body, null, tid(req));
      if (aErr) return res.status(aErr.status).json({ error: aErr.error });
    }
    if (t === 'invoices') {
      if (body.amount === undefined || body.amount === null || body.amount === '') {
        return res.status(400).json({ error: 'Invoice amount is required.' });
      }
      const tErr = applyInvoiceTax(body, tid(req), null);
      if (tErr) return res.status(400).json({ error: tErr });
      body.number = nextInvoiceNumber(tid(req)); // server-issued only, never client-chosen
    }
    const stamp = TENANT_TABLES.has(t) ? { tenantId: tid(req) || PUBLIC_TENANT } : {};
    const item = { id: nextId(), created_date: new Date().toISOString(), ...stamp, ...body };
    db[t].push(item);
    logAudit(s, 'create', t, item.id, `${t} #${item.id} created`);
    save();
    res.json(t === 'staff' ? stripSecrets(item) : item);
  });

  router.put('/' + t + '/:id', (req, res) => {
    const s = staff(req);
    if (!s) return res.status(401).json({ error: 'Please sign in.' });
    if (SUPER_TABLES.has(t) && s.staff.role !== 'super') {
      return res.status(403).json({ error: 'Agency owner access only.' });
    }
    if (COMPLIANCE_TABLES.has(t) && !['admin', 'super'].includes(s.staff.role)) {
      return res.status(403).json({ error: 'Clinic administrator access only.' });
    }
    const arr = t === 'tenants' ? db.tenants : db[t];
    const i = arr.findIndex((x) => String(x.id) === req.params.id);
    if (i < 0) return res.status(404).json({ error: 'Not found' });
    const active = tid(req);
    // Records with no tenantId are treated as PUBLIC_TENANT (see sc()).
    if (t !== 'tenants' && active !== null && String(arr[i].tenantId || PUBLIC_TENANT) !== String(active)) {
      return res.status(403).json({ error: 'This record belongs to another clinic.' });
    }
    const rgPut = roleGateError(t, 'write', s.staff.role);
    if (rgPut) return res.status(rgPut.status).json({ error: rgPut.error });
    let body = sanitizeBody(req.body, { allowTenantId: s.staff.role === 'super' });
    if (t === 'staff') body = prepareStaffBody(body);
    const sgErr = statusGuardError(t, arr[i], body, s.staff.role) || moneyGuardError(t, body)
      || (t === 'xrayImages' ? xrayGuardError(body, tid(req), arr[i]) : null)
      || (t === 'dentists' ? shareGuardError(body) : null);
    if (sgErr) return res.status(sgErr.status).json({ error: sgErr.error });
    if (t === 'socialPosts') normalizeSocialStatus(body);
    if (t === 'automations' && bot.isBannedRule({ ...arr[i], ...body })) {
      return res.status(400).json({ error: 'Discount/coupon/offer automation rules are banned (NDC/NMC) and cannot be saved.' });
    }
    if (t === 'invoices' && body.amount !== undefined) {
      const amt = Number(body.amount);
      if (!Number.isFinite(amt) || amt < 0) return res.status(400).json({ error: 'Invalid invoice amount.' });
      body.amount = amt;
    }
    if (t === 'invoices') {
      const planErr = applyInvoicePlan(body);
      if (planErr) return res.status(400).json({ error: planErr });
    }
    if (t === 'expenses' && body.amount !== undefined) {
      const amt = Number(body.amount);
      if (!Number.isFinite(amt) || amt < 0) return res.status(400).json({ error: 'Invalid expense amount.' });
      body.amount = amt;
    }
    if (t === 'blogPosts') {
      const merged = { ...arr[i], ...body };
      const bErr = validateBlogPost(req, merged, arr[i].id);
      if (bErr) return res.status(400).json({ error: bErr });
      body.title = merged.title; body.slug = merged.slug; body.excerpt = merged.excerpt;
      body.body = merged.body; body.author = merged.author; body.serviceName = merged.serviceName; body.tags = merged.tags;
      if (body.status !== undefined) body.status = merged.status;
      if (merged.status === 'published' && !arr[i].publishedAt) body.publishedAt = new Date().toISOString();
      if (merged.status === 'draft') body.publishedAt = arr[i].publishedAt || null;
      body.updatedAt = new Date().toISOString();
    }
    if (t === 'patients' && body.phone !== undefined && body.phone !== '') {
      const np = normalizePhone(body.phone);
      if (!np) return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
      body.phone = np;
    }
    if (t === 'appointments') {
      const aErr = appointmentCheck({ ...arr[i], ...body }, arr[i].id, tid(req), arr[i]);
      if (aErr) return res.status(aErr.status).json({ error: aErr.error });
    }
    if (t === 'invoices' && (body.amount !== undefined || body.taxRate !== undefined)) {
      const tErr = applyInvoiceTax(body, tid(req), arr[i]);
      if (tErr) return res.status(400).json({ error: tErr });
    }
    arr[i] = { ...arr[i], ...body };
    logAudit(s, 'update', t, arr[i].id, `${t} #${arr[i].id} updated`);
    save();
    res.json(t === 'staff' ? stripSecrets(arr[i]) : (t === 'tenants' ? safeTenant(arr[i]) : arr[i]));
  });

  router.delete('/' + t + '/:id', (req, res) => {
    const s = staff(req);
    if (!s) return res.status(401).json({ error: 'Please sign in.' });
    if (SUPER_TABLES.has(t) && s.staff.role !== 'super') {
      return res.status(403).json({ error: 'Agency owner access only.' });
    }
    if (COMPLIANCE_TABLES.has(t) && !['admin', 'super'].includes(s.staff.role)) {
      return res.status(403).json({ error: 'Clinic administrator access only.' });
    }
    const arr = db[t];
    const i = arr.findIndex((x) => String(x.id) === req.params.id);
    if (i < 0) return res.status(404).json({ error: 'Not found' });
    const active = tid(req);
    if (t !== 'tenants' && active !== null && String(arr[i].tenantId || PUBLIC_TENANT) !== String(active)) {
      return res.status(403).json({ error: 'This record belongs to another clinic.' });
    }
    const rgDel = roleGateError(t, 'del', s.staff.role);
    if (rgDel) return res.status(rgDel.status).json({ error: rgDel.error });
    const dgErr = deleteGuardError(t, arr[i]);
    if (dgErr) return res.status(dgErr.status).json({ error: dgErr.error });
    if (SOFT_DELETE_TABLES.has(t)) {
      arr[i] = { ...arr[i], deletedAt: new Date().toISOString(), deletedBy: s.staff.name || s.staff.id };
      logAudit(s, 'soft-delete', t, arr[i].id, `${t} #${arr[i].id} soft-deleted`);
      save();
      return res.json({ ok: true, softDeleted: true });
    }
    const removedId = arr[i].id;
    arr.splice(i, 1);
    logAudit(s, 'delete', t, removedId, `${t} #${removedId} deleted`);
    save();
    res.json({ ok: true });
  });
});

// ---- Settings ----
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GST_STATE_RE = /^(0[1-9]|[1-2][0-9]|3[0-8]|97)$/;

function validateLegalProfile(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'legalProfile must be an object.' };
  const out = {};
  for (const key of ['privacyNoticeVersion', 'termsVersion', 'policyEffectiveDate', 'grievanceOfficerName', 'grievanceEmail', 'grievancePhone', 'privacyNoticeUrl', 'termsUrl']) {
    if (input[key] !== undefined) out[key] = String(input[key]).trim().slice(0, 300);
  }
  for (const key of ['patientRecordRetentionYears', 'invoiceRetentionYears', 'messageRetentionDays', 'securityLogRetentionDays']) {
    if (input[key] !== undefined && input[key] !== '') {
      const value = Number(input[key]);
      const minimum = key === 'securityLogRetentionDays' ? 180 : 1;
      if (!Number.isInteger(value) || value < minimum || value > 36500) return { error: `${key} must be an integer between ${minimum} and 36500.` };
      out[key] = value;
    }
  }
  return { value: out };
}

function validateBillingProfile(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { error: 'billingProfile must be an object.' };
  }
  const out = {};
  const textFields = ['legalName', 'tradeName', 'registeredAddress', 'state', 'stateCode', 'placeOfSupplyState', 'invoicePrefix', 'invoiceNotes', 'supportEmail', 'supportPhone'];
  for (const key of textFields) {
    if (input[key] !== undefined) out[key] = String(input[key]).trim().slice(0, 300);
  }
  out.gstRegistered = input.gstRegistered === true;
  out.gstin = String(input.gstin || '').trim().toUpperCase();
  if (out.gstRegistered && !out.gstin) return { error: 'GSTIN is required when GST registration is enabled.' };
  if (out.gstin && !GSTIN_RE.test(out.gstin)) return { error: 'Invalid GSTIN format.' };
  if (out.stateCode && !GST_STATE_RE.test(out.stateCode)) return { error: 'Invalid GST state code.' };
  if (out.invoicePrefix && !/^[A-Z0-9-]{1,12}$/i.test(out.invoicePrefix)) return { error: 'Invoice prefix must use letters, numbers or hyphens only.' };
  if (input.defaultTaxRate !== undefined && input.defaultTaxRate !== '') {
    const rate = Number(input.defaultTaxRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { error: 'Default tax rate must be between 0 and 100.' };
    out.defaultTaxRate = rate;
  } else out.defaultTaxRate = 0;
  return { value: out };
}

router.get('/settings/mine', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  res.json(tenantSettings(tid(req) ?? 1));
});

// /settings is ALWAYS the public website (PUBLIC_TENANT) — staff sessions must
// not change what the public site shows. Staff pages use /settings/mine.
// Public settings: allowlisted view only — never leak monthly actuals, goals,
// GSTIN/billing or legal profiles to unauthenticated visitors.
function publicSettingsView(st) {
  if (!st) return {};
  const keep = ['clinicName', 'tagline', 'phone', 'email', 'address', 'city', 'hours', 'timings',
    'services', 'faqs', 'heroTitle', 'heroSubtitle', 'heroImage', 'aboutText', 'offersText',
    'announcement', 'logoIcon', 'logoText1', 'logoText2', 'brandColor', 'brandTheme',
    'dentistPhoto', 'galleryImages', 'bookingTimings', 'socialLinks', 'mapUrl', 'whatsappNumber',
    'emergencyPhone', 'closedDays', 'slotMinutes', '_version'];
  const out = {};
  for (const k of keep) if (st[k] !== undefined) out[k] = st[k];
  return out;
}
router.get('/settings', (req, res) => res.json(publicSettingsView(tenantSettings(PUBLIC_TENANT))));
router.put('/settings', (req, res) => {
  const s = requireRole(req, ['admin']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  if (t === null || t === undefined) return res.status(400).json({ error: 'Pick a clinic first.' });
  const patch = { ...(req.body || {}) };
  if (patch.billingProfile !== undefined) {
    const billing = validateBillingProfile(patch.billingProfile);
    if (billing.error) return res.status(400).json({ error: billing.error });
    patch.billingProfile = billing.value;
  }
  if (patch.legalProfile !== undefined) {
    const legal = validateLegalProfile(patch.legalProfile);
    if (legal.error) return res.status(400).json({ error: legal.error });
    patch.legalProfile = legal.value;
  }
  const patchCheck = validateSettingsPatch(patch);
  if (patchCheck.error) return res.status(400).json({ error: patchCheck.error });
  // Optimistic version check (audit A11): two editors (Settings/WebsiteMgr)
  // must not silently overwrite each other.
  const currentSettings = tenantSettings(t);
  if (patch._version !== undefined && Number(patch._version) !== Number(currentSettings._version || 0)) {
    return res.status(409).json({ error: 'Settings were changed by someone else just now. Please reload and try again.' });
  }
  patch._version = Number(currentSettings._version || 0) + 1;
  if (String(t) === '1') {
    db.settings = { ...db.settings, ...patch };
  } else {
    const tn = db.tenants.find((x) => String(x.id) === String(t));
    if (!tn) return res.status(404).json({ error: 'Clinic not found.' });
    tn.settings = { ...(tn.settings || db.settings), ...patch };
  }
  logAudit(s, 'settings.update', 'settings', t, 'Clinic settings updated');
  save();
  res.json(tenantSettings(t));
});

// ---- Dashboard ----
router.get('/dashboard', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  const S = (arr) => sc(arr, t);
  const today = istToday();
  const month = today.slice(0, 7);
  const pName = (id) => { const p = S(db.patients).find((x) => x.id === Number(id)); return p ? p.name : 'Unknown'; };
  const dName = (id) => { const d = S(db.dentists).find((x) => x.id === Number(id)); return d ? d.name : '—'; };

  const appointmentsToday = S(db.appointments)
    .filter((a) => a.date === today)
    .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
    .map((a) => ({ ...a, patientName: pName(a.patientId), dentistName: dName(a.dentistId) }));

  const isPaid = (i) => String(i.status || '').toLowerCase() === 'paid';
  const invTotal = (i) => Number(i.totalAmount ?? i.amount ?? 0);
  const revenueThisMonth = S(db.invoices)
    .filter((i) => isPaid(i) && String(i.date || '').startsWith(month))
    .reduce((s2, i) => s2 + invTotal(i), 0);

  const pendingInvoices = S(db.invoices).filter((i) => String(i.status || '').toLowerCase() === 'pending');
  const pendingInvoicesAmount = pendingInvoices.reduce((s2, i) => s2 + invTotal(i), 0);

  const dailySummary = {
    date: today,
    revenueToday: S(db.invoices)
      .filter((i) => isPaid(i) && i.date === today)
      .reduce((s2, i) => s2 + invTotal(i), 0),
    completedVisits: appointmentsToday.filter((a) => a.status === 'Completed').length,
    appointmentsToday: appointmentsToday.length
  };

  // Goals progress is computed from real records this month — manual counters
  // in settings.monthly are NO LONGER added (they double-counted and could
  // show progress no patient/invoice record backs).
  const inMonth = (d) => String(d || '').startsWith(month);
  const goals = [
    { key: 'revenue', label: 'Revenue', current: revenueThisMonth, target: (tenantSettings(t).goals || {}).revenue, unit: '₹' },
    { key: 'newPatients', label: 'New Patients', current: S(db.patients).filter((x) => inMonth(String(x.created_date || x.createdAt || '').slice(0, 10))).length, target: (tenantSettings(t).goals || {}).newPatients, unit: '' },
    { key: 'treatments', label: 'Treatments Completed', current: S(db.appointments).filter((x) => x.status === 'Completed' && inMonth(x.date)).length, target: (tenantSettings(t).goals || {}).treatments, unit: '' },
    { key: 'reviews', label: 'Reviews Collected', current: S(db.reviews).filter((x) => String(x.status || '').toLowerCase() === 'published' && inMonth(String(x.created_date || x.createdAt || '').slice(0, 10))).length, target: (tenantSettings(t).goals || {}).reviews, unit: '' }
  ];

  // Last 6 calendar months keyed properly (no 30-day-step month skipping).
  const trend = {};
  lastMonths(6).forEach((m) => { trend[m.key] = 0; });
  S(db.invoices)
    .filter((i) => isPaid(i))
    .forEach((i) => {
      const k = String(i.date || '').slice(0, 7);
      if (trend[k] !== undefined) trend[k] += i.amount || 0;
    });
  const revenueTrend = lastMonths(6).map((m) => ({ month: m.label, total: trend[m.key] }));

  const weekAgo = istDaysAgo(7); // IST-consistent with the rest of the file
  const newLeads = S(db.leads).filter((l) => (l.created_date || '') >= weekAgo);
  const converted = S(db.leads).filter((l) => l.status === 'Converted').length;

  res.json({
    today,
    appointmentsToday,
    todayCount: appointmentsToday.length,
    revenueThisMonth,
    activePatients: S(db.patients).filter((p) => p.status === 'Active').length,
    totalPatients: S(db.patients).length,
    pendingInvoicesCount: pendingInvoices.length,
    pendingInvoicesAmount,
    dailySummary,
    goals,
    tasks: S(db.tasks).filter((ta) => ta.status === 'pending'),
    leadPipeline: {
      newThisWeek: newLeads.length,
      conversionRate: S(db.leads).length ? Math.round((converted / S(db.leads).length) * 100) : 0,
      top: [...S(db.leads)].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 3)
    },
    revenueTrend,
    recentPatients: [...S(db.patients)]
      .sort((a, b) => String(b.lastVisit || '').localeCompare(String(a.lastVisit || '')))
      .slice(0, 5),
    pendingTreatmentPlans: S(db.treatmentPlans)
      .filter((tp) => tp.status !== 'Completed')
      .map((tp) => ({ ...tp, patientName: pName(tp.patientId) })),
    lowStock: S(db.inventory).filter((i) => i.quantity <= i.minStock)
  });
});

// ---- Clinic audit / analyze (owner numbers from real records) ----
router.get('/audit', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  if (!['admin', 'super'].includes(s.staff.role)) return res.status(403).json({ error: 'Clinic administrator access only.' });
  res.json(getAudit(tid(req)));
});

// ---- Consultant payouts (per-dentist monthly collection × share%) ----
router.get('/payouts', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  if (!['admin', 'super'].includes(s.staff.role)) return res.status(403).json({ error: 'Clinic administrator access only.' });
  res.json(getPayouts(tid(req), req.query.month));
});

// ---- Tooth chart ----
function isValidTooth(n) {
  // FDI numbering: permanent quadrants 1-4, deciduous 5-8, tooth 1-8 per quadrant.
  const q = Math.floor(n / 10); const u = n % 10;
  return Number.isInteger(n) && q >= 1 && q <= 8 && u >= 1 && u <= 8;
}

// Tooth chart is PER PATIENT (audit A1): every state row carries patientId.
// Legacy global rows (no patientId) are ignored by reads — they belonged to no
// patient and showing them for everyone was the bug.
router.get('/tooth-chart', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  if (!['admin', 'dentist', 'super'].includes(s.staff.role)) return res.status(403).json({ error: 'Dentist or clinic admin access only.' });
  const patientId = req.query.patientId;
  if (!patientId) return res.status(400).json({ error: 'patientId is required — the tooth chart is per patient.' });
  const patient = sc(db.patients, tid(req)).find((p) => String(p.id) === String(patientId) && !isDeleted(p));
  if (!patient) return res.status(404).json({ error: 'Patient not found.' });
  res.json(sc(db.toothChartStates || [], tid(req)).filter((t) => String(t.patientId) === String(patientId)));
});

router.put('/tooth-chart/:tooth', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  if (!['admin', 'dentist', 'super'].includes(s.staff.role)) return res.status(403).json({ error: 'Dentist or clinic admin access only.' });
  const tooth = Number(req.params.tooth);
  const state = (req.body || {}).state;
  const patientId = (req.body || {}).patientId;
  if (!isValidTooth(tooth)) return res.status(400).json({ error: 'Invalid tooth number.' });
  if (!TOOTH_STATES.has(state)) return res.status(400).json({ error: 'Invalid tooth state.' });
  if (!patientId) return res.status(400).json({ error: 'patientId is required — the tooth chart is per patient.' });
  const patient = sc(db.patients, tid(req)).find((p) => String(p.id) === String(patientId) && !isDeleted(p));
  if (!patient) return res.status(404).json({ error: 'Patient not found.' });
  db.toothChartStates = db.toothChartStates || [];
  const scoped = sc(db.toothChartStates, tid(req));
  const existing = scoped.find((t) => t.tooth === tooth && String(t.patientId) === String(patientId));
  if (existing) existing.state = state;
  else db.toothChartStates.push({ tenantId: tid(req) || PUBLIC_TENANT, patientId: patient.id, tooth, state });
  logAudit(s, 'tooth-chart.update', 'toothChartStates', patient.id, `Tooth ${tooth} → ${state} for patient #${patient.id}`);
  save();
  res.json(sc(db.toothChartStates, tid(req)).filter((t) => String(t.patientId) === String(patientId)));
});

// ---- Public booking (always tenant 1 — the clinic that owns the website) ----
router.get('/slots', (req, res) => {
  const { date, dentistId } = req.query;
  if (!isIsoDate(date)) return res.status(400).json({ error: 'Invalid date. Use YYYY-MM-DD.' });
  const booked = sc(db.appointments, PUBLIC_TENANT)
    .filter((a) =>
      a.date === date
      && !INACTIVE_APPT.has(String(a.status || '').toLowerCase())
      && (!dentistId || String(a.dentistId) === String(dentistId) || a.dentistId == null))
    .map((a) => a.time);
  res.json(generateSlots(tenantSettings(PUBLIC_TENANT), date).map((t) => ({ time: t, available: !booked.includes(t) })));
});

router.post('/bookings', (req, res) => {
  if (publicRateLimited(req, 'booking', 30)) {
    return res.status(429).json({ error: 'Too many booking attempts. Please try again later.' });
  }
  const { service, dentistId, date, time, name, phone, email, notes, consentGiven, marketingConsentGiven, consentVersion } = req.body || {};
  if (!name || !phone || !date || !time || !service) {
    return res.status(400).json({ error: 'Missing required booking details.' });
  }
  if (consentGiven !== true || consentVersion !== BOOKING_CONSENT_VERSION) {
    return res.status(400).json({ error: 'Please accept the privacy notice to continue.' });
  }
  if (!isIsoDate(date)) return res.status(400).json({ error: 'Invalid date format. Use YYYY-MM-DD.' });
  if (date < istToday()) return res.status(400).json({ error: 'Please pick today or a future date.' });
  if (date === istToday()) {
    const nowTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    if (String(time) <= nowTime) return res.status(400).json({ error: 'That time has already passed today. Please pick a later slot.' });
  }
  if (isClinicClosedOn(tenantSettings(PUBLIC_TENANT), date)) return res.status(400).json({ error: 'The clinic is closed on that day. Please pick another date.' });
  if (!generateSlots(tenantSettings(PUBLIC_TENANT), date).includes(time)) return res.status(400).json({ error: 'Invalid time slot.' });
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
  let dentist = null;
  if (dentistId !== undefined && dentistId !== null && dentistId !== '') {
    dentist = sc(db.dentists, PUBLIC_TENANT).find((d) => String(d.id) === String(dentistId));
    if (!dentist) return res.status(400).json({ error: 'Selected dentist is not available.' });
  }
  // Conflict check on submit — the slot list is only advisory; without this,
  // two concurrent bookings (or a stale slot page) silently double-book a slot.
  if (!isSlotStillOpen(date, time, dentist ? dentist.id : null)) {
    return res.status(409).json({ error: 'That slot has just been booked. Please pick another time.' });
  }

  const pool = sc(db.patients, PUBLIC_TENANT);
  let patient = pool.find((p) => p.phone === normalizedPhone);
  const isNew = !patient;
  if (!patient) {
    patient = {
      id: nextId(), tenantId: PUBLIC_TENANT, name: String(name).slice(0, 80),
      phone: normalizedPhone, email: String(email || '').slice(0, 120),
      age: null, gender: '', lastVisit: date, status: 'Active', notes: String(notes || '').slice(0, 500)
    };
    db.patients.push(patient);
  }
  const appt = {
    id: nextId(), tenantId: PUBLIC_TENANT, patientId: patient.id,
    dentistId: dentist ? dentist.id : null,
    date, time, type: 'checkup', procedure: String(service).slice(0, 120),
    fee: String(service).split(' + ').reduce((sum, nm) => {
      const sv = (tenantSettings(PUBLIC_TENANT).services || []).find((x) => x.name === nm.trim());
      return sum + (sv ? Number(sv.price) || 0 : 0);
    }, 0),
    status: 'Scheduled'
  };
  db.appointments.push(appt);
  db.consentLogs = db.consentLogs || [];
  db.consentLogs.push({
    id: nextId(), tenantId: PUBLIC_TENANT, patientId: patient.id, appointmentId: appt.id,
    scope: 'service', consentType: 'booking_privacy_notice', purpose: 'Appointment booking and clinic communication',
    policyVersion: BOOKING_CONSENT_VERSION, source: 'public_booking',
    capturedAt: new Date().toISOString()
  });
  if (marketingConsentGiven === true) {
    db.consentLogs.push({
      id: nextId(), tenantId: PUBLIC_TENANT, patientId: patient.id, appointmentId: appt.id,
      scope: 'marketing', consentType: 'whatsapp_marketing', purpose: 'Optional appointment reminders, offers and checkup nudges',
      policyVersion: BOOKING_CONSENT_VERSION, source: 'public_booking',
      capturedAt: new Date().toISOString()
    });
  }
  save();
  res.json({
    appointment: { id: appt.id, date: appt.date, time: appt.time, status: appt.status },
    isNewPatient: isNew
  });
});

router.post('/reviews/public', (req, res) => {
  const { name, phone, rating, text } = req.body || {};
  if (publicRateLimited(req, 'review', 10)) {
    return res.status(429).json({ error: 'Too many reviews from this network. Please try again later.' });
  }
  if (!name || !rating || !text) {
    return res.status(400).json({ error: 'Name, rating and review text are required.' });
  }
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
  }
  const review = {
    id: nextId(), tenantId: PUBLIC_TENANT, name: String(name).slice(0, 80),
    phone: phone ? String(phone).slice(0, 15) : '', rating: r,
    text: String(text).slice(0, 2000), source: 'Website', status: 'pending',
    date: istToday(), response: '', created_date: new Date().toISOString()
  };
  db.reviews.push(review);
  save();
  res.json({ ok: true, reviewId: review.id });
});

// ---- Public contact form → Lead CRM (audit P1 fix, 2026-11-30) ----
// The contact form used to show "We will call you back" without recording
// anything. It now creates a real Lead CRM entry (tenant 1, the public
// website's clinic) so the enquiry is never lost.
router.post('/contact', (req, res) => {
  if (publicRateLimited(req, 'contact', 8)) {
    return res.status(429).json({ error: 'Too many messages from this network. Please try again later.' });
  }
  const { name, phone, message } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Please enter your name.' });
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
  const lead = {
    id: nextId(), tenantId: PUBLIC_TENANT,
    name: String(name).trim().slice(0, 80),
    phone: normalizedPhone,
    source: 'website-contact',
    score: 50,
    status: 'New',
    notes: String(message || '').trim().slice(0, 1000),
    created_date: new Date().toISOString()
  };
  db.leads.push(lead);
  save();
  res.status(201).json({ ok: true, leadId: lead.id, message: 'Message received. The clinic will contact you during working hours.' });
});

// ---- Patient portal (tenant 1) ----
// Portal auth is OTP-based: the phone number alone must never grant access to
// clinical records. See docs/OTP-AUTH.md for the design and the known blocker
// around real SMS delivery (DLT-registered template required in India).

// ---- Portal OTP machinery (in-memory, single instance) ----
const OTP_TTL_MS = Number(process.env.OTP_TTL_MS) || 5 * 60 * 1000;        // code lifetime
const OTP_RESEND_MS = Number(process.env.OTP_RESEND_MS) || 60 * 1000;      // min gap between sends per phone
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS) || 5;        // wrong entries per code
const OTP_REQUEST_LIMIT = Number(process.env.OTP_REQUEST_LIMIT) || 5;     // sends per phone per window
const OTP_IP_LIMIT = Number(process.env.OTP_IP_LIMIT) || 15;              // sends per IP per window
const OTP_VERIFY_IP_LIMIT = Number(process.env.OTP_VERIFY_IP_LIMIT) || 30; // verifies per IP per window
const OTP_WINDOW_MS = Number(process.env.OTP_WINDOW_MS) || 10 * 60 * 1000;

// The pepper is never written to disk: OTP records are in-memory only, so a
// per-process random fallback is safe (and OTPs die with the process anyway).
const OTP_PEPPER = process.env.OTP_PEPPER || crypto.randomBytes(32).toString('hex');

const PORTAL_OTPS = {};   // phone -> { codeHash, expiresAt, attempts, sentAt }
const OTP_REQUESTS = {}; // rate-limit counters: '<kind>:<key>' -> { count, windowStart }

function otpRateLimited(kind, key, limit) {
  const now = Date.now();
  const k = kind + ':' + key;
  const rec = OTP_REQUESTS[k];
  if (!rec || now - rec.windowStart > OTP_WINDOW_MS) {
    OTP_REQUESTS[k] = { count: 1, windowStart: now };
    return false;
  }
  rec.count += 1;
  return rec.count > limit;
}

function otpClearRates(phone, ip) {
  delete OTP_REQUESTS['phone:' + phone];
  delete OTP_REQUESTS['ip:' + ip];
}

function hashOtp(phone, code) {
  return crypto.createHash('sha256').update(code + ':' + phone + ':' + OTP_PEPPER).digest();
}

function otpEqual(phone, code, codeHash) {
  const a = hashOtp(phone, code);
  const b = Buffer.from(codeHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function portalPayload(patient) {
  const dName = (id) => { const d = sc(db.dentists, PUBLIC_TENANT).find((x) => x.id === Number(id)); return d ? d.name : '—'; };
  // Clinical notes are internal — do not expose them through the portal.
  const { notes, ...safePatient } = patient;
  return {
    patient: safePatient,
    appointments: sc(db.appointments, PUBLIC_TENANT)
      .filter((a) => a.patientId === patient.id)
      .map((a) => ({ ...a, dentistName: dName(a.dentistId) })),
    treatmentPlans: sc(db.treatmentPlans, PUBLIC_TENANT).filter((tp) => tp.patientId === patient.id),
    invoices: sc(db.invoices, PUBLIC_TENANT).filter((i) => i.patientId === patient.id),
    recalls: sc(db.recall || [], PUBLIC_TENANT).filter((r) => String(r.patientId) === String(patient.id) || r.phone === patient.phone)
  };
}

// ---- SMS delivery (production) ----
// Only MSG91 is wired (the connector shape in docs/INTEGRATIONS.md). Delivery
// needs authKey + senderId + a DLT-registered OTP templateId; without them the
// endpoint refuses to send (503) and never leaks the code in the response.
async function sendOtpSms(phone, code) {
  const tenant = db.tenants.find((t) => String(t.id) === String(PUBLIC_TENANT));
  const cfg = (tenant && tenant.integrations && tenant.integrations.sms && tenant.integrations.sms.config) || {};
  if (!cfg.authKey || !cfg.senderId || !cfg.templateId) {
    return { sent: false, status: 503, error: 'SMS delivery is not configured yet. The clinic must add an SMS gateway (auth key, sender ID and a DLT-registered OTP template) under Admin → Integrations. Portal login is unavailable until then.' };
  }
  try {
    const response = await fetch('https://api.msg91.com/api/v5/flow', {
      method: 'POST',
      headers: { authkey: cfg.authKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        template_id: cfg.templateId,
        short_url: '0',
        recipients: [{ mobiles: '91' + phone, VAR: code, VAR1: code, VAR2: code }]
      })
    });
    if (!response.ok) {
      console.error('[otp] SMS gateway rejected the send with HTTP', response.status);
      return { sent: false, status: 502, error: 'The SMS gateway rejected the request. Please try again in a moment.' };
    }
    return { sent: true };
  } catch (e) {
    console.error('[otp] SMS gateway unreachable:', e.message);
    return { sent: false, status: 502, error: 'The SMS gateway could not be reached. Please try again in a moment.' };
  }
}

// Step 1: request a code for a registered phone.
router.post('/portal/otp/request', async (req, res) => {
  const rawPhone = String((req.body || {}).phone || '').trim();
  const phone = normalizePhone(rawPhone);
  if (!phone) return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
  const ip = req.ip || 'unknown';

  if (otpRateLimited('ip', ip, OTP_IP_LIMIT)) {
    return res.status(429).json({ error: 'Too many verification requests from this network. Please wait a few minutes.' });
  }
  if (otpRateLimited('phone', phone, OTP_REQUEST_LIMIT)) {
    return res.status(429).json({ error: 'Too many codes requested for this number. Please wait a few minutes.' });
  }

  const existing = PORTAL_OTPS[phone];
  if (existing && !existing.consumed && Date.now() - existing.sentAt < OTP_RESEND_MS) {
    return res.status(429).json({ error: 'A code was just sent. Please wait before requesting another one.' });
  }

  const patient = sc(db.patients, PUBLIC_TENANT).find((p) => p.phone === phone);
  if (!patient) return res.json({ ok: true, message: 'If this number is registered, a code has been sent.' }); // uniform: no patient-list enumeration

  const code = String(crypto.randomInt(100000, 1000000)); // 6-digit, crypto-random

  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction) {
    const result = await sendOtpSms(phone, code);
    if (!result.sent) return res.status(result.status).json({ error: result.error });
  }
  // Store only after delivery succeeded (or in dev/demo, where the code is
  // returned to the caller below on purpose so the flow is testable).
  PORTAL_OTPS[phone] = {
    codeHash: hashOtp(phone, code),
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
    sentAt: Date.now(),
    consumed: false
  };

  const body = {
    ok: true,
    channel: isProduction ? 'sms' : 'dev',
    expiresInSec: Math.round(OTP_TTL_MS / 1000),
    resendInSec: Math.round(OTP_RESEND_MS / 1000)
  };
  // NEVER in production: exposing the code in the response would defeat the OTP.
  // In dev/demo builds there is no real SMS transport, so the code is returned
  // for the same flow to be fully testable (and mirrored by api-demo.js).
  if (!isProduction && process.env.ALLOW_DEV_OTP === 'true') body.devCode = code;
  res.json(body);
});

// Step 2: verify the code; on success returns the full portal payload.
router.post('/portal/otp/verify', (req, res) => {
  const rawPhone = String((req.body || {}).phone || '').trim();
  const phone = normalizePhone(rawPhone);
  const code = String((req.body || {}).code || '').trim();
  if (!phone) return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Please enter the 6-digit code from your SMS.' });
  if (otpRateLimited('verify', req.ip || 'unknown', OTP_VERIFY_IP_LIMIT)) {
    return res.status(429).json({ error: 'Too many verification attempts from this network. Please wait a few minutes.' });
  }

  const otp = PORTAL_OTPS[phone];
  const dead = !otp || otp.consumed || Date.now() > otp.expiresAt;
  if (dead) {
    delete PORTAL_OTPS[phone];
    return res.status(401).json({ error: 'This code has expired or was already used. Please request a new one.' });
  }
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    delete PORTAL_OTPS[phone];
    return res.status(429).json({ error: 'Too many incorrect attempts. Please request a new code.' });
  }
  if (!otpEqual(phone, code, otp.codeHash)) {
    otp.attempts += 1;
    const left = OTP_MAX_ATTEMPTS - otp.attempts;
    if (left <= 0) {
      delete PORTAL_OTPS[phone];
      return res.status(429).json({ error: 'Too many incorrect attempts. Please request a new code.' });
    }
    return res.status(401).json({ error: 'Incorrect code. ' + left + ' attempt' + (left === 1 ? '' : 's') + ' left.' });
  }

  // One-time use: burn the code immediately after a successful verify.
  delete PORTAL_OTPS[phone];
  otpClearRates(phone, req.ip || 'unknown');

  const patient = sc(db.patients, PUBLIC_TENANT).find((p) => p.phone === phone);
  if (!patient) return res.json({ ok: true, message: 'If this number is registered, a code has been sent.' }); // uniform: no patient-list enumeration
  res.json(portalPayload(patient));
});

// Phone-only login is retired: it granted access to clinical records with
// nothing but a phone number. Old clients get an explicit, actionable error.
router.post('/portal/login', (_req, res) => {
  res.status(410).json({ error: 'Phone-only login is disabled. Request a verification code with /portal/otp/request, then verify with /portal/otp/verify.' });
});

// Registration still only creates the profile; the patient must then verify
// via OTP before any records are shown (the client drives them to the verify
// step automatically).
router.post('/portal/register', (req, res) => {
  if (publicRateLimited(req, 'portal-register', 10)) {
    return res.status(429).json({ error: 'Too many attempts. Please try again later.' });
  }
  const { name, phone, email, age, gender } = req.body || {};
  if (!name || !phone) return res.status(400).json({ error: 'Name and phone are required.' });
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
  if (sc(db.patients, PUBLIC_TENANT).find((p) => p.phone === normalizedPhone)) {
    return res.status(409).json({ error: 'An account already exists with this phone number. Please log in.' });
  }
  const patient = {
    id: nextId(), tenantId: PUBLIC_TENANT, name: String(name).slice(0, 80),
    phone: normalizedPhone, email: String(email || '').slice(0, 120),
    age: (() => { const a = Number(age); return Number.isFinite(a) && a >= 0 && a <= 120 ? a : null; })(),
    gender: gender || '', lastVisit: istToday(), status: 'Active', notes: ''
  };
  db.patients.push(patient);
  save();
  res.json({ patient });
});

// runReminderJob is exported so an in-process scheduler (or a script that
// shares this DB) can run jobs without going through HTTP.
// ---- Razorpay payment links (research/22: official razorpay-node, MIT, KEEP) ----
// Code-ready only: without the CLINIC's own Razorpay KYC keys (keyId/keySecret
// in Integrations) the endpoint refuses with an honest 503 — it never invents
// a link and never marks an invoice paid. Money goes to the clinic's Razorpay
// account; the agency never touches it.
function razorpayConfigFor(tenantId) {
  const tn = (db.tenants || []).find((x) => String(x.id) === String(tenantId));
  return (tn && tn.integrations && tn.integrations.razorpay && tn.integrations.razorpay.config) || {};
}

router.post('/invoices/:id/payment-link', async (req, res) => {
  const s = requireRole(req, ['admin', 'front']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  if (t === null) return res.status(400).json({ error: 'Pick a clinic first.' });
  const invoice = sc(db.invoices, t).find((x) => String(x.id) === req.params.id);
  if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });
  if (String(invoice.status || '').toLowerCase() === 'paid') {
    return res.status(400).json({ error: 'This invoice is already paid.' });
  }
  const cfg = razorpayConfigFor(t);
  if (!cfg.keyId || !cfg.keySecret) {
    return res.status(503).json({ error: 'Razorpay is not configured. The clinic must complete its own Razorpay KYC and add its Key ID + Key Secret under Admin → Integrations. No payment link was created.' });
  }
  const patient = sc(db.patients, t).find((p) => String(p.id) === String(invoice.patientId));
  try {
    const Razorpay = require('razorpay');
    const rzp = new Razorpay({ key_id: cfg.keyId, key_secret: cfg.keySecret });
    const link = await rzp.paymentLink.create({
      amount: Math.round(Number(invoice.totalAmount ?? invoice.amount) * 100), // paise
      currency: 'INR',
      description: `Invoice ${invoice.number || invoice.id} — ${String(invoice.items || 'dental treatment').slice(0, 100)}`,
      customer: {
        name: patient ? String(patient.name).slice(0, 80) : 'Patient',
        contact: patient && patient.phone ? '91' + patient.phone : undefined,
        email: patient && patient.email ? patient.email : undefined
      },
      notify: { sms: false, email: false }, // clinic shares the link itself (e.g. WhatsApp) — no silent sends
      notes: { invoiceId: String(invoice.id), tenantId: String(t), invoiceNumber: String(invoice.number || '') }
    });
    const record = {
      id: nextId(), tenantId: t, invoiceId: invoice.id, patientId: invoice.patientId,
      provider: 'razorpay', providerId: link.id, shortUrl: link.short_url,
      amount: Number(invoice.amount), status: 'created', createdAt: new Date().toISOString()
    };
    db.paymentLinks.push(record);
    invoice.paymentLinkId = record.id;
    save();
    res.json({ ok: true, paymentLink: { id: record.id, shortUrl: record.shortUrl, status: record.status } });
  } catch (e) {
    console.error('[razorpay] payment link failed:', String(e.message || e).slice(0, 200));
    return res.status(502).json({ error: 'Razorpay rejected the payment-link request. Check the clinic keys and try again. No link was created and the invoice is unchanged.' });
  }
});

// Razorpay webhook — the ONLY path that auto-marks an invoice Paid, and only
// after HMAC signature verification with the clinic's webhook secret.
router.post('/webhooks/razorpay', (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const raw = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
  if (typeof signature !== 'string' || !signature) return res.sendStatus(403);
  let tenant = null;
  for (const tn of db.tenants || []) {
    const secret = tn.integrations && tn.integrations.razorpay && tn.integrations.razorpay.config && tn.integrations.razorpay.config.webhookSecret;
    if (!secret) continue;
    const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    const a = Buffer.from(signature); const b = Buffer.from(expected);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) { tenant = tn; break; }
  }
  if (!tenant) return res.sendStatus(403);
  const event = req.body && req.body.event;
  const entity = (req.body && req.body.payload && ((req.body.payload.payment_link && req.body.payload.payment_link.entity) || (req.body.payload.payment && req.body.payload.payment.entity))) || {};
  if (event === 'payment_link.paid' || event === 'payment.captured') {
    const notes = entity.notes || {};
    const linkRec = (db.paymentLinks || []).find((l) =>
      String(l.tenantId) === String(tenant.id) &&
      (String(l.providerId) === String(entity.id) || (notes.invoiceId && String(l.invoiceId) === String(notes.invoiceId)))
    );
    const invoiceId = (linkRec && linkRec.invoiceId) || notes.invoiceId;
    const invoice = invoiceId ? sc(db.invoices, tenant.id).find((x) => String(x.id) === String(invoiceId)) : null;
    if (linkRec) { linkRec.status = 'paid'; linkRec.paidAt = new Date().toISOString(); }
    if (invoice && String(invoice.status || '').toLowerCase() !== 'paid') {
      // Verify the paid amount matches the invoice total (paise) — a partial
      // or wrong-amount payment must never silently mark the invoice Paid.
      // A missing/zero amount field is NOT proof of payment: never mark Paid.
      const paidPaise = Number(entity.amount_paid ?? entity.amount ?? 0);
      const expectedPaise = Math.round(Number(invoice.totalAmount ?? invoice.amount ?? 0) * 100);
      if (!(paidPaise > 0) || (expectedPaise > 0 && paidPaise < expectedPaise)) {
        invoice.paymentNote = `Razorpay paid ₹${(paidPaise / 100).toFixed(2)} of ₹${(expectedPaise / 100).toFixed(2)} — partial, verify before marking paid`;
        if (linkRec) linkRec.status = 'partial';
      } else {
        invoice.status = 'Paid';
        invoice.paidVia = 'Razorpay';
        invoice.paidAt = new Date().toISOString();
      }
    }
    if (linkRec || invoice) save();
  }
  return res.sendStatus(200);
});

// ---- Online intake form (research/21 D5) — public, tenant 1 ----
// Patient fills details before the visit. Creates/updates the patient record
// by phone and stores the submission for staff review. No medical advice.
router.post('/intake', (req, res) => {
  if (publicRateLimited(req, 'intake', 20)) {
    return res.status(429).json({ error: 'Too many submissions. Please try again later.' });
  }
  const { name, phone, email, age, gender, chiefComplaint, allergies, medicalHistory, consentGiven } = req.body || {};
  if (!name || !phone) return res.status(400).json({ error: 'Name and phone are required.' });
  if (consentGiven !== true) return res.status(400).json({ error: 'Please accept the privacy notice to continue.' });
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
  const submission = {
    id: nextId(), tenantId: PUBLIC_TENANT, name: String(name).slice(0, 80), phone: normalizedPhone,
    email: String(email || '').slice(0, 120),
    age: age === undefined || age === null || age === '' ? null : Number(age) || null,
    gender: String(gender || '').slice(0, 20),
    chiefComplaint: String(chiefComplaint || '').slice(0, 1000),
    allergies: String(allergies || '').slice(0, 500),
    medicalHistory: String(medicalHistory || '').slice(0, 1000),
    status: 'New', createdAt: new Date().toISOString()
  };
  db.intakeSubmissions.push(submission);
  let patient = sc(db.patients, PUBLIC_TENANT).find((p) => p.phone === normalizedPhone);
  if (!patient) {
    patient = {
      id: nextId(), tenantId: PUBLIC_TENANT, name: submission.name, phone: normalizedPhone,
      email: submission.email, age: submission.age, gender: submission.gender,
      lastVisit: istToday(), status: 'Active', notes: ''
    };
    db.patients.push(patient);
  }
  // Identity safety: an unauthenticated form must NEVER overwrite an existing
  // patient's medical record or write consent in their name. New patients get
  // the fields; existing patients keep theirs — staff review the submission
  // (Intake Admin) and merge manually after verifying identity at the clinic.
  const isNewPatient = !patient.intakeCompletedAt && !patient.allergies && !patient.medicalHistory;
  if (isNewPatient) {
    patient.allergies = submission.allergies;
    patient.medicalHistory = submission.medicalHistory;
    patient.chiefComplaint = submission.chiefComplaint;
    patient.intakeCompletedAt = submission.createdAt;
  } else {
    submission.needsStaffReview = true;
  }
  submission.patientId = patient.id;
  db.consentLogs = db.consentLogs || [];
  if (isNewPatient) db.consentLogs.push({
    id: nextId(), tenantId: PUBLIC_TENANT, patientId: patient.id,
    scope: 'service', consentType: 'intake_privacy_notice', purpose: 'Online intake form before visit',
    policyVersion: BOOKING_CONSENT_VERSION, source: 'public_intake', capturedAt: submission.createdAt
  });
  save();
  res.status(201).json({ ok: true, intakeId: submission.id, message: 'Thank you. The clinic has received your details.' });
});

// ---- Waitlist auto-fill (research/21 D4) — approval-gated, never auto-sends ----
// Cancelled future slots are matched to Waiting entries; each match becomes a
// PendingApproval offer. Only a staff Approve creates the appointment (after
// re-checking the slot is still open). No message is sent by this code.
function slotOpenForTenant(tenantId, date, time, dentistId) {
  return !sc(db.appointments, tenantId).some((a) =>
    a.date === date && a.time === time
    && !INACTIVE_APPT.has(String(a.status || '').toLowerCase())
    && (a.dentistId == null || dentistId == null || String(a.dentistId) === String(dentistId))
  );
}

router.post('/waitlist/offers/generate', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  if (t === null) return res.status(400).json({ error: 'Pick a clinic first.' });
  const today = istToday();
  const cancelled = sc(db.appointments, t)
    .filter((a) => String(a.status || '').toLowerCase() === 'cancelled' && isIsoDate(a.date) && a.date >= today)
    .sort((a, b) => String(a.date + a.time).localeCompare(String(b.date + b.time)));
  const waiting = sc(db.waitlist, t)
    .filter((w) => String(w.status || 'Waiting') === 'Waiting')
    .sort((a, b) => String(a.created_date || '').localeCompare(String(b.created_date || '')));
  const created = [];
  for (const appt of cancelled) {
    if (!slotOpenForTenant(t, appt.date, appt.time, appt.dentistId)) continue;
    const match = waiting.find((w) =>
      (!w.preferredDate || w.preferredDate === appt.date) &&
      !created.some((o) => String(o.waitlistId) === String(w.id)) &&
      !(db.waitlistOffers || []).some((o) => String(o.waitlistId) === String(w.id) && o.date === appt.date && o.time === appt.time && ['PendingApproval', 'Approved'].includes(o.status))
    );
    if (!match) continue;
    const offer = {
      id: nextId(), tenantId: t, waitlistId: match.id, patientId: match.patientId || null,
      name: match.name || '', phone: match.phone || '', service: match.service || appt.procedure || '',
      cancelledAppointmentId: appt.id, date: appt.date, time: appt.time, dentistId: appt.dentistId || null,
      status: 'PendingApproval', createdAt: new Date().toISOString()
    };
    db.waitlistOffers.push(offer);
    created.push(offer);
  }
  if (created.length) save();
  res.json({ ok: true, offers: created, note: 'Offers are drafts for staff approval. Nothing was sent to any patient.' });
});

router.post('/waitlist/offers/:id/approve', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  if (t === null) return res.status(400).json({ error: 'Pick a clinic first.' });
  const offer = sc(db.waitlistOffers, t).find((x) => String(x.id) === req.params.id);
  if (!offer) return res.status(404).json({ error: 'Offer not found.' });
  if (offer.status !== 'PendingApproval') return res.status(400).json({ error: 'This offer is no longer pending.' });
  if (!slotOpenForTenant(t, offer.date, offer.time, offer.dentistId)) {
    offer.status = 'Expired';
    save();
    return res.status(409).json({ error: 'That slot has just been booked. The offer was closed.' });
  }
  let patient = offer.patientId ? sc(db.patients, t).find((p) => String(p.id) === String(offer.patientId)) : null;
  if (!patient && offer.phone) patient = sc(db.patients, t).find((p) => p.phone === normalizePhone(offer.phone));
  if (!patient) return res.status(400).json({ error: 'Patient record not found for this waitlist entry. Add the patient first.' });
  const appt = {
    id: nextId(), tenantId: t, patientId: patient.id, dentistId: offer.dentistId || null,
    date: offer.date, time: offer.time, type: 'checkup', procedure: String(offer.service || 'checkup').slice(0, 120),
    fee: 0, status: 'Scheduled', source: 'waitlist'
  };
  db.appointments.push(appt);
  offer.status = 'Approved';
  offer.appointmentId = appt.id;
  const entry = sc(db.waitlist, t).find((w) => String(w.id) === String(offer.waitlistId));
  if (entry) entry.status = 'Booked';
  save();
  res.json({ ok: true, appointment: { id: appt.id, date: appt.date, time: appt.time, status: appt.status } });
});

router.post('/waitlist/offers/:id/reject', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  if (t === null) return res.status(400).json({ error: 'Pick a clinic first.' });
  const offer = sc(db.waitlistOffers, t).find((x) => String(x.id) === req.params.id);
  if (!offer) return res.status(404).json({ error: 'Offer not found.' });
  offer.status = 'Rejected';
  save();
  res.json({ ok: true });
});

// ---- Missed-call rescue log (research/21 D3) — MANUAL log, no telephony ----
// Staff enter missed calls by hand (from the clinic phone). Creating a
// callback task is the only automation — no call/WhatsApp is sent by this code.
router.post('/missed-calls/:id/callback-task', (req, res) => {
  const s = staff(req);
  if (!s) return res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  if (t === null) return res.status(400).json({ error: 'Pick a clinic first.' });
  const call = sc(db.missedCalls, t).find((x) => String(x.id) === req.params.id);
  if (!call) return res.status(404).json({ error: 'Missed-call entry not found.' });
  if (call.taskId) return res.status(400).json({ error: 'A callback task already exists for this entry.' });
  const task = {
    id: nextId(), tenantId: t, created_date: new Date().toISOString(),
    title: `Callback missed call: ${call.name || 'Unknown'} (${call.phone || ''})`,
    assignee: 'Reception', due: istToday(), status: 'pending', source: 'missed-call', missedCallId: call.id
  };
  db.tasks.push(task);
  call.status = 'CallbackScheduled';
  call.taskId = task.id;
  save();
  res.json({ ok: true, task: { id: task.id, title: task.title, status: task.status } });
});


// ---- Launch ops: CSV patient import (paper/old-software migration) ----
// POST /import/patients { csv: "name,phone,email,age,gender\n...", dryRun: true|false }
// Dedupes by normalized phone. Dry-run returns a report without writing.
router.post('/import/patients', (req, res) => {
  const s = requireRole(req, ['admin']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  if (t === null || t === undefined) return res.status(400).json({ error: 'Pick a clinic first.' });
  const csv = String((req.body || {}).csv || '');
  const dryRun = (req.body || {}).dryRun !== false;
  if (!csv.trim()) return res.status(400).json({ error: 'CSV text is required. Columns: name,phone,email,age,gender' });
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return res.status(400).json({ error: 'CSV needs a header row plus at least one patient row.' });
  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const ci = (n) => header.indexOf(n);
  if (ci('name') < 0 || ci('phone') < 0) return res.status(400).json({ error: 'CSV header must include name and phone columns.' });
  const existingPhones = new Set(sc(db.patients, t).map((x) => x.phone));
  const report = { total: 0, created: 0, skippedDuplicate: 0, invalid: [] };
  const toCreate = [];
  for (const line of lines.slice(1)) {
    report.total += 1;
    const cells = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const name = cells[ci('name')] || '';
    const phone = normalizePhone(cells[ci('phone')] || '');
    if (!name || !phone) { report.invalid.push(line.slice(0, 120)); continue; }
    if (existingPhones.has(phone)) { report.skippedDuplicate += 1; continue; }
    existingPhones.add(phone);
    const ageN = Number(cells[ci('age')]);
    toCreate.push({
      id: nextId(), tenantId: t, name: name.slice(0, 80), phone,
      email: ci('email') >= 0 ? String(cells[ci('email')] || '').slice(0, 120) : '',
      age: Number.isFinite(ageN) && ageN >= 0 && ageN <= 120 ? ageN : null,
      gender: ci('gender') >= 0 ? String(cells[ci('gender')] || '').slice(0, 20) : '',
      status: 'Active', notes: 'Imported via CSV', created_date: new Date().toISOString()
    });
    report.created += 1;
  }
  if (!dryRun) {
    toCreate.forEach((x) => db.patients.push(x));
    logAudit(s, 'import', 'patients', null, `CSV import: ${report.created} patients created, ${report.skippedDuplicate} duplicates skipped`);
    save();
  }
  res.json({ dryRun, ...report });
});

// ---- Credit note: correct a Paid invoice without editing it (D5) ----
router.post('/invoices/:id/credit-note', (req, res) => {
  const s = requireRole(req, ['admin', 'front']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  const inv = sc(db.invoices, t).find((x) => String(x.id) === String(req.params.id));
  if (!inv) return res.status(404).json({ error: 'Invoice not found.' });
  const reason = String((req.body || {}).reason || '').slice(0, 500);
  if (!reason) return res.status(400).json({ error: 'A reason is required for a credit note.' });
  const cn = {
    id: nextId(), tenantId: t, number: nextInvoiceNumber(t), patientId: inv.patientId,
    patientName: inv.patientName, date: istToday(), type: 'credit-note', creditFor: inv.number || inv.id,
    amount: -Math.abs(Number(inv.amount || 0)), taxRate: inv.taxRate || 0,
    taxAmount: -Math.abs(Number(inv.taxAmount || 0)), totalAmount: -Math.abs(Number(inv.totalAmount ?? inv.amount ?? 0)),
    status: 'Credit Note', reason, created_date: new Date().toISOString()
  };
  db.invoices.push(cn);
  logAudit(s, 'create', 'invoices', cn.id, `Credit note ${cn.number} for invoice ${inv.number || inv.id}: ${reason}`);
  save();
  res.status(201).json(cn);
});

// ---- Patient merge: fix duplicate records from a wrong digit (D4) ----
router.post('/patients/merge', (req, res) => {
  const s = requireRole(req, ['admin']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  const { fromId, toId } = req.body || {};
  if (!fromId || !toId || String(fromId) === String(toId)) return res.status(400).json({ error: 'fromId and toId (different patients) are required.' });
  const from = sc(db.patients, t, true).find((x) => String(x.id) === String(fromId));
  const to = sc(db.patients, t, true).find((x) => String(x.id) === String(toId));
  if (!from || !to) return res.status(404).json({ error: 'Patient not found.' });
  let relinked = 0;
  for (const table of ['appointments', 'invoices', 'prescriptions', 'clinicalNotes', 'labCases', 'consents', 'estimates', 'treatmentPlans', 'xrayImages', 'intakeSubmissions']) {
    for (const rec of (db[table] || [])) {
      if (String(rec.patientId) === String(from.id) && String(rec.tenantId || PUBLIC_TENANT) === String(t)) { rec.patientId = to.id; relinked += 1; }
    }
  }
  // Keep the fuller medical info on the surviving record; never blank it out.
  for (const f of ['allergies', 'medicalHistory', 'email', 'age', 'gender']) {
    if (!to[f] && from[f]) to[f] = from[f];
  }
  from.deletedAt = new Date().toISOString();
  from.mergedInto = to.id;
  logAudit(s, 'merge', 'patients', to.id, `Patient ${from.id} merged into ${to.id}; ${relinked} records re-linked`);
  save();
  res.json({ ok: true, relinked });
});

// ---- Full clinic data export (JSON) for backup/migration (D3) ----
router.get('/export/clinic', (req, res) => {
  const s = requireRole(req, ['admin']);
  if (!s) return staff(req) ? roleDeny(res) : res.status(401).json({ error: 'Please sign in.' });
  const t = tid(req);
  if (t === null || t === undefined) return res.status(400).json({ error: 'Pick a clinic first.' });
  const out = { exportedAt: new Date().toISOString(), tenantId: t };
  for (const table of TENANT_TABLES) out[table] = sc(db[table] || [], t, true);
  out.settings = tenantSettings(t);
  logAudit(s, 'export', 'clinic', t, 'Full clinic data exported (JSON)');
  res.json(out);
});

router.get('/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

module.exports = { router, runReminderJob };
