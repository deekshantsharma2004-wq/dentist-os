// In-browser demo API — mirrors server/api.js exactly (used for the GitHub Pages
// static deployment, where there is no backend). Data persists in localStorage.
// MULTI-TENANT: every admin route requires a staff session and is scoped to the
// staff member's clinic (tenantId). The agency owner (role "super") sees all
// clinics and can switch the active tenant. Public routes always serve tenant 1
// (SmileCraft), the clinic that owns the public website.
import dbSeed from './demoData.json';
import { getSession, setSession } from './auth';
import { PUBLIC_TENANT_ID as PUBLIC_TENANT } from './tenant';

const LS_KEY = 'dentos-demo-db-v17'; // bumped 2026-11-30: UX fix round — 3 seed blog articles published; re-seed also clears any stale tenant-4 settings saved before the branded round
// The clinic that owns the public website. Default tenant 1 (SmileCraft).
// Personalized pitch demos: open the demo with ?clinic=<slug> (e.g.
// ?clinic=anupama) — the public site then serves that tenant. Detection
// lives in lib/tenant.js (search + hash query, persisted across tabs) so
// the UI shell and this API shim always agree. Server mode equivalent:
// PUBLIC_TENANT_ID env.

function clone(o) {
  return JSON.parse(JSON.stringify(o));
}

// Fresh-seed date shifting (audit D1): seed dates are anchored to the seed
// authoring date; on a fresh seed shift every date by (today - anchor) so the
// demo dashboard never looks stale. Existing localStorage data is untouched.
const SEED_ANCHOR = '2026-11-29';
function freshSeed() {
  const data = clone(dbSeed);
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
  const today = fmt.format(new Date());
  const delta = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(SEED_ANCHOR + 'T00:00:00Z')) / 86400000);
  if (!delta) return data;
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
  return walk(data, '');
}

let db;
try {
  const raw = localStorage.getItem(LS_KEY);
  db = raw ? JSON.parse(raw) : freshSeed();
  db.legalRequests = db.legalRequests || [];
  db.securityIncidents = db.securityIncidents || [];
  db.botDrafts = db.botDrafts || [];
  db.botLogs = db.botLogs || [];
  db.automations = (db.automations || []).filter((r) => !/discount|coupon|offer|%\s*off/i.test(`${r.name || ''} ${r.trigger || ''} ${r.action || ''}`));
} catch (e) {
  db = freshSeed();
  db.legalRequests = [];
  db.securityIncidents = [];
  db.botDrafts = [];
  db.botLogs = [];
}

function persist() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(db));
  } catch (e) {
    /* storage full/blocked — keep working in-memory */
  }
}

function resetDemo() {
  db = freshSeed();
  persist();
}

function nextId() {
  db.nextId = (db.nextId || 1000) + 1;
  return db.nextId;
}

// IST date regardless of the visitor's own timezone.
const istFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
});
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function todayISO() {
  return istFmt.format(new Date()); // YYYY-MM-DD
}

function istDaysAgo(n) {
  const [y, m, d] = todayISO().split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

function lastMonths(count) {
  const [y, m] = todayISO().split('-').map(Number);
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push({ key: dt.toISOString().slice(0, 7), label: MONTH_NAMES[dt.getUTCMonth()] });
  }
  return out;
}

function isIsoDate(x) {
  return typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && !isNaN(new Date(x + 'T00:00:00Z'));
}

function normalizePhone(raw) {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9][0-9]{9}$/.test(ten) ? ten : null;
}

const BOOKING_SLOTS = ['09:00', '09:45', '10:30', '11:15', '12:00', '14:00', '14:45', '15:30', '16:15', '17:00', '17:45'];
const TOOTH_STATES = new Set(['healthy', 'filled', 'crowned', 'rootcanal', 'implant', 'extracted']);
const INACTIVE_APPT = new Set(['cancelled', 'no-show', 'no show']);
const BOOKING_CONSENT_VERSION = '2026-09-06';
const PROTECTED_FIELDS = ['id', 'created_date', 'created_by', 'tenantId',
  'deletedAt', 'deletedBy', 'number', 'paidAt', 'paidVia', 'executions', 'lastRun',
  'taxAmount', 'totalAmount', 'gstin'];

function sanitizeBody(body, opts = {}) {
  const out = { ...(body || {}) };
  PROTECTED_FIELDS.forEach((f) => delete out[f]);
  if (opts.allowTenantId) out.tenantId = (body || {}).tenantId;
  return out;
}

// ---- Role guards on sensitive status transitions (audit S1/S2, 2026-11-30) ----
// Mirrors server/api.js: only a dentist approves prescriptions; only a clinic
// admin (or agency owner) publishes/unpublishes reviews; a recall can never be
// marked "Sent" by hand.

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
      return err(403, 'Only a dentist can approve a prescription or change an approved one.');
    }
    if (!existing && next !== undefined && next.toLowerCase() !== 'draft' && role !== 'dentist') {
      return err(403, 'New prescriptions start as Draft. Only a dentist can approve.');
    }
  }
  if (table === 'reviews') {
    if (changed && !['admin', 'super'].includes(role)) {
      return err(403, 'Only a clinic admin can publish or unpublish reviews.');
    }
    if (!existing && next !== undefined && next.toLowerCase() !== 'pending' && !['admin', 'super'].includes(role)) {
      return err(403, 'New reviews start as pending. Only a clinic admin can publish reviews.');
    }
  }
  if (table === 'appointments' && existing && changed) {
    const terminal = ['completed', 'cancelled', 'no-show', 'no show'];
    if (terminal.includes(cur.toLowerCase()) && next.toLowerCase() === 'scheduled') {
      return err(400, 'A finished appointment cannot be moved back to Scheduled. Create a new appointment instead.');
    }
  }
  if (table === 'invoices' && existing && changed && cur.toLowerCase() === 'paid' && next.toLowerCase() !== 'paid') {
    return err(400, 'A paid invoice cannot be moved back to unpaid.');
  }
  if (table === 'recall' && changed && next.toLowerCase() === 'sent') {
    return err(400, 'A recall cannot be marked Sent directly. Create a reminder draft instead; it becomes Sent only after approval and an actual send.');
  }

  if (table === 'invoices' && existing && cur.toLowerCase() === 'paid'
      && (body.amount !== undefined || body.taxRate !== undefined || body.items !== undefined)) {
    return { status: 400, error: 'A paid invoice cannot be edited. Issue a credit note to correct it.' };
  }
  if (table === 'prescriptions' && existing && cur.toLowerCase() === 'approved' && role !== 'dentist') {
    const editsClinical = ['medicines', 'dosage', 'notes', 'advice', 'patientId'].some((f) => body[f] !== undefined);
    if (editsClinical) return { status: 403, error: 'An approved prescription can only be changed by a dentist.' };
  }
  if (table === 'reviews' && existing && cur.toLowerCase() === 'published' && !['admin', 'super'].includes(role)) {
    const editsContent = ['text', 'rating', 'name'].some((f) => body[f] !== undefined);
    if (editsContent) return { status: 403, error: 'A published review can only be edited by a clinic admin.' };
  }
  return null;
}

// ---- Hard-delete guard for clinical/financial records (audit S5, 2026-11-30) ----
function deleteGuardError(table, item) {
  const st = String(item.status || '').toLowerCase();
  if (table === 'invoices' && st === 'paid') {
    return err(400, 'A paid invoice cannot be deleted — it is a financial record.');
  }
  if (table === 'prescriptions' && st === 'approved') {
    return err(400, 'An approved prescription cannot be deleted — it is a clinical record.');
  }
  if (table === 'consents' && st === 'accepted') {
    return err(400, 'An accepted consent cannot be deleted — it is a clinical record.');
  }
  if (table === 'estimates' && st === 'approved') {
    return err(400, 'An approved estimate cannot be deleted — it is a financial record.');
  }
  return null;
}

// Social posts are never actually posted by this system — normalize any
// "published" write to "draft-ready" (mirrors server/api.js).
function normalizeSocialStatus(body) {
  if (body && typeof body.status === 'string' && body.status.toLowerCase() === 'published') {
    body.status = 'draft-ready';
  }
}

function slotOpen(date, time, dentistId) {
  return !sc(db.appointments, PUBLIC_TENANT).some((a) =>
    a.date === date && a.time === time
    && !INACTIVE_APPT.has(String(a.status || '').toLowerCase())
    && (a.dentistId == null || dentistId == null || String(a.dentistId) === String(dentistId))
  );
}

function err(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// ---- Session & tenant scoping ----

const TABLES = [
  'patients', 'dentists', 'appointments', 'treatmentPlans', 'invoices', 'leads', 'reviews',
  'tasks', 'inventory', 'automations', 'recall', 'socialPosts', 'tenants', 'staff',
  'whatsappChats', 'qrCodes', 'legalRequests', 'securityIncidents',
  'labCases', 'prescriptions', 'clinicalNotes', 'consents', 'estimates',
  'expenses', 'waitlist', 'waitlistOffers', 'intakeSubmissions', 'missedCalls', 'paymentLinks',
  'blogPosts', 'auditLogs', 'xrayImages'
];
const TENANT_TABLES = new Set(TABLES.filter((t) => t !== 'tenants' && t !== 'staff'));
for (const t of TABLES) db[t] = db[t] || []; // new tables on old localStorage db
const SUPER_TABLES = new Set(['tenants']); // staff: admin manages own clinic (gate below)
const COMPLIANCE_TABLES = new Set(['legalRequests', 'securityIncidents']); // admin/super only (mirrors server)
const PUBLIC_TABLES = new Set(['dentists', 'reviews']); // readable without a session

// ---- Role matrix (audit S3, 2026-11-30) — mirrors server/api.js ----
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
  staff:             { read: ['admin'], write: ['admin'], del: [] },
  xrayImages:        { read: ['admin', 'dentist', 'front'], write: ['admin', 'dentist', 'front'], del: ['admin'] }
};
function roleAllowed(table, action, role) {
  if (table === 'auditLogs' && action !== 'read') return false;
  if (role === 'super') return true;
  const a = TABLE_ACCESS[table];
  if (!a) return true;
  return (a[action] || []).includes(role);
}
function roleGate(table, action, role) {
  if (!roleAllowed(table, action, role)) throw err(403, 'Your role does not have access to this section. Ask the clinic admin.');
}
function requireRole(roles, role) {
  if (!roles.includes(role)) throw err(403, 'Your role does not have access to this section. Ask the clinic admin.');
}

const SOFT_DELETE_TABLES = new Set(['patients', 'appointments', 'invoices', 'prescriptions', 'consents', 'estimates', 'treatmentPlans', 'clinicalNotes', 'expenses', 'leads', 'xrayImages']);
const isDeleted = (x) => !!(x && x.deletedAt);

function logAudit(action, table, recordId, summary) {
  try {
    const s = session();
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

// Admin appointment guard (audit A6) — mirrors server appointmentCheck().
function appointmentCheck(body, excludeId, tenantId) {
  const date = body.date; const time = body.time;
  if (date !== undefined) {
    if (!isIsoDate(date)) throw err(400, 'Invalid date. Use YYYY-MM-DD.');
    if (date < todayISO()) throw err(400, 'Appointment date is in the past.');
  }
  if (date && time) {
    const conflict = sc(db.appointments, tenantId).some((a) =>
      String(a.id) !== String(excludeId)
      && !isDeleted(a)
      && a.date === date && a.time === time
      && !INACTIVE_APPT.has(String(a.status || '').toLowerCase())
      && (a.dentistId == null || body.dentistId == null || String(a.dentistId) === String(body.dentistId)));
    if (conflict) throw err(409, 'That dentist already has an appointment at this date and time.');
  }
}

// Sequential invoice numbering + GST (audit A5) — mirrors server.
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
  return `${prefix}-${todayISO().slice(0, 4)}-${String(next).padStart(3, '0')}`;
}

function applyInvoiceTax(body, tenantId, existing) {
  const settings = tenantSettings(tenantId);
  const amount = body.amount !== undefined ? Number(body.amount) : (existing ? Number(existing.amount) : undefined);
  if (amount === undefined) return;
  if (!Number.isFinite(amount) || amount < 0) throw err(400, 'Invalid invoice amount.');
  let rate = body.taxRate !== undefined ? Number(body.taxRate)
    : (existing && existing.taxRate !== undefined ? Number(existing.taxRate)
    : Number((settings.billingProfile && settings.billingProfile.defaultTaxRate) || 0));
  if (!Number.isFinite(rate) || rate < 0 || rate > 28) throw err(400, 'GST rate must be between 0 and 28.');
  body.amount = amount;
  body.taxRate = rate;
  body.taxAmount = Math.round(amount * rate) / 100;
  body.totalAmount = Math.round((amount + body.taxAmount) * 100) / 100;
  if (settings.billingProfile && settings.billingProfile.gstin) body.gstin = settings.billingProfile.gstin;
}

function tenantSettings(t) {
  const tn = (db.tenants || []).find((x) => String(x.id) === String(t));
  return (tn && tn.settings) ? tn.settings : db.settings;
}

// ---- Clinic timings → booking slots (admin-controllable, 2026-11-29) ----
// Mirrors server/api.js exactly. Defaults reproduce the original fixed list:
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
  const today = todayISO();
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

function session() {
  return getSession();
}

function staff() {
  const s = session();
  if (!s || !s.staff) throw err(401, 'Please sign in.');
  if (s.expiresAt && Date.now() > s.expiresAt) throw err(401, 'Session expired. Please sign in again.');
  return s;
}

function requireSuper() {
  const s = staff();
  if (s.staff.role !== 'super') throw err(403, 'Agency owner access only.');
  return s;
}

// Active tenant: super's switched view, else the staff member's clinic. null = all clinics.
function tid() {
  const s = session();
  if (!s || !s.staff) return PUBLIC_TENANT;
  if (s.staff.role === 'super') return s.viewTenantId || null;
  return s.staff.tenantId || PUBLIC_TENANT;
}

function sc(arr, t, includeDeleted = false) {
  const active = t === undefined ? tid() : t;
  const scoped = active === null ? arr : arr.filter((x) => String(x.tenantId || PUBLIC_TENANT) === String(active));
  return includeDeleted ? scoped : scoped.filter((x) => !x.deletedAt);
}

// ---- X-ray vault + consultant payouts (big-rounds 2026-11-30) — mirrors server ----
// Storage only — the system NEVER reads/diagnoses an image.
const XRAY_DATA_RE = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/;
const XRAY_MAX_CHARS = 2800000;
function xrayGuardError(body, tenantId, existing) {
  const merged = { ...(existing || {}), ...(body || {}) };
  if (!merged.patientId) return err(400, 'patientId is required — X-rays are stored per patient.');
  const patient = sc(db.patients, tenantId).find((p) => String(p.id) === String(merged.patientId) && !isDeleted(p));
  if (!patient) return err(404, 'Patient not found.');
  const hasData = typeof merged.imageData === 'string' && merged.imageData.length > 0;
  const hasUrl = typeof merged.imageUrl === 'string' && /^https?:\/\//i.test(merged.imageUrl);
  if (!hasData && !hasUrl) return err(400, 'Upload an image file or give an image URL.');
  if (hasData) {
    if (!XRAY_DATA_RE.test(merged.imageData)) return err(400, 'Only PNG/JPG/WebP images are allowed.');
    if (merged.imageData.length > XRAY_MAX_CHARS) return err(400, 'Image is too large. Please upload a smaller photo (under ~2 MB).');
  }
  if (merged.date !== undefined && merged.date !== '' && !isIsoDate(merged.date)) {
    return err(400, 'Invalid date. Use YYYY-MM-DD.');
  }
  return null;
}
function shareGuardError(body) {
  if (body.sharePercent === undefined || body.sharePercent === null || body.sharePercent === '') return null;
  const n = Number(body.sharePercent);
  if (!Number.isFinite(n) || n < 0 || n > 100) return err(400, 'Share % must be between 0 and 100.');
  return null;
}
function getPayouts(t, month) {
  const S = (arr) => sc(arr, t);
  const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : todayISO().slice(0, 7);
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

function stripSecrets(user) {
  const { password, ...rest } = user;
  return rest;
}

function login(body) {
  const { email, password } = body || {};
  const user = db.staff.find(
    (u) => String(u.email).toLowerCase() === String(email || '').trim().toLowerCase()
  );
  if (!user || !password || user.password !== password) throw err(401, 'Invalid email or password.');
  if (user.active === false) throw err(403, 'This account has been deactivated. Ask the clinic admin.');
  const tenantRaw = db.tenants.find((t) => t.id === user.tenantId) || null;
  if (tenantRaw && tenantRaw.status === 'suspended' && user.role !== 'super') throw err(403, 'This clinic account is suspended.');
  const tenant = tenantRaw ? { ...clone(tenantRaw), integrations: maskIntegrations(tenantRaw.integrations) } : null;
  // Demo mode never forces a password change (one-click demo); server mode does.
  return { staff: stripSecrets(user), tenant, mustChangePassword: false, expiresAt: Date.now() + 12 * 60 * 60 * 1000 };
}

function changePassword(body) {
  const { currentPassword, newPassword } = body || {};
  const s = getSession();
  const user = s && db.staff.find((u) => String(u.id) === String(s.staff.id));
  if (!user) throw err(401, 'Please sign in.');
  if (!newPassword || String(newPassword).length < 10 || String(newPassword).length > 128) throw err(400, 'New password must be 10–128 characters.');
  if (user.password !== currentPassword) throw err(401, 'Current password is incorrect.');
  user.password = String(newPassword);
  user.mustChangePassword = false;
  persist();
  return { ok: true, staff: stripSecrets(user) };
}

function pName(id, t) {
  const p = sc(db.patients, t).find((x) => x.id === Number(id));
  return p ? p.name : 'Unknown';
}

function dName(id, t) {
  const d = sc(db.dentists, t).find((x) => x.id === Number(id));
  return d ? d.name : '—';
}

function getDashboard() {
  const t = tid();
  const S = (arr) => sc(arr, t);
  const today = todayISO();
  const month = today.slice(0, 7);

  const appointmentsToday = S(db.appointments)
    .filter((a) => a.date === today)
    .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
    .map((a) => ({ ...a, patientName: pName(a.patientId, t), dentistName: dName(a.dentistId, t) }));

  const isPaid = (i) => String(i.status || '').toLowerCase() === 'paid';
  const invTotal = (i) => Number(i.totalAmount ?? i.amount ?? 0);
  const revenueThisMonth = S(db.invoices)
    .filter((i) => isPaid(i) && String(i.date || '').startsWith(month))
    .reduce((s, i) => s + invTotal(i), 0);

  const pendingInvoices = S(db.invoices).filter((i) => String(i.status || '').toLowerCase() === 'pending');

  const inMonth = (d) => String(d || '').startsWith(month);
  const goals = [
    { key: 'revenue', label: 'Revenue', current: revenueThisMonth, target: (tenantSettings(t).goals || {}).revenue, unit: '₹' },
    { key: 'newPatients', label: 'New Patients', current: S(db.patients).filter((x) => inMonth(String(x.created_date || x.createdAt || '').slice(0, 10))).length, target: (tenantSettings(t).goals || {}).newPatients, unit: '' },
    { key: 'treatments', label: 'Treatments Completed', current: S(db.appointments).filter((x) => x.status === 'Completed' && inMonth(x.date)).length, target: (tenantSettings(t).goals || {}).treatments, unit: '' },
    { key: 'reviews', label: 'Reviews Collected', current: S(db.reviews).filter((x) => String(x.status || '').toLowerCase() === 'published' && inMonth(String(x.created_date || x.createdAt || '').slice(0, 10))).length, target: (tenantSettings(t).goals || {}).reviews, unit: '' }
  ];

  const trend = {};
  lastMonths(6).forEach((m) => { trend[m.key] = 0; });
  S(db.invoices)
    .filter((i) => isPaid(i))
    .forEach((i) => {
      const k = String(i.date || '').slice(0, 7);
      if (trend[k] !== undefined) trend[k] += Number(i.totalAmount ?? i.amount ?? 0);
    });
  const revenueTrend = lastMonths(6).map((m) => ({ month: m.label, total: trend[m.key] }));

  const weekAgo = istDaysAgo(7);
  const newLeads = S(db.leads).filter((l) => (l.created_date || '') >= weekAgo);
  const converted = S(db.leads).filter((l) => l.status === 'Converted').length;

  return {
    today,
    appointmentsToday,
    todayCount: appointmentsToday.length,
    revenueThisMonth,
    activePatients: S(db.patients).filter((p) => p.status === 'Active').length,
    totalPatients: S(db.patients).length,
    pendingInvoicesCount: pendingInvoices.length,
    pendingInvoicesAmount: pendingInvoices.reduce((s, i) => s + (i.amount || 0), 0),
    dailySummary: {
      date: today,
      revenueToday: S(db.invoices)
        .filter((i) => isPaid(i) && i.date === today)
        .reduce((s, i) => s + (i.amount || 0), 0),
      completedVisits: appointmentsToday.filter((a) => a.status === 'Completed').length,
      appointmentsToday: appointmentsToday.length
    },
    goals,
    leadPipeline: {
      newThisWeek: newLeads.length,
      conversionRate: S(db.leads).length ? Math.round((converted / S(db.leads).length) * 100) : 0,
      top: [...S(db.leads)].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 3)
    },
    tasks: S(db.tasks).filter((ta) => ta.status === 'pending'),
    revenueTrend,
    recentPatients: [...S(db.patients)]
      .sort((a, b) => (b.lastVisit || '').localeCompare(a.lastVisit || ''))
      .slice(0, 5),
    pendingTreatmentPlans: S(db.treatmentPlans)
      .filter((tp) => tp.status !== 'Completed')
      .map((tp) => ({ ...tp, patientName: pName(tp.patientId, t) })),
    lowStock: S(db.inventory).filter((i) => i.quantity <= i.minStock)
  };
}

function getSlots(params) {
  const date = params.get('date');
  const dentistId = params.get('dentistId');
  if (!isIsoDate(date)) throw err(400, 'Invalid date. Use YYYY-MM-DD.');
  const booked = sc(db.appointments, PUBLIC_TENANT)
    .filter((a) =>
      a.date === date
      && !INACTIVE_APPT.has(String(a.status || '').toLowerCase())
      && (!dentistId || String(a.dentistId) === String(dentistId) || a.dentistId == null))
    .map((a) => a.time);
  return generateSlots(tenantSettings(PUBLIC_TENANT), date).map((t) => ({ time: t, available: !booked.includes(t) }));
}

function createBooking(body) {
  const { service, dentistId, date, time, name, phone, email, notes, consentGiven, marketingConsentGiven, consentVersion } = body;
  if (!name || !phone || !date || !time || !service) {
    throw err(400, 'Missing required booking details.');
  }
  if (consentGiven !== true || consentVersion !== BOOKING_CONSENT_VERSION) {
    throw err(400, 'Please accept the privacy notice to continue.');
  }
  if (!isIsoDate(date)) throw err(400, 'Invalid date format. Use YYYY-MM-DD.');
  if (date < todayISO()) throw err(400, 'Please pick today or a future date.');
  if (date === todayISO()) {
    const nowTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    if (String(time) <= nowTime) throw err(400, 'That time has already passed today. Please pick a later slot.');
  }
  if (isClinicClosedOn(tenantSettings(PUBLIC_TENANT), date)) throw err(400, 'The clinic is closed on that day. Please pick another date.');
  if (!generateSlots(tenantSettings(PUBLIC_TENANT), date).includes(time)) throw err(400, 'Invalid time slot.');
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) throw err(400, 'Please enter a valid 10-digit Indian mobile number.');
  let dentist = null;
  if (dentistId !== undefined && dentistId !== null && dentistId !== '') {
    dentist = sc(db.dentists, PUBLIC_TENANT).find((d) => String(d.id) === String(dentistId));
    if (!dentist) throw err(400, 'Selected dentist is not available.');
  }
  if (!slotOpen(date, time, dentist ? dentist.id : null)) {
    throw err(409, 'That slot has just been booked. Please pick another time.');
  }
  const pool = sc(db.patients, PUBLIC_TENANT);
  let patient = pool.find((p) => p.phone === normalizedPhone);
  const isNew = !patient;
  if (!patient) {
    patient = {
      id: nextId(), tenantId: PUBLIC_TENANT, name: String(name).slice(0, 80), phone: normalizedPhone,
      email: String(email || '').slice(0, 120),
      age: null, gender: '', lastVisit: date, status: 'Active', notes: String(notes || '').slice(0, 500)
    };
    db.patients.push(patient);
  }
  const appt = {
    id: nextId(), tenantId: PUBLIC_TENANT, patientId: patient.id, dentistId: dentist ? dentist.id : null,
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
  persist();
  return { appointment: clone(appt), patient: clone(patient), isNewPatient: isNew };
}

function publicReview(body) {
  const { name, phone, rating, text } = body;
  if (!name || !rating || !text) {
    throw err(400, 'Name, rating and review text are required.');
  }
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) throw err(400, 'Rating must be between 1 and 5.');
  const review = {
    id: nextId(), tenantId: PUBLIC_TENANT, name: String(name).slice(0, 80),
    phone: phone ? String(phone).slice(0, 15) : '', rating: r, text: String(text).slice(0, 2000),
    source: 'Website', status: 'pending', date: todayISO(), response: '',
    created_date: new Date().toISOString()
  };
  db.reviews.push(review);
  persist();
  return { ok: true, review: clone(review) };
}

// ---- Portal OTP auth (mirrors server/api.js) ----
// In the browser demo there is no SMS transport: the code is returned in the
// response (channel 'demo') and the UI shows it in a clearly-labelled banner.
// Production servers never return the code — see docs/OTP-AUTH.md.
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_RESEND_MS = 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_REQUEST_LIMIT = 5;
const OTP_WINDOW_MS = 10 * 60 * 1000;
const PORTAL_OTPS = {};   // phone -> { code, expiresAt, attempts, sentAt }
const OTP_REQUESTS = {}; // 'phone:<n>' / 'ip:demo' -> { count, windowStart }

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

function portalPayload(patient) {
  const { notes, ...safePatient } = patient;
  return {
    patient: clone(safePatient),
    appointments: sc(db.appointments, PUBLIC_TENANT)
      .filter((a) => a.patientId === patient.id)
      .map((a) => ({ ...a, dentistName: dName(a.dentistId, PUBLIC_TENANT) })),
    treatmentPlans: clone(sc(db.treatmentPlans, PUBLIC_TENANT).filter((tp) => tp.patientId === patient.id)),
    invoices: clone(sc(db.invoices, PUBLIC_TENANT).filter((i) => i.patientId === patient.id)),
    recalls: clone(sc(db.recall || [], PUBLIC_TENANT).filter((r) => String(r.patientId) === String(patient.id) || r.phone === patient.phone))
  };
}

function portalOtpRequest(body) {
  const phone = normalizePhone(String((body || {}).phone || '').trim());
  if (!phone) throw err(400, 'Please enter a valid 10-digit Indian mobile number.');
  if (otpRateLimited('ip', 'demo', 15)) throw err(429, 'Too many verification requests. Please wait a few minutes.');
  if (otpRateLimited('phone', phone, OTP_REQUEST_LIMIT)) throw err(429, 'Too many codes requested for this number. Please wait a few minutes.');
  const existing = PORTAL_OTPS[phone];
  if (existing && Date.now() - existing.sentAt < OTP_RESEND_MS) {
    throw err(429, 'A code was just sent. Please wait before requesting another one.');
  }
  const patient = sc(db.patients, PUBLIC_TENANT).find((p) => p.phone === phone);
  if (!patient) return { ok: true, message: 'If this number is registered, a code has been sent.' }; // uniform: no enumeration
  const code = String(Math.floor(100000 + Math.random() * 900000));
  PORTAL_OTPS[phone] = { code, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0, sentAt: Date.now() };
  return {
    ok: true,
    channel: 'demo',
    expiresInSec: Math.round(OTP_TTL_MS / 1000),
    resendInSec: Math.round(OTP_RESEND_MS / 1000),
    devCode: code
  };
}

function portalOtpVerify(body) {
  const phone = normalizePhone(String((body || {}).phone || '').trim());
  const code = String((body || {}).code || '').trim();
  if (!phone) throw err(400, 'Please enter a valid 10-digit Indian mobile number.');
  if (!/^\d{6}$/.test(code)) throw err(400, 'Please enter the 6-digit code from your SMS.');
  const otp = PORTAL_OTPS[phone];
  if (!otp || Date.now() > otp.expiresAt) {
    delete PORTAL_OTPS[phone];
    throw err(401, 'This code has expired or was already used. Please request a new one.');
  }
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    delete PORTAL_OTPS[phone];
    throw err(429, 'Too many incorrect attempts. Please request a new code.');
  }
  if (otp.code !== code) {
    otp.attempts += 1;
    const left = OTP_MAX_ATTEMPTS - otp.attempts;
    if (left <= 0) {
      delete PORTAL_OTPS[phone];
      throw err(429, 'Too many incorrect attempts. Please request a new code.');
    }
    throw err(401, 'Incorrect code. ' + left + ' attempt' + (left === 1 ? '' : 's') + ' left.');
  }
  // One-time use: burn the code immediately after a successful verify.
  delete PORTAL_OTPS[phone];
  const patient = sc(db.patients, PUBLIC_TENANT).find((p) => p.phone === phone);
  if (!patient) throw err(404, 'No account found with this phone number. Please register.');
  return portalPayload(patient);
}

function portalRegister(body) {
  const { name, phone, email, age, gender } = body;
  if (!name || !phone) throw err(400, 'Name and phone are required.');
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) throw err(400, 'Please enter a valid 10-digit Indian mobile number.');
  if (sc(db.patients, PUBLIC_TENANT).find((p) => p.phone === normalizedPhone)) {
    throw err(409, 'An account already exists with this phone number. Please log in.');
  }
  const patient = {
    id: nextId(), tenantId: PUBLIC_TENANT, name: String(name).slice(0, 80), phone: normalizedPhone,
    email: String(email || '').slice(0, 120),
    age: age === undefined || age === null || age === '' ? null : Number(age) || null,
    gender: gender || '', lastVisit: todayISO(), status: 'Active', notes: ''
  };
  db.patients.push(patient);
  persist();
  return { patient: clone(patient) };
}

// ---- Blog (SEO/GEO/AEO articles — draft-first, admin publishes, never auto) ----
// Mirrors server/api.js. Content rules: no banned claims (NDC-safe), slug
// unique per clinic, status only draft|published.
const BLOG_BANNED_RE = /(discount|coupon|%\s*off|guarantee|painless|100%|best dentist|cheapest)/i;
const BLOG_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function blogSlugify(title) {
  return String(title || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

function validateBlogPost(clean, existingId) {
  // Returns error string or null; mutates clean into safe shape.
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
  const t = tid() ?? PUBLIC_TENANT;
  const dup = sc(db.blogPosts, t).some((p) => p.slug === slug && String(p.id) !== String(existingId || ''));
  if (dup) return 'Blog: this slug is already used by another article.';
  return null;
}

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

// Test-connection (audit A9) — mirrors server: config-completeness only,
// never contacts any external service, never sends anything.
const INTEGRATION_REQUIRED = {
  whatsapp: ['phoneNumberId', 'apiKey'],
  sms: ['senderId', 'authKey', 'templateId'],
  razorpay: ['keyId', 'keySecret'],
  calendar: ['calendarId', 'serviceEmail'],
  email: ['smtpHost', 'username', 'password'],
  reviews: ['placeId']
};
function integrationsTest(body) {
  const st = staff();
  if (!['admin', 'super'].includes(st.staff.role)) throw err(403, 'Clinic administrator access only.');
  const { key, tenantId } = body || {};
  if (!key || !INTEGRATION_REQUIRED[key]) throw err(400, 'Unknown connector.');
  const targetId = tenantId !== undefined ? tenantId : tid();
  if (targetId === null) throw err(400, 'Pick a clinic first.');
  if (st.staff.role !== 'super' && String(st.staff.tenantId) !== String(targetId)) {
    throw err(403, 'You can only test connectors for your own clinic.');
  }
  const tn = db.tenants.find((x) => String(x.id) === String(targetId));
  if (!tn) throw err(404, 'Clinic not found.');
  const cfg = (tn.integrations && tn.integrations[key] && tn.integrations[key].config) || {};
  const missing = INTEGRATION_REQUIRED[key].filter((f) => !cfg[f]);
  if (missing.length) {
    return { ok: false, status: 'not_configured', missing, message: `Not configured — missing: ${missing.join(', ')}. Nothing was sent.` };
  }
  return { ok: true, status: 'configured_not_live_tested', missing: [], message: 'All required fields are saved. Live connection test runs from the production server after the clinic connects its real account — no message was sent by this check.' };
}

function routeGet(path) {
  const [p, q] = path.split('?');
  const params = new URLSearchParams(q || '');
  const parts = p.split('/').filter(Boolean);
  const s = session();

  if (p === '/auth/me') {
    const st = staff();
    return { staff: st.staff, tenant: st.tenant || null, viewTenantId: st.viewTenantId || null };
  }
  if (p === '/export/clinic') {
    const st = staff();
    if (!['admin', 'super'].includes(st.staff.role)) throw err(403, 'Clinic administrator access only.');
    const t = tid();
    if (t === null || t === undefined) throw err(400, 'Pick a clinic first.');
    const out = { exportedAt: new Date().toISOString(), tenantId: t };
    for (const table of TENANT_TABLES) out[table] = clone(sc(db[table] || [], t, true));
    out.settings = clone(tenantSettings(t));
    return out;
  }
  if (p === '/dashboard') {
    staff();
    return clone(getDashboard());
  }
  if (p === '/audit') {
    const st = staff();
    if (!['admin', 'super'].includes(st.staff.role)) throw err(403, 'Clinic administrator access only.');
    return clone(getAudit(tid()));
  }
  if (p === '/payouts') {
    const st = staff();
    if (!['admin', 'super'].includes(st.staff.role)) throw err(403, 'Clinic administrator access only.');
    return clone(getPayouts(tid(), params.get('month')));
  }
  if (p === '/bot/drafts') {
    staff();
    const status = params.get('status') || '';
    let rows = sc(db.botDrafts);
    if (status) rows = rows.filter((d) => d.status === status);
    return clone(rows.slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))));
  }
  if (p === '/bot/logs') {
    staff();
    return clone(sc(db.botLogs).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))));
  }
  if (p === '/integrations') {
    const st = staff();
    if (!['admin', 'super'].includes(st.staff.role)) throw err(403, 'Clinic administrator access only.');
    const t = tid();
    if (t === null) {
      // Super admin viewing "all clinics" → return every clinic's connector config
      return clone(
        db.tenants.map((tn) => ({
          id: tn.id,
          name: tn.name,
          integrations: maskIntegrations(tn.integrations)
        }))
      );
    }
    const tn = db.tenants.find((x) => String(x.id) === String(t));
    if (!tn) throw err(404, 'Clinic not found.');
    return clone({ id: tn.id, name: tn.name, integrations: maskIntegrations(tn.integrations) });
  }
  // /settings is ALWAYS the public website (tenant 1) — a logged-in staff session
  // must never change public site content. Staff pages use /settings/mine.
  if (p === '/settings/mine') {
    staff();
    return clone(tenantSettings(tid() ?? PUBLIC_TENANT));
  }
  if (p === '/settings') {
    const st = tenantSettings(PUBLIC_TENANT);
    const keep = ['clinicName','tagline','phone','email','address','city','hours','timings','services','faqs','heroTitle','heroSubtitle','heroImage','aboutText','offersText','announcement','logoIcon','logoText1','logoText2','brandColor','brandTheme','dentistPhoto','galleryImages','bookingTimings','socialLinks','mapUrl','whatsappNumber','emergencyPhone','closedDays','slotMinutes','_version'];
    const out = {}; for (const k of keep) if (st[k] !== undefined) out[k] = st[k];
    return clone(out);
  }
  if (p === '/health') return { ok: true, time: new Date().toISOString() };
  if (p === '/tooth-chart') {
    const st = staff();
    if (!['admin', 'dentist', 'super'].includes(st.staff.role)) throw err(403, 'Dentist or clinic admin access only.');
    const patientId = params.get('patientId');
    if (!patientId) throw err(400, 'patientId is required — the tooth chart is per patient.');
    const patient = sc(db.patients).find((x) => String(x.id) === String(patientId) && !isDeleted(x));
    if (!patient) throw err(404, 'Patient not found.');
    return clone(sc(db.toothChartStates || []).filter((t) => String(t.patientId) === String(patientId)));
  }
  if (p === '/slots') return getSlots(params);

  // Public blog article by slug — published only, tenant 1 (before generic id route)
  if (parts.length === 2 && parts[0] === 'blogPosts' && (!s || !s.staff)) {
    const post = sc(db.blogPosts, PUBLIC_TENANT).find((p) => p.slug === parts[1] && p.status === 'published');
    if (!post) throw err(404, 'Article not found.');
    return clone(post);
  }

  if (parts.length === 1 && TABLES.includes(parts[0])) {
    const table = parts[0];
    if (!s || !s.staff) {
      // Unauthenticated: only the public read-view of tenant 1 is exposed.
      if (table === 'reviews') return clone(sc(db.reviews, PUBLIC_TENANT).filter((r) => r.status === 'published'));
      if (table === 'blogPosts') return clone(sc(db.blogPosts, PUBLIC_TENANT).filter((p) => p.status === 'published').sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))));
      if (PUBLIC_TABLES.has(table)) return clone(sc(db[table], PUBLIC_TENANT));
      throw err(401, 'Please sign in.');
    }
    if (SUPER_TABLES.has(table)) requireSuper();
    if (COMPLIANCE_TABLES.has(table) && !['admin', 'super'].includes(s.staff.role)) throw err(403, 'Clinic administrator access only.');
    if (table === 'staff') requireRole(['admin', 'super'], s.staff.role);
    roleGate(table, 'read', s.staff.role);
    if (table === 'staff') return clone(sc(db.staff).map(stripSecrets));
    if (table === 'tenants') return clone(db.tenants.map((tn) => ({ ...tn, integrations: maskIntegrations(tn.integrations) })));
    const includeDeleted = params.get('includeDeleted') === '1' && ['admin', 'super'].includes(s.staff.role);
    let rows = sc(db[table], undefined, includeDeleted);
    if (table === 'xrayImages' && params.get('patientId')) {
      rows = rows.filter((x) => String(x.patientId) === String(params.get('patientId')));
    }
    return clone(table === 'auditLogs' ? rows.slice(-300).reverse() : rows);
  }

  if (parts.length === 2 && TABLES.includes(parts[0])) {
    const st = staff();
    if (SUPER_TABLES.has(parts[0])) requireSuper();
    if (parts[0] === 'staff') requireRole(['admin', 'super'], st.staff.role);
    roleGate(parts[0], 'read', st.staff.role);
    const list = sc(db[parts[0]]);
    const item = list.find((x) => String(x.id) === parts[1]);
    if (!item) throw err(404, 'Not found');
    return clone(parts[0] === 'staff' ? stripSecrets(item) : item);
  }
  throw err(404, 'Not found: ' + p);
}

// Approved-template validation — mirrors server/api.js templateRequestError()
// (Meta Cloud API templates: exact approved name, language code, components).
const TEMPLATE_NAME_RE = /^[A-Za-z0-9_]{1,60}$/;
const TEMPLATE_LANG_RE = /^[A-Za-z0-9_-]{2,20}$/;
const TEMPLATE_COMPONENT_TYPES = new Set(['header', 'body', 'button']);

function templateRequestError(template) {
  if (!template || typeof template !== 'object' || Array.isArray(template)) {
    return 'template must be an object: { name, language?, components? }.';
  }
  if (!TEMPLATE_NAME_RE.test(String(template.name || ''))) {
    return 'Invalid template name. Use the exact name of a Meta-approved template (letters, numbers, underscores).';
  }
  const language = template.language === undefined || template.language === null ? 'en' : String(template.language);
  if (!TEMPLATE_LANG_RE.test(language)) {
    return 'Invalid template language code (e.g. "en", "en_US", "hi").';
  }
  if (template.components !== undefined && template.components !== null) {
    if (!Array.isArray(template.components) || template.components.length > 10) {
      return 'template.components must be an array of at most 10 items.';
    }
    for (const c of template.components) {
      if (!c || typeof c !== 'object' || Array.isArray(c) || !TEMPLATE_COMPONENT_TYPES.has(String(c.type || ''))) {
        return 'Each template component needs a valid type: header, body or button.';
      }
    }
  }
  if (JSON.stringify(template).length > 4096) return 'Template payload is too large.';
  return null;
}

// WhatsApp send — mirrors server/api.js /whatsapp/send exactly (free-form text
// or Meta-approved template), except sends are simulated in demo mode: the demo
// never performs real network sends.
function sendWhatsApp(body) {
  const { phone, patientId, text, template, category = 'utility' } = body || {};
  const normalizedPhone = normalizePhone(phone);
  const templateMode = template !== undefined && template !== null;
  if (!normalizedPhone) throw err(400, 'A valid 10-digit Indian mobile number is required.');
  if (templateMode && typeof text === 'string' && text.trim()) throw err(400, 'Send either free-form text or an approved template, not both.');
  if (templateMode) {
    const terr = templateRequestError(template);
    if (terr) throw err(400, terr);
  } else {
    if (typeof text !== 'string' || !text.trim()) throw err(400, 'A message or an approved template is required.');
    if (text.length > 4096) throw err(400, 'Message is too long.');
  }
  if (!['utility', 'marketing'].includes(category)) throw err(400, 'Invalid message category.');
  if (!templateMode && BOT_BANNED.some((re) => re.test(text))) throw err(400, 'Message contains a banned word/claim (painless/best/100%/guarantee/discount/offer). Edit it before sending.');
  const tId = tid() ?? PUBLIC_TENANT;
  const patient = sc(db.patients, tId).find((p) => p.phone === normalizedPhone || (patientId && String(p.id) === String(patientId)));
  const scope = category === 'utility' ? 'service' : 'marketing';
  const logs = (db.consentLogs || []).filter((c) => String(c.tenantId || PUBLIC_TENANT) === String(tId) && c.scope === scope
    && ((patient && c.patientId != null && String(c.patientId) === String(patient.id)) || c.phone === normalizedPhone));
  const latest = logs.length ? logs.reduce((a, b) => (String(b.capturedAt || '') > String(a.capturedAt || '') ? b : a)) : null;
  const consent = latest && String(latest.status || '').toLowerCase() !== 'withdrawn' ? latest : null;
  if (!consent) throw err(403, `No ${category} consent is on file for this number.`);
  db.whatsappMessages = db.whatsappMessages || [];
  const message = {
    id: nextId(), tenantId: tId, patientId: patient?.id || null, phone: patient?.phone || normalizedPhone, direction: 'out',
    type: templateMode ? 'template' : 'text', category,
    text: templateMode ? null : text.trim(),
    ...(templateMode ? { templateName: String(template.name), templateLanguage: String(template.language || 'en'), templateComponents: template.components || [] } : {}),
    consentId: consent.id, status: 'simulated', createdAt: new Date().toISOString()
  };
  db.whatsappMessages.push(message); persist();
  return { message: clone(message), simulated: true };
}

// ---- Money/Ops (mirrors server/api.js) ----
const EMI_MONTHS_ALLOWED = new Set([2, 3, 4, 6, 9, 12]);
function buildEmiSchedule(amount, months, startIso) {
  const total = Math.round(Number(amount) || 0);
  const base = Math.floor(total / months);
  const out = [];
  const [y, m, d] = String(startIso || todayISO()).slice(0, 10).split('-').map(Number);
  for (let i = 0; i < months; i++) {
    const dt = new Date(Date.UTC(y, m - 1 + i, d));
    out.push({ n: i + 1, dueDate: dt.toISOString().slice(0, 10), amount: i === months - 1 ? total - base * (months - 1) : base, status: 'Pending' });
  }
  return out;
}
function applyInvoicePlan(body) {
  if (body.paymentPlan === undefined) return;
  if (!['Full', 'EMI'].includes(body.paymentPlan)) throw err(400, 'Invalid payment plan. Use Full or EMI.');
  if (body.paymentPlan === 'EMI') {
    const months = Number(body.emiMonths);
    if (!EMI_MONTHS_ALLOWED.has(months)) throw err(400, 'EMI months must be one of 2, 3, 4, 6, 9, 12.');
    body.emiMonths = months;
    if (body.amount !== undefined) body.emiSchedule = buildEmiSchedule(body.amount, months, body.date);
  } else { body.emiMonths = null; body.emiSchedule = []; }
}
function createIntake(body) {
  const { name, phone, email, age, gender, chiefComplaint, allergies, medicalHistory, consentGiven } = body || {};
  if (!name || !phone) throw err(400, 'Name and phone are required.');
  if (consentGiven !== true) throw err(400, 'Please accept the privacy notice to continue.');
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) throw err(400, 'Please enter a valid 10-digit Indian mobile number.');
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
    patient = { id: nextId(), tenantId: PUBLIC_TENANT, name: submission.name, phone: normalizedPhone, email: submission.email, age: submission.age, gender: submission.gender, lastVisit: todayISO(), status: 'Active', notes: '' };
    db.patients.push(patient);
  }
  patient.allergies = submission.allergies;
  patient.medicalHistory = submission.medicalHistory;
  patient.chiefComplaint = submission.chiefComplaint;
  patient.intakeCompletedAt = submission.createdAt;
  submission.patientId = patient.id;
  db.consentLogs = db.consentLogs || [];
  db.consentLogs.push({ id: nextId(), tenantId: PUBLIC_TENANT, patientId: patient.id, scope: 'service', consentType: 'intake_privacy_notice', purpose: 'Online intake form before visit', policyVersion: BOOKING_CONSENT_VERSION, source: 'public_intake', capturedAt: submission.createdAt });
  persist();
  return { ok: true, intakeId: submission.id, message: 'Thank you. The clinic has received your details.' };
}
function slotOpenForTenant(tenantId, date, time, dentistId) {
  return !sc(db.appointments, tenantId).some((a) =>
    a.date === date && a.time === time
    && !INACTIVE_APPT.has(String(a.status || '').toLowerCase())
    && (a.dentistId == null || dentistId == null || String(a.dentistId) === String(dentistId))
  );
}
function generateWaitlistOffers() {
  staff();
  const t = tid();
  if (t === null) throw err(400, 'Pick a clinic first.');
  const today = todayISO();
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
    const offer = { id: nextId(), tenantId: t, waitlistId: match.id, patientId: match.patientId || null, name: match.name || '', phone: match.phone || '', service: match.service || appt.procedure || '', cancelledAppointmentId: appt.id, date: appt.date, time: appt.time, dentistId: appt.dentistId || null, status: 'PendingApproval', createdAt: new Date().toISOString() };
    db.waitlistOffers.push(offer);
    created.push(offer);
  }
  if (created.length) persist();
  return { ok: true, offers: clone(created), note: 'Offers are drafts for staff approval. Nothing was sent to any patient.' };
}
function approveWaitlistOffer(id) {
  staff();
  const t = tid();
  if (t === null) throw err(400, 'Pick a clinic first.');
  const offer = sc(db.waitlistOffers, t).find((x) => String(x.id) === String(id));
  if (!offer) throw err(404, 'Offer not found.');
  if (offer.status !== 'PendingApproval') throw err(400, 'This offer is no longer pending.');
  if (!slotOpenForTenant(t, offer.date, offer.time, offer.dentistId)) {
    offer.status = 'Expired'; persist();
    throw err(409, 'That slot has just been booked. The offer was closed.');
  }
  let patient = offer.patientId ? sc(db.patients, t).find((p) => String(p.id) === String(offer.patientId)) : null;
  if (!patient && offer.phone) patient = sc(db.patients, t).find((p) => p.phone === normalizePhone(offer.phone));
  if (!patient) throw err(400, 'Patient record not found for this waitlist entry. Add the patient first.');
  const appt = { id: nextId(), tenantId: t, patientId: patient.id, dentistId: offer.dentistId || null, date: offer.date, time: offer.time, type: 'checkup', procedure: String(offer.service || 'checkup').slice(0, 120), fee: 0, status: 'Scheduled', source: 'waitlist' };
  db.appointments.push(appt);
  offer.status = 'Approved'; offer.appointmentId = appt.id;
  const entry = sc(db.waitlist, t).find((w) => String(w.id) === String(offer.waitlistId));
  if (entry) entry.status = 'Booked';
  persist();
  return { ok: true, appointment: { id: appt.id, date: appt.date, time: appt.time, status: appt.status } };
}
function rejectWaitlistOffer(id) {
  staff();
  const t = tid();
  if (t === null) throw err(400, 'Pick a clinic first.');
  const offer = sc(db.waitlistOffers, t).find((x) => String(x.id) === String(id));
  if (!offer) throw err(404, 'Offer not found.');
  offer.status = 'Rejected'; persist();
  return { ok: true };
}
function createCallbackTask(id) {
  staff();
  const t = tid();
  if (t === null) throw err(400, 'Pick a clinic first.');
  const call = sc(db.missedCalls, t).find((x) => String(x.id) === String(id));
  if (!call) throw err(404, 'Missed-call entry not found.');
  if (call.taskId) throw err(400, 'A callback task already exists for this entry.');
  const task = { id: nextId(), tenantId: t, created_date: new Date().toISOString(), title: `Callback missed call: ${call.name || 'Unknown'} (${call.phone || ''})`, assignee: 'Reception', due: todayISO(), status: 'pending', source: 'missed-call', missedCallId: call.id };
  db.tasks.push(task);
  call.status = 'CallbackScheduled'; call.taskId = task.id;
  persist();
  return { ok: true, task: { id: task.id, title: task.title, status: task.status } };
}
function createPaymentLink(id) {
  staff();
  const t = tid();
  if (t === null) throw err(400, 'Pick a clinic first.');
  const invoice = sc(db.invoices, t).find((x) => String(x.id) === String(id));
  if (!invoice) throw err(404, 'Invoice not found.');
  if (String(invoice.status || '').toLowerCase() === 'paid') throw err(400, 'This invoice is already paid.');
  const tn = (db.tenants || []).find((x) => String(x.id) === String(t));
  const cfg = (tn && tn.integrations && tn.integrations.razorpay && tn.integrations.razorpay.config) || {};
  if (!cfg.keyId || !cfg.keySecret) {
    throw err(503, 'Razorpay is not configured. The clinic must complete its own Razorpay KYC and add its Key ID + Key Secret under Admin → Integrations. No payment link was created.');
  }
  // Demo mode has no backend and must never hold gateway secrets in the browser.
  throw err(503, 'Payment links need the server build with the clinic Razorpay keys. Demo mode cannot create real payment links. No link was created and the invoice is unchanged.');
}

// ---- WhatsApp bot mirror (server/bot.js) — demo parity ----
// Draft-only: classify + Hinglish draft into approval queue. Demo sends are
// simulated, and only after a human approves. Keep in sync with server/bot.js.
const BOT_BANNED = [/painless/i, /\bbest\b/i, /no\.?\s*1\b/i, /100\s*%/, /guarantee/i, /miracle/i, /discount/i, /offer/i, /\bfree\b/i, /before[-\s]?after/i];
const BOT_MEDICAL = [/dard|pain|toothache|swelling|swollen|sujan|soojan|bleed|khoon|fever|bukhar/i, /dawa|medicine|tablet|antibiotic|painkiller|dose|goli/i, /root canal lagega|extraction hoga|diagnos/i, /emergency|accident|toot gaya|broken tooth|chot|gir gaya/i, /sensitivity|sensitive|thanda garam|garam thanda|jhunjhunahat/i, /hil raha|loose tooth|masoode|gums|pus|peep|abscess|phoda/i, /khaana nahi|so nahi|neend nahi|raat bhar|tez dard|bahut dard/i];
const BOT_STOP_RE = /^(stop|unsubscribe|opt[- ]?out|band karo|band kar do|mat bhejo|message mat|nahi chahiye|remove me|hata do)\b/i;
const BOT_RULES = {
  appointment_reminder: { category: 'utility', sendMode: 'direct', flow: 'reminder' },
  recall_nudge: { category: 'marketing', sendMode: 'approval', flow: 'recall' },
  birthday_wish: { category: 'marketing', sendMode: 'approval', flow: 'enquiry' },
  new_lead_welcome: { category: 'marketing', sendMode: 'approval', flow: 'enquiry' },
  post_treatment: { category: 'utility', sendMode: 'approval', flow: 'post-treatment' },
  review_request: { category: 'marketing', sendMode: 'approval', flow: 'review-ask' },
  no_show_recovery: { category: 'utility', sendMode: 'approval', flow: 'booking' },
  payment_reminder: { category: 'utility', sendMode: 'approval', flow: 'enquiry' },
  new_patient_onboarding: { category: 'marketing', sendMode: 'approval', flow: 'enquiry' },
  monthly_report: { category: 'utility', sendMode: 'internal', flow: null }
};
function botClassify(text) {
  const t = String(text || '').trim();
  if (/^(stop|unsubscribe|opt[- ]?out)$/i.test(t)) return { flow: 'opt-out', escalate: false };
  if (BOT_MEDICAL.some((re) => re.test(t))) return { flow: 'medical-escalation', escalate: true };
  if (/price|cost|charge|kitna|fees|daam|rate/i.test(t)) return { flow: 'price-info', escalate: false };
  if (/book|appointment|slot|time|kal|aaj|tomorrow|today|visit/i.test(t)) return { flow: 'booking', escalate: false };
  if (/review|feedback|anubhav|experience/i.test(t)) return { flow: 'review-ask', escalate: false };
  return { flow: 'enquiry', escalate: false };
}
function botDraftText(flow, clinic, patientName, settings, inboundText) {
  const name = String(patientName || '').trim().split(/\s+/)[0] || 'ji';
  const hours = settings.hours || '09:00 - 18:00';
  if (flow === 'price-info') {
    const t = String(inboundText || '').toLowerCase();
    const svc = (settings.services || []).find((s) => t.includes(String(s.name || '').toLowerCase().split(' ')[0]));
    if (svc && Number(svc.price) > 0) {
      const lo = Math.max(100, Math.round(Number(svc.price) * 0.8 / 100) * 100);
      const hi = Math.round(Number(svc.price) * 1.25 / 100) * 100;
      return `Namaste ${name} ji, ${clinic} se bol raha hoon. ${svc.name} aam taur par ₹${lo.toLocaleString('en-IN')}–₹${hi.toLocaleString('en-IN')} ke beech hota hai. Sahi daam doctor checkup ke baad hi bata payenge kyunki har case alag hota hai. Agar aap chahein to main checkup ka time dekh doon?`;
    }
    return `Namaste ${name} ji, ${clinic} se bol raha hoon. Daam treatment par nirbhar karta hai, isliye sahi jaankari checkup ke baad hi milti hai. Agar aap chahein to main checkup ka time dekh doon?`;
  }
  if (flow === 'booking') return `Namaste ${name} ji, ${clinic} se bol raha hoon. Clinic ${hours} (IST) khula rehta hai. Aap kaunsa din aur samay pasand karenge? Main team se confirm karke aapko batata hoon.`;
  if (flow === 'review-ask') return `Namaste ${name} ji, ${clinic} se bol raha hoon. Aapka anubhav kaisa raha? Agar aap Google par apna anubhav share karna chahein to main link bhej doon?`;
  if (flow === 'medical-escalation') return `Namaste ${name} ji, ${clinic} se bol raha hoon. Aapki takleef samajh sakta hoon — is par sahi salah doctor hi de payenge, main team ko abhi batata hoon. Agar takleef zyada hai to kripya clinic ko call kijiye.`;
  if (flow === 'post-treatment') return `Namaste ${name} ji, ${clinic} se bol raha hoon. Aap kaisa mehsoos kar rahe hain? Koi takleef ho to bataiye, main team ko bata doonga.`;
  if (flow === 'reminder') return `Namaste ${name} ji, ${clinic} se bol raha hoon. Aapki appointment ki yaad dila raha hoon. Samay badalna ho to yahin bata dijiye.`;
  if (flow === 'recall') return `Namaste ${name} ji, ${clinic} se bol raha hoon. Aapka checkup due hai. Agar aap chahein to main samay dekh doon?`;
  return `Namaste ${name} ji, ${clinic} se bol raha hoon. Main clinic ki team ka assistant hoon. Bataiye, main aapki kya madad kar sakta hoon?`;
}
function createBotDraftDemo({ patient, phone, inboundText, source, flowOverride, categoryOverride }) {
  const settings = tenantSettings(PUBLIC_TENANT);
  const cls = flowOverride ? { flow: flowOverride, escalate: flowOverride === 'medical-escalation' } : botClassify(inboundText);
  const text = botDraftText(cls.flow, settings.clinicName || 'clinic', patient?.name || '', settings, inboundText);
  const blocked = BOT_BANNED.some((re) => re.test(text));
  const draft = {
    id: nextId(), tenantId: PUBLIC_TENANT, patientId: patient?.id || null, phone,
    flow: cls.flow, escalate: !!cls.escalate, source: source || 'manual',
    inbound: String(inboundText || '').slice(0, 1000), draftText: blocked ? null : text,
    blocked, category: categoryOverride || (cls.flow === 'recall' || cls.flow === 'review-ask' ? 'marketing' : 'utility'),
    status: blocked ? 'blocked' : 'pending', createdAt: new Date().toISOString(), decidedAt: null, decidedBy: null, messageId: null, sendError: null
  };
  db.botDrafts.push(draft);
  db.botLogs.push({ id: nextId(), tenantId: PUBLIC_TENANT, phone, patientId: draft.patientId, flow: cls.flow, inbound: draft.inbound, draftId: draft.id, outcome: blocked ? 'blocked' : 'draft-pending', createdAt: draft.createdAt });
  return draft;
}
function botDraftCreate(body) {
  staff();
  const phone = normalizePhone(body?.phone);
  const text = String(body?.text || '').trim();
  if (!phone) throw err(400, 'A valid 10-digit Indian mobile number is required.');
  if (!text) throw err(400, 'Inbound message text is required.');
  if (BOT_STOP_RE.test(text)) {
    const patient0 = sc(db.patients, tid() ?? PUBLIC_TENANT).find((p) => p.phone === normalizePhone(body?.phone));
    db.consentLogs = db.consentLogs || [];
    for (const scope of ['marketing', 'service']) db.consentLogs.push({ id: nextId(), tenantId: tid() ?? PUBLIC_TENANT, patientId: patient0?.id || null, phone: normalizePhone(body?.phone), scope, status: 'withdrawn', consentType: 'whatsapp_opt_out', source: 'manual_entry', capturedAt: new Date().toISOString() });
    persist();
    throw err(400, 'STOP recorded as opt-out for this number. No draft created.');
  }
  const patient = sc(db.patients, PUBLIC_TENANT).find((p) => p.phone === phone);
  const draft = createBotDraftDemo({ patient, phone, inboundText: text, source: 'manual' });
  persist();
  return { draft: clone(draft) };
}
function botDraftApprove(id, body) {
  const st = staff();
  const draft = db.botDrafts.find((d) => String(d.id) === String(id));
  if (!draft) throw err(404, 'Draft not found.');
  if (draft.status !== 'pending') throw err(400, `Draft is already ${draft.status}.`);
  const text = (typeof body?.editedText === 'string' && body.editedText.trim()) || draft.draftText;
  if (!text) throw err(400, 'No draft text to send.');
  if (BOT_BANNED.some((re) => re.test(text))) throw err(400, 'Message contains a banned word/claim. Edit it before approving.');
  const sent = sendWhatsApp({ phone: draft.phone, patientId: draft.patientId, text, category: draft.category });
  draft.status = 'sent'; draft.messageId = sent.message.id; draft.sentText = text;
  // A recall reminder draft that actually sent closes its recall entry.
  if (draft.recallId) {
    const recall = (db.recall || []).find((r) => String(r.id) === String(draft.recallId));
    if (recall) { recall.status = 'Sent'; recall.sentAt = todayISO(); recall.messageId = sent.message.id; }
  }
  draft.decidedAt = new Date().toISOString(); draft.decidedBy = st.staff.email || 'staff';
  db.botLogs.push({ id: nextId(), tenantId: PUBLIC_TENANT, phone: draft.phone, patientId: draft.patientId, flow: draft.flow, inbound: draft.inbound, draftId: draft.id, outcome: 'approved-sent-simulated', createdAt: draft.decidedAt });
  persist();
  return { draft: clone(draft), simulated: true };
}
function botDraftReject(id) {
  const st = staff();
  const draft = db.botDrafts.find((d) => String(d.id) === String(id));
  if (!draft) throw err(404, 'Draft not found.');
  if (draft.status !== 'pending') throw err(400, `Draft is already ${draft.status}.`);
  draft.status = 'rejected'; draft.decidedAt = new Date().toISOString(); draft.decidedBy = st.staff.email || 'staff';
  db.botLogs.push({ id: nextId(), tenantId: PUBLIC_TENANT, phone: draft.phone, patientId: draft.patientId, flow: draft.flow, inbound: draft.inbound, draftId: draft.id, outcome: 'rejected', createdAt: draft.decidedAt });
  persist();
  return { draft: clone(draft) };
}
function jobsRunDemo(body) {
  staff();
  const { type = 'all', dryRun = false, days = 1, limit = 50 } = body || {};
  if (!['all', 'appointment-reminders', 'recall-sends', 'automations'].includes(type)) throw err(400, "Unknown job type. Use 'appointment-reminders', 'recall-sends', 'automations' or 'all'.");
  const today = todayISO();
  const addDays = (n) => { const [y, m, d] = today.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const results = [];
  const totals = { planned: 0, sent: 0, drafts: 0, tasks: 0, skipped: 0, failed: 0, processed: 0 };
  if (type !== 'automations') {
    const until = addDays(days);
    const cands = [];
    if (type !== 'recall-sends') sc(db.appointments).filter((a) => a.date >= today && a.date <= until && !INACTIVE_APPT.has(String(a.status || '').toLowerCase())).forEach((record) => cands.push({ kind: 'appointment', record }));
    if (type !== 'appointment-reminders') sc(db.recall || []).filter((r) => String(r.status || '').toLowerCase() !== 'sent' && r.dueDate <= today).forEach((record) => cands.push({ kind: 'recall', record }));
    for (const { kind, record } of cands.slice(0, limit)) {
      totals.processed += 1;
      const patient = sc(db.patients).find((p) => String(p.id) === String(record.patientId));
      if (!patient) { totals.skipped += 1; results.push({ kind, outcome: 'skipped', reason: 'patient-not-found' }); continue; }
      const jobRef = kind === 'appointment' ? `appt-reminder-${record.id}` : `recall-send-${record.id}`;
      if ((db.whatsappMessages || []).some((m) => m.jobRef === jobRef)) { totals.skipped += 1; results.push({ kind, outcome: 'skipped', reason: 'already-sent' }); continue; }
      if (dryRun) { totals.planned += 1; results.push({ kind, outcome: 'planned', jobRef }); continue; }
      try {
        const sent = sendWhatsApp({ phone: patient.phone, patientId: patient.id, text: botDraftText(kind === 'appointment' ? 'reminder' : 'recall', tenantSettings(PUBLIC_TENANT).clinicName, patient.name, tenantSettings(PUBLIC_TENANT), ''), category: kind === 'appointment' ? 'utility' : 'marketing' });
        const msg = db.whatsappMessages.find((m) => m.id === sent.message.id); if (msg) msg.jobRef = jobRef;
        totals.sent += 1; results.push({ kind, outcome: 'sent', jobRef, simulated: true });
      } catch (e) { totals.skipped += 1; results.push({ kind, outcome: 'skipped', reason: e.message }); }
    }
    if (!dryRun) persist();
    return { ok: true, job: { type, dryRun, days, limit, ranOn: today }, totals, results, simulated: true };
  }
  // automations executor (demo)
  const settings = tenantSettings(PUBLIC_TENANT);
  for (const rule of sc(db.automations || []).filter((r) => r.active)) {
    const def = BOT_RULES[rule.key];
    if (!def) { totals.skipped += 1; results.push({ rule: rule.name, outcome: 'skipped', reason: 'unknown-rule-key' }); continue; }
    if (def.sendMode === 'internal') {
      if (!dryRun) { db.tasks.push({ id: nextId(), tenantId: PUBLIC_TENANT, title: `${rule.name}: monthly summary taiyaar karo`, status: 'Open', dueDate: today, created_date: new Date().toISOString() }); rule.executions = (rule.executions || 0) + 1; rule.lastRun = today; }
      totals.tasks += 1; results.push({ rule: rule.name, outcome: dryRun ? 'planned' : 'task-created' }); continue;
    }
    const cands = [];
    if (rule.key === 'appointment_reminder') sc(db.appointments).filter((a) => a.date === addDays(1) && !INACTIVE_APPT.has(String(a.status || '').toLowerCase())).forEach((r) => cands.push({ record: r, patientId: r.patientId, ref: `appt-reminder-${r.id}` }));
    else if (rule.key === 'recall_nudge') sc(db.recall || []).filter((r) => String(r.status || '').toLowerCase() !== 'sent' && r.dueDate <= today).forEach((r) => cands.push({ record: r, patientId: r.patientId, ref: `recall-send-${r.id}` }));
    else if (rule.key === 'birthday_wish') sc(db.patients).filter((p) => String(p.dob || '').slice(5) === today.slice(5)).forEach((r) => cands.push({ record: r, patientId: r.id, ref: `birthday-${r.id}-${today.slice(0, 4)}` }));
    else if (rule.key === 'new_lead_welcome') sc(db.leads || []).filter((l) => ['new', ''].includes(String(l.status || 'new').toLowerCase())).forEach((r) => cands.push({ record: r, patientId: null, phone: r.phone, ref: `lead-welcome-${r.id}` }));
    else if (rule.key === 'post_treatment') sc(db.appointments).filter((a) => String(a.status || '').toLowerCase() === 'completed' && a.date === addDays(-2)).forEach((r) => cands.push({ record: r, patientId: r.patientId, ref: `post-treatment-${r.id}` }));
    else if (rule.key === 'review_request') sc(db.appointments).filter((a) => String(a.status || '').toLowerCase() === 'completed' && a.date === addDays(-1)).forEach((r) => cands.push({ record: r, patientId: r.patientId, ref: `review-ask-${r.id}` }));
    else if (rule.key === 'no_show_recovery') sc(db.appointments).filter((a) => ['no-show', 'no show'].includes(String(a.status || '').toLowerCase())).forEach((r) => cands.push({ record: r, patientId: r.patientId, ref: `no-show-${r.id}` }));
    else if (rule.key === 'payment_reminder') sc(db.invoices || []).filter((i) => String(i.status || '').toLowerCase() === 'overdue').forEach((r) => cands.push({ record: r, patientId: r.patientId, ref: `payment-reminder-${r.id}` }));
    else if (rule.key === 'new_patient_onboarding') sc(db.patients).filter((p) => String(p.created_date || p.registeredOn || '').slice(0, 10) === today).forEach((r) => cands.push({ record: r, patientId: r.id, ref: `onboarding-${r.id}` }));
    for (const cand of cands) {
      if (totals.processed >= limit) break;
      totals.processed += 1;
      const patient = cand.patientId != null ? sc(db.patients).find((p) => String(p.id) === String(cand.patientId)) : sc(db.patients).find((p) => p.phone === normalizePhone(cand.phone));
      const phone = patient?.phone || normalizePhone(cand.phone);
      if (!phone) { totals.skipped += 1; results.push({ rule: rule.name, outcome: 'skipped', reason: 'no-phone' }); continue; }
      if (def.sendMode === 'approval') {
        if (db.botDrafts.some((d) => d.automationRef === cand.ref && ['pending', 'sent'].includes(d.status))) { totals.skipped += 1; results.push({ rule: rule.name, outcome: 'skipped', reason: 'already-drafted' }); continue; }
        if (dryRun) { totals.planned += 1; results.push({ rule: rule.name, outcome: 'planned-draft' }); continue; }
        const draft = createBotDraftDemo({ patient, phone, inboundText: `[automation:${rule.key}]`, source: 'automation', flowOverride: def.flow, categoryOverride: def.category });
        draft.automationRef = cand.ref;
        rule.executions = (rule.executions || 0) + 1; rule.lastRun = today;
        totals.drafts += 1; results.push({ rule: rule.name, outcome: 'draft-created', draftId: draft.id });
        continue;
      }
      if ((db.whatsappMessages || []).some((m) => m.jobRef === cand.ref)) { totals.skipped += 1; results.push({ rule: rule.name, outcome: 'skipped', reason: 'already-sent' }); continue; }
      if (dryRun) { totals.planned += 1; results.push({ rule: rule.name, outcome: 'planned' }); continue; }
      try {
        const sent = sendWhatsApp({ phone, patientId: patient?.id, text: botDraftText(def.flow, settings.clinicName, patient?.name || '', settings, ''), category: def.category });
        const msg = db.whatsappMessages.find((m) => m.id === sent.message.id); if (msg) msg.jobRef = cand.ref;
        rule.executions = (rule.executions || 0) + 1; rule.lastRun = today;
        totals.sent += 1; results.push({ rule: rule.name, outcome: 'sent', simulated: true });
      } catch (e) { totals.skipped += 1; results.push({ rule: rule.name, outcome: 'skipped', reason: e.message }); }
    }
  }
  if (!dryRun) persist();
  return { ok: true, job: { type: 'automations', dryRun, limit, ranOn: today }, totals, results, simulated: true };
}

// ---- Public contact form → Lead CRM (audit P1 fix, 2026-11-30) ----
// Mirrors server/api.js POST /contact: creates a real Lead CRM entry.
function createContactLead(body) {
  const { name, phone, message } = body || {};
  if (!name || !String(name).trim()) throw err(400, 'Please enter your name.');
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) throw err(400, 'Please enter a valid 10-digit Indian mobile number.');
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
  persist();
  return { ok: true, leadId: lead.id, message: 'Message received. The clinic will contact you during working hours.' };
}

// ---- Recall reminder draft (audit A2 fix, 2026-11-30) ----
// Mirrors server/api.js POST /recall/:id/reminder-draft: creates a PENDING bot
// draft and marks the recall DraftCreated. Nothing is sent here.
function recallReminderDraft(id) {
  staff();
  const t = tid();
  if (t === null) throw err(400, 'Pick a clinic first.');
  const recall = sc(db.recall || [], t).find((r) => String(r.id) === String(id));
  if (!recall) throw err(404, 'Recall entry not found.');
  if (String(recall.status || '').toLowerCase() === 'sent') {
    throw err(400, 'This recall reminder has already been sent.');
  }
  const patient = sc(db.patients, t).find((p) => String(p.id) === String(recall.patientId));
  const phone = patient ? normalizePhone(patient.phone) : null;
  if (!patient || !phone) {
    throw err(400, 'Patient phone number not found for this recall. Add a valid 10-digit number first.');
  }
  if (recall.draftId) {
    const existing = db.botDrafts.find((d) => String(d.id) === String(recall.draftId));
    if (existing && existing.status === 'pending') {
      throw err(400, 'A reminder draft for this recall is already waiting for approval (Automations → Approval Queue).');
    }
  }
  const draft = createBotDraftDemo({ patient, phone, inboundText: `[recall:${recall.type || 'checkup'}]`, source: 'recall', flowOverride: 'recall', categoryOverride: 'marketing' });
  draft.recallId = recall.id;
  recall.status = 'DraftCreated';
  recall.draftId = draft.id;
  persist();
  return { ok: true, draft: clone(draft), recall: clone(recall), note: 'Draft created for approval. Nothing has been sent yet.' };
}


function importPatients(body) {
  const st = staff();
  if (!['admin', 'super'].includes(st.staff.role)) throw err(403, 'Clinic administrator access only.');
  const t = tid();
  if (t === null || t === undefined) throw err(400, 'Pick a clinic first.');
  const csv = String((body || {}).csv || '');
  const dryRun = (body || {}).dryRun !== false;
  if (!csv.trim()) throw err(400, 'CSV text is required. Columns: name,phone,email,age,gender');
  const lines = csv.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw err(400, 'CSV needs a header row plus at least one patient row.');
  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const ci = (n) => header.indexOf(n);
  if (ci('name') < 0 || ci('phone') < 0) throw err(400, 'CSV header must include name and phone columns.');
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
    toCreate.push({ id: nextId(), tenantId: t, name: name.slice(0, 80), phone,
      email: ci('email') >= 0 ? String(cells[ci('email')] || '').slice(0, 120) : '',
      age: Number.isFinite(ageN) && ageN >= 0 && ageN <= 120 ? ageN : null,
      gender: ci('gender') >= 0 ? String(cells[ci('gender')] || '').slice(0, 20) : '',
      status: 'Active', notes: 'Imported via CSV', created_date: new Date().toISOString() });
    report.created += 1;
  }
  if (!dryRun) { toCreate.forEach((x) => db.patients.push(x)); logAudit('import', 'patients', null, `CSV import: ${report.created} created`); persist(); }
  return { dryRun, ...report };
}

function creditNote(id, body) {
  const st = staff();
  if (!['admin', 'front', 'super'].includes(st.staff.role)) throw err(403, 'Your role does not have access to this action.');
  const t = tid();
  const inv = sc(db.invoices, t).find((x) => String(x.id) === String(id));
  if (!inv) throw err(404, 'Invoice not found.');
  const reason = String((body || {}).reason || '').slice(0, 500);
  if (!reason) throw err(400, 'A reason is required for a credit note.');
  const cn = { id: nextId(), tenantId: t, number: nextInvoiceNumber(t), patientId: inv.patientId,
    patientName: inv.patientName, date: todayISO(), type: 'credit-note', creditFor: inv.number || inv.id,
    amount: -Math.abs(Number(inv.amount || 0)), taxRate: inv.taxRate || 0,
    taxAmount: -Math.abs(Number(inv.taxAmount || 0)), totalAmount: -Math.abs(Number(inv.totalAmount ?? inv.amount ?? 0)),
    status: 'Credit Note', reason, created_date: new Date().toISOString() };
  db.invoices.push(cn);
  logAudit('create', 'invoices', cn.id, `Credit note ${cn.number} for invoice ${inv.number || inv.id}: ${reason}`);
  persist();
  return clone(cn);
}

function mergePatients(body) {
  const st = staff();
  if (!['admin', 'super'].includes(st.staff.role)) throw err(403, 'Clinic administrator access only.');
  const t = tid();
  const { fromId, toId } = body || {};
  if (!fromId || !toId || String(fromId) === String(toId)) throw err(400, 'fromId and toId (different patients) are required.');
  const from = sc(db.patients, t, true).find((x) => String(x.id) === String(fromId));
  const to = sc(db.patients, t, true).find((x) => String(x.id) === String(toId));
  if (!from || !to) throw err(404, 'Patient not found.');
  let relinked = 0;
  for (const table of ['appointments','invoices','prescriptions','clinicalNotes','labCases','consents','estimates','treatmentPlans','xrayImages','intakeSubmissions']) {
    for (const rec of (db[table] || [])) {
      if (String(rec.patientId) === String(from.id) && String(rec.tenantId || PUBLIC_TENANT) === String(t)) { rec.patientId = to.id; relinked += 1; }
    }
  }
  for (const f of ['allergies','medicalHistory','email','age','gender']) if (!to[f] && from[f]) to[f] = from[f];
  from.deletedAt = new Date().toISOString(); from.mergedInto = to.id;
  logAudit('merge', 'patients', to.id, `Patient ${from.id} merged into ${to.id}; ${relinked} records re-linked`);
  persist();
  return { ok: true, relinked };
}

function routePost(path, body) {
  if (path === '/auth/login') return login(body);
  if (path === '/contact') return createContactLead(body);
  if (path === '/integrations/test') return integrationsTest(body);
  {
    const m = path.match(/^\/recall\/([^/]+)\/reminder-draft$/);
    if (m) return recallReminderDraft(m[1]);
  }
  if (path === '/auth/change-password') return changePassword(body);
  if (path === '/auth/logout') return { ok: true };
  if (path === '/bookings') return createBooking(body);
  if (path === '/reviews/public') return publicReview(body);
  if (path === '/portal/login') throw err(410, 'Phone-only login is disabled. Request a verification code with /portal/otp/request, then verify with /portal/otp/verify.');
  if (path === '/portal/otp/request') return portalOtpRequest(body);
  if (path === '/portal/otp/verify') return portalOtpVerify(body);
  if (path === '/whatsapp/send') return sendWhatsApp(body);
  if (path === '/jobs/run') return jobsRunDemo(body);
  if (path === '/bot/draft') return botDraftCreate(body);
  {
    const m = path.match(/^\/bot\/drafts\/([^/]+)\/(approve|reject)$/);
    if (m) return m[2] === 'approve' ? botDraftApprove(m[1], body) : botDraftReject(m[1]);
  }
  if (path === '/intake') return createIntake(body);
  if (path === '/waitlist/offers/generate') return generateWaitlistOffers();
  {
    const m = path.match(/^\/waitlist\/offers\/([^/]+)\/(approve|reject)$/);
    if (m) return m[2] === 'approve' ? approveWaitlistOffer(m[1]) : rejectWaitlistOffer(m[1]);
    const mc = path.match(/^\/missed-calls\/([^/]+)\/callback-task$/);
    if (mc) return createCallbackTask(mc[1]);
    const pl = path.match(/^\/invoices\/([^/]+)\/payment-link$/);
    if (pl) return createPaymentLink(pl[1]);
  }
  if (path === '/portal/register') return portalRegister(body);
  if (path === '/import/patients') return importPatients(body);
  if (path === '/patients/merge') return mergePatients(body);
  {
    const cn = path.match(/^\/invoices\/([^/]+)\/credit-note$/);
    if (cn) return creditNote(cn[1], body);
  }
  if (path === '/privacy/requests') {
    const { name, email, phone, type, details } = body || {};
    if (!name || !email || !['access', 'correction', 'withdraw-consent', 'deletion', 'grievance'].includes(type)) throw err(400, 'Name, email and a valid request type are required.');
    const item = { id: nextId(), created_date: new Date().toISOString(), tenantId: PUBLIC_TENANT, name: String(name).slice(0, 120), email: String(email).toLowerCase().slice(0, 160), phone: String(phone || '').slice(0, 30), type, details: String(details || '').slice(0, 2000), status: 'Open', resolution: '' };
    db.legalRequests.push(item); persist(); return { ok: true, requestId: item.id, message: 'Your request has been recorded. The clinic will verify your identity before taking action.' };
  }

  const parts = path.split('/').filter(Boolean);
  if (parts.length === 1 && TABLES.includes(parts[0])) {
    const st = staff();
    if (SUPER_TABLES.has(parts[0])) requireSuper();
    if (parts[0] === 'staff') requireRole(['admin', 'super'], st.staff.role);
    if (TENANT_TABLES.has(parts[0]) && tid() === null) {
      throw err(400, 'Pick a clinic first.');
    }
    roleGate(parts[0], 'write', st.staff.role);
    const allowTenantId = st.staff.role === 'super';
    const clean = sanitizeBody(body, { allowTenantId });
    const sgErr = statusGuardError(parts[0], null, clean, st.staff.role) || moneyGuardError(parts[0], clean)
      || (parts[0] === 'xrayImages' ? xrayGuardError(clean, tid(), null) : null)
      || (parts[0] === 'dentists' ? shareGuardError(clean) : null);
    if (sgErr) throw sgErr;
    if (parts[0] === 'socialPosts') normalizeSocialStatus(clean);
    if (parts[0] === 'automations') {
      if (/discount|coupon|offer|%\s*off/i.test(`${clean.name || ''} ${clean.trigger || ''} ${clean.action || ''}`)) throw err(400, 'Discount/coupon/offer automation rules are banned (NDC/NMC) and cannot be created.');
      if (clean.key !== undefined && !BOT_RULES[clean.key]) throw err(400, 'Unknown automation key. Use a registered rule key.');
    }
    if (parts[0] === 'invoices') {
      if (clean.amount !== undefined) {
        const amt = Number(clean.amount);
        if (!Number.isFinite(amt) || amt < 0) throw err(400, 'Invalid invoice amount.');
        clean.amount = amt;
      }
      if (clean.amount === undefined || clean.amount === null || clean.amount === '') throw err(400, 'Invoice amount is required.');
      applyInvoiceTax(clean, tid(), null);
      applyInvoicePlan(clean);
      clean.number = nextInvoiceNumber(tid());
    }
    if (parts[0] === 'staff') {
      if (!clean.name || !clean.email) throw err(400, 'Name and email are required.');
      if (!['admin', 'dentist', 'front'].includes(clean.role)) throw err(400, 'Role must be admin, dentist or front desk.');
      clean.email = String(clean.email).trim().toLowerCase();
      if (db.staff.some((u) => String(u.email).toLowerCase() === clean.email)) throw err(400, 'A staff account with this email already exists.');
      clean.tenantId = tid() || PUBLIC_TENANT;
      clean.active = true;
      clean.mustChangePassword = true;
      if (!clean.password) clean.password = 'demo-temp-' + Math.random().toString(36).slice(2, 10);
      if (String(clean.password).length < 10) throw err(400, 'Password must be at least 10 characters.');
    }
    if (parts[0] === 'patients' && clean.phone !== undefined && clean.phone !== '') {
      const np = normalizePhone(clean.phone);
      if (!np) throw err(400, 'Please enter a valid 10-digit Indian mobile number.');
      clean.phone = np;
    }
    if (parts[0] === 'appointments') appointmentCheck(clean, null, tid());
    if (parts[0] === 'expenses' && clean.amount !== undefined) {
      const amt = Number(clean.amount);
      if (!Number.isFinite(amt) || amt < 0) throw err(400, 'Invalid expense amount.');
      clean.amount = amt;
    }
    if (parts[0] === 'blogPosts') {
      const bErr = validateBlogPost(clean, null);
      if (bErr) throw err(400, bErr);
      clean.status = clean.status || 'draft'; // never auto-publish on create unless admin explicitly chose Published
      clean.publishedAt = clean.status === 'published' ? new Date().toISOString() : null;
      clean.createdAt = new Date().toISOString();
      clean.updatedAt = clean.createdAt;
    }
    const item = {
      id: nextId(), created_date: new Date().toISOString(),
      ...(TENANT_TABLES.has(parts[0]) ? { tenantId: tid() || PUBLIC_TENANT } : {}),
      ...clean
    };
    db[parts[0]].push(item);
    logAudit('create', parts[0], item.id, `${parts[0]} #${item.id} created`);
    persist();
    return clone(parts[0] === 'staff' ? stripSecrets(item) : item);
  }
  throw err(404, 'Not found: ' + path);
}

function routePut(path, body) {
  if (path === '/auth/view-tenant') {
    const st = staff();
    if (st.staff.role !== 'super') throw err(403, 'Agency owner access only.');
    const s2 = getSession();
    if (s2) { s2.viewTenantId = (body || {}).tenantId ?? null; setSession(s2); }
    return { ok: true, viewTenantId: (body || {}).tenantId ?? null };
  }
  const parts = path.split('/').filter(Boolean);

  if (path === '/settings') {
    const st = staff();
    if (!['admin', 'super'].includes(st.staff.role)) throw err(403, 'Your role does not have access to this action. Ask the clinic admin.');
    const patchCheck = validateSettingsPatch(body || {});
    if (patchCheck.error) throw err(400, patchCheck.error);
    const t = tid();
    if (t === null || t === undefined) throw err(400, 'Pick a clinic first.');
    const currentSettings = tenantSettings(t);
    if (body && body._version !== undefined && Number(body._version) !== Number(currentSettings._version || 0)) {
      throw err(409, 'Settings were changed by someone else just now. Please reload and try again.');
    }
    body = { ...(body || {}), _version: Number(currentSettings._version || 0) + 1 };
    if (String(t) === '1') {
      // Root db.settings belongs to tenant 1 specifically (mirrors server) —
      // NOT to whichever tenant the public site currently serves.
      db.settings = { ...db.settings, ...(body || {}) };
    } else {
      const tn = db.tenants.find((x) => String(x.id) === String(t));
      if (!tn) throw err(404, 'Clinic not found.');
      tn.settings = { ...(tn.settings || db.settings), ...(body || {}) };
    }
    logAudit('settings.update', 'settings', t, 'Clinic settings updated');
    persist();
    return clone(tenantSettings(t));
  }
  if (parts.length === 2 && parts[0] === 'tooth-chart') {
    const st = staff();
    if (!['admin', 'dentist', 'super'].includes(st.staff.role)) throw err(403, 'Dentist or clinic admin access only.');
    const tooth = Number(parts[1]);
    const state = (body || {}).state;
    const patientId = (body || {}).patientId;
    const q = Math.floor(tooth / 10); const u = tooth % 10;
    if (!Number.isInteger(tooth) || q < 1 || q > 8 || u < 1 || u > 8) throw err(400, 'Invalid tooth number.');
    if (!TOOTH_STATES.has(state)) throw err(400, 'Invalid tooth state.');
    if (!patientId) throw err(400, 'patientId is required — the tooth chart is per patient.');
    const patient = sc(db.patients).find((x) => String(x.id) === String(patientId) && !isDeleted(x));
    if (!patient) throw err(404, 'Patient not found.');
    db.toothChartStates = db.toothChartStates || [];
    const scoped = sc(db.toothChartStates);
    const existing = scoped.find((t) => t.tooth === tooth && String(t.patientId) === String(patientId));
    if (existing) existing.state = state;
    else db.toothChartStates.push({ tenantId: tid() || PUBLIC_TENANT, patientId: patient.id, tooth, state });
    logAudit('tooth-chart.update', 'toothChartStates', patient.id, `Tooth ${tooth} → ${state} for patient #${patient.id}`);
    persist();
    return clone(sc(db.toothChartStates).filter((t) => String(t.patientId) === String(patientId)));
  }
  if (path === '/integrations') {
    const st = staff();
    if (!['admin', 'super'].includes(st.staff.role)) throw err(403, 'Clinic administrator access only.');
    const { tenantId, key, config, disconnect } = body || {};
    if (!key) throw err(400, 'Missing connector key.');
    const targetId = tenantId !== undefined ? tenantId : tid();
    if (targetId === null) throw err(400, 'Pick a clinic first.');
    // Super may configure any clinic; clinic admins only their own.
    if (st.staff.role !== 'super' && String(st.staff.tenantId) !== String(targetId)) {
      throw err(403, 'You can only configure connectors for your own clinic.');
    }
    const tn = db.tenants.find((x) => String(x.id) === String(targetId));
    if (!tn) throw err(404, 'Clinic not found.');
    tn.integrations = tn.integrations || {};
    if (disconnect) delete tn.integrations[key];
    else {
      const prev = (tn.integrations[key] && tn.integrations[key].config) || {};
      const merged = { ...(config || {}) };
      Object.keys(merged).forEach((ck) => { if (merged[ck] === SECRET_MASK) merged[ck] = prev[ck] || ''; });
      tn.integrations[key] = { status: 'configured', config: merged, connectedAt: todayISO() };
    }
    logAudit(disconnect ? 'integration.disconnect' : 'integration.save', 'integrations', key, `${key} ${disconnect ? 'disconnected' : 'credentials saved'} for clinic ${targetId}`);
    persist();
    return clone({ ok: true, integrations: maskIntegrations(tn.integrations) });
  }

  if (parts.length === 2 && TABLES.includes(parts[0])) {
    staff();
    if (SUPER_TABLES.has(parts[0])) requireSuper();
    if (COMPLIANCE_TABLES.has(parts[0]) && !['admin', 'super'].includes(session().staff.role)) throw err(403, 'Clinic administrator access only.');
    if (parts[0] === 'staff') requireRole(['admin', 'super'], session().staff.role);
    // Mutate the ORIGINAL array (a tenant-scoped view is a filtered copy),
    // but first verify the record belongs to the active clinic.
    const arr = db[parts[0]];
    const i = arr.findIndex((x) => String(x.id) === parts[1]);
    if (i < 0) throw err(404, 'Not found');
    const t = tid();
    if (parts[0] !== 'tenants' && t !== null && String(arr[i].tenantId || PUBLIC_TENANT) !== String(t)) {
      throw err(403, 'This record belongs to another clinic.');
    }
    const st = staff();
    roleGate(parts[0], 'write', st.staff.role);
    const patch = sanitizeBody(body, { allowTenantId: st.staff.role === 'super' });
    const sgErr = statusGuardError(parts[0], arr[i], patch, st.staff.role) || moneyGuardError(parts[0], patch)
      || (parts[0] === 'xrayImages' ? xrayGuardError(patch, tid(), arr[i]) : null)
      || (parts[0] === 'dentists' ? shareGuardError(patch) : null);
    if (sgErr) throw sgErr;
    if (parts[0] === 'socialPosts') normalizeSocialStatus(patch);
    if (parts[0] === 'invoices' && patch.amount !== undefined) {
      const amt = Number(patch.amount);
      if (!Number.isFinite(amt) || amt < 0) throw err(400, 'Invalid invoice amount.');
      patch.amount = amt;
    }
    if (parts[0] === 'invoices') applyInvoicePlan(patch);
    if (parts[0] === 'invoices' && (patch.amount !== undefined || patch.taxRate !== undefined)) applyInvoiceTax(patch, tid(), arr[i]);
    if (parts[0] === 'patients' && patch.phone !== undefined && patch.phone !== '') {
      const np = normalizePhone(patch.phone);
      if (!np) throw err(400, 'Please enter a valid 10-digit Indian mobile number.');
      patch.phone = np;
    }
    if (parts[0] === 'appointments') appointmentCheck({ ...arr[i], ...patch }, arr[i].id, tid());
    if (parts[0] === 'expenses' && patch.amount !== undefined) {
      const amt = Number(patch.amount);
      if (!Number.isFinite(amt) || amt < 0) throw err(400, 'Invalid expense amount.');
      patch.amount = amt;
    }
    if (parts[0] === 'blogPosts') {
      const merged = { ...arr[i], ...patch };
      const bErr = validateBlogPost(merged, arr[i].id);
      if (bErr) throw err(400, bErr);
      patch.title = merged.title; patch.slug = merged.slug; patch.excerpt = merged.excerpt;
      patch.body = merged.body; patch.author = merged.author; patch.serviceName = merged.serviceName; patch.tags = merged.tags;
      if (patch.status !== undefined) patch.status = merged.status;
      if (merged.status === 'published' && !arr[i].publishedAt) patch.publishedAt = new Date().toISOString();
      if (merged.status === 'draft') patch.publishedAt = arr[i].publishedAt || null;
      patch.updatedAt = new Date().toISOString();
    }
    arr[i] = { ...arr[i], ...patch };
    logAudit('update', parts[0], arr[i].id, `${parts[0]} #${arr[i].id} updated`);
    persist();
    return clone(parts[0] === 'staff' ? stripSecrets(arr[i]) : arr[i]);
  }
  throw err(404, 'Not found: ' + path);
}

function routeDel(path) {
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 2 && TABLES.includes(parts[0])) {
    staff();
    if (SUPER_TABLES.has(parts[0])) requireSuper();
    if (COMPLIANCE_TABLES.has(parts[0]) && !['admin', 'super'].includes(session().staff.role)) throw err(403, 'Clinic administrator access only.');
    const full = db[parts[0]];
    const i = full.findIndex((x) => String(x.id) === parts[1]);
    if (i < 0) throw err(404, 'Not found');
    const item = full[i];
    const t = tid();
    if (t !== null && String(item.tenantId || PUBLIC_TENANT) !== String(t)) {
      throw err(403, 'This record belongs to another clinic.');
    }
    roleGate(parts[0], 'del', session().staff.role);
    const dgErr = deleteGuardError(parts[0], item);
    if (dgErr) throw dgErr;
    if (SOFT_DELETE_TABLES.has(parts[0])) {
      full[i] = { ...item, deletedAt: new Date().toISOString(), deletedBy: session().staff.name || session().staff.id };
      logAudit('soft-delete', parts[0], item.id, `${parts[0]} #${item.id} soft-deleted`);
      persist();
      return { ok: true, softDeleted: true };
    }
    full.splice(i, 1);
    logAudit('delete', parts[0], item.id, `${parts[0]} #${item.id} deleted`);
    persist();
    return { ok: true };
  }
  throw err(404, 'Not found: ' + path);
}

const latency = () => new Promise((r) => setTimeout(r, 120));

export const apiDemo = {
  get: async (path) => { await latency(); return routeGet(path); },
  post: async (path, body) => { await latency(); return routePost(path, body); },
  put: async (path, body) => { await latency(); return routePut(path, body); },
  del: async (path) => { await latency(); return routeDel(path); },
  resetDemo
};
