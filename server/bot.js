// Dentist OS WhatsApp bot — DRAFT-ONLY logic (research/18 design).
// Pure functions, no dependencies, no network. This module never sends
// anything: it classifies an inbound patient message and produces a draft
// reply that a human must approve before any send (see /bot/drafts in api.js).
// Safety contract (band niyam):
//   * Never claims to be a doctor or a human.
//   * Never diagnoses, never names a medicine/dose, never guarantees.
//   * Price = clinic-confirmed range only + "checkup ke baad hi pakka".
//   * Medical questions / complaints / emergencies -> escalate to human,
//     draft is a safe holding line only.
//   * No autonomous learning: every exchange is logged for weekly human
//     review; medical facts are never self-updated.
// Mirror note: client/src/lib/api-demo.js carries a demo-mode copy of the
// classifier + draft text (demo parity rule). Keep the two in sync.

const BANNED_PATTERNS = [
  /painless/i, /\bbest\b/i, /no\.?\s*1\b/i, /100\s*%/, /guarantee/i,
  /miracle/i, /discount/i, /offer/i, /\bfree\b/i, /before[-\s]?after/i
];

const MEDICAL_PATTERNS = [
  /dard|pain|toothache|swelling|swollen|sujan|soojan|bleed|khoon|fever|bukhar/i,
  /dawa|medicine|tablet|antibiotic|painkiller|dose|goli/i,
  /root canal lagega|extraction hoga|diagnos/i,
  /emergency|accident|toot gaya|broken tooth|chot|gir gaya/i,
  /sensitivity|sensitive|thanda garam|garam thanda|jhunjhunahat/i,
  /hil raha|loose tooth|masoode|gums|pus|peep|abscess|phoda/i,
  /khaana nahi|so nahi|neend nahi|raat bhar|tez dard|bahut dard/i
];

const PRICE_PATTERNS = [/price|cost|charge|kitna|fees|daam|rate/i];
const BOOKING_PATTERNS = [/book|appointment|slot|time|kal|aaj|tomorrow|today|visit/i];
const REVIEW_PATTERNS = [/review|feedback|anubhav|experience/i];
const STOP_RE = /^(stop|unsubscribe|opt[- ]?out|band karo|band kar do|mat bhejo|message mat|nahi chahiye|remove me|hata do)\b/i;
function isStopMessage(text) {
  return STOP_RE.test(String(text || '').trim());
}

function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || 'ji';
}

function containsBanned(text) {
  return BANNED_PATTERNS.some((re) => re.test(String(text || '')));
}

// Clinic services carry a single listed price in Settings. The bot may only
// quote a RANGE around it (never a pakka daam) and must defer to checkup.
function priceRangeText(service) {
  if (!service || !Number.isFinite(Number(service.price)) || Number(service.price) <= 0) return null;
  const p = Number(service.price);
  const lo = Math.max(100, Math.round(p * 0.8 / 100) * 100);
  const hi = Math.round(p * 1.25 / 100) * 100;
  return `₹${lo.toLocaleString('en-IN')}–₹${hi.toLocaleString('en-IN')}`;
}

function matchService(text, services) {
  const t = String(text || '').toLowerCase();
  const aliases = [
    ['braces', ['braces', 'orthodontic']],
    ['clean', ['cleanings & polishing', 'cleaning', 'polishing', 'scaling']],
    ['root canal', ['root canal treatment', 'root canal', 'rct']],
    ['implant', ['dental implants', 'implant']],
    ['whiten', ['teeth whitening', 'whitening']],
    ['filling', ['fillings', 'filling', 'cavity']],
    ['wisdom', ['wisdom tooth extraction', 'wisdom']],
    ['invisalign', ['invisalign', 'aligner']],
    ['kids', ["kids' dentistry", 'kids', 'bachch']]
  ];
  for (const [needle, names] of aliases) {
    if (!t.includes(needle)) continue;
    const found = (services || []).find((s) => names.some((n) => String(s.name || '').toLowerCase().includes(n)));
    if (found) return found;
  }
  return null;
}

// classify(inboundText) -> { flow, escalate, reason }
function classify(text) {
  const t = String(text || '').trim();
  if (STOP_RE.test(t)) return { flow: 'opt-out', escalate: false, reason: 'STOP received — marketing consent withdrawn, no reply drafted.' };
  if (MEDICAL_PATTERNS.some((re) => re.test(t))) {
    return { flow: 'medical-escalation', escalate: true, reason: 'Medical sawaal/takleef — bot jawab nahi dega, human ko hand-off.' };
  }
  if (PRICE_PATTERNS.some((re) => re.test(t))) return { flow: 'price-info', escalate: false, reason: 'Price enquiry — range only, no diagnosis.' };
  if (BOOKING_PATTERNS.some((re) => re.test(t))) return { flow: 'booking', escalate: false, reason: 'Booking intent — offer clinic hours, human confirms slot.' };
  if (REVIEW_PATTERNS.some((re) => re.test(t))) return { flow: 'review-ask', escalate: false, reason: 'Review/feedback intent — neutral ask only.' };
  return { flow: 'enquiry', escalate: false, reason: 'General enquiry — warm intro + information first.' };
}

// buildDraft({ flow, clinic, patientName, services, hours }) -> draft text.
// Every draft passes the banned-word filter before it can be approved.
function buildDraft({ flow, clinic, patientName, services = [], hours = '09:00 - 18:00', inboundText = '' }) {
  const name = firstName(patientName);
  const c = clinic || 'clinic';
  let text;
  switch (flow) {
    case 'price-info': {
      const svc = matchService(inboundText, services);
      const range = svc ? priceRangeText(svc) : null;
      text = range
        ? `Namaste ${name} ji, ${c} se bol raha hoon. ${svc.name} aam taur par ${range} ke beech hota hai. Sahi daam doctor checkup ke baad hi bata payenge kyunki har case alag hota hai. Agar aap chahein to main checkup ka time dekh doon?`
        : `Namaste ${name} ji, ${c} se bol raha hoon. Daam treatment par nirbhar karta hai, isliye sahi jaankari checkup ke baad hi milti hai. Agar aap chahein to main checkup ka time dekh doon?`;
      break;
    }
    case 'booking':
      text = `Namaste ${name} ji, ${c} se bol raha hoon. Clinic ${hours} (IST) khula rehta hai. Aap kaunsa din aur samay pasand karenge? Main team se confirm karke aapko batata hoon.`;
      break;
    case 'review-ask':
      text = `Namaste ${name} ji, ${c} se bol raha hoon. Aapka anubhav kaisa raha? Agar aap Google par apna anubhav share karna chahein to main link bhej doon?`;
      break;
    case 'medical-escalation':
      text = `Namaste ${name} ji, ${c} se bol raha hoon. Aapki takleef samajh sakta hoon — is par sahi salah doctor hi de payenge, main team ko abhi batata hoon. Agar takleef zyada hai to kripya clinic ko call kijiye.`;
      break;
    case 'post-treatment':
      text = `Namaste ${name} ji, ${c} se bol raha hoon. Aap kaisa mehsoos kar rahe hain? Koi takleef ho to bataiye, main team ko bata doonga.`;
      break;
    case 'reminder':
      text = `Namaste ${name} ji, ${c} se bol raha hoon. Aapki appointment ki yaad dila raha hoon. Samay badalna ho to yahin bata dijiye.`;
      break;
    case 'recall':
      text = `Namaste ${name} ji, ${c} se bol raha hoon. Aapka checkup due hai. Agar aap chahein to main samay dekh doon?`;
      break;
    default:
      text = `Namaste ${name} ji, ${c} se bol raha hoon. Main clinic ki team ka assistant hoon. Bataiye, main aapki kya madad kar sakta hoon?`;
  }
  // Check the TEMPLATE wording only — a clinic legitimately named e.g.
  // "Best Dental Care" must not block every draft. Names are data, not claims.
  const templateOnly = text.split(c).join('').split(name).join('');
  if (containsBanned(templateOnly)) {
    // Should never happen with the templates above; fail safe, never ship it.
    return { text: null, blocked: true, reason: 'Draft contained a banned word/claim — blocked by safety filter.' };
  }
  return { text, blocked: false, reason: null };
}

// Automation rule registry. `key` is stored on each automation row.
// sendMode: 'direct' = may attempt send via deliverWhatsApp (still consent +
// Meta-config gated, honest error). 'approval' = only creates a pending
// draft in the approval queue. 'internal' = no patient message at all.
const AUTOMATION_RULES = {
  appointment_reminder: { label: 'Appointment Reminder', category: 'utility', sendMode: 'direct', flow: 'reminder' },
  recall_nudge: { label: 'Recall Nudge', category: 'marketing', sendMode: 'approval', flow: 'recall' },
  birthday_wish: { label: 'Birthday Wish', category: 'marketing', sendMode: 'approval', flow: 'enquiry' },
  new_lead_welcome: { label: 'New Lead Welcome', category: 'marketing', sendMode: 'approval', flow: 'enquiry' },
  post_treatment: { label: 'Post-Treatment Follow-up', category: 'utility', sendMode: 'approval', flow: 'post-treatment' },
  review_request: { label: 'Review Request', category: 'marketing', sendMode: 'approval', flow: 'review-ask' },
  no_show_recovery: { label: 'No-Show Recovery', category: 'utility', sendMode: 'approval', flow: 'booking' },
  payment_reminder: { label: 'Payment Reminder', category: 'utility', sendMode: 'approval', flow: 'enquiry' },
  new_patient_onboarding: { label: 'New Patient Onboarding', category: 'marketing', sendMode: 'approval', flow: 'enquiry' },
  monthly_report: { label: 'Monthly Report to Owner', category: 'utility', sendMode: 'internal', flow: null }
};

// A rule is banned if its copy promises a discount/offer/inducement (NDC/NMC).
function isBannedRule(rule) {
  const hay = `${rule?.name || ''} ${rule?.trigger || ''} ${rule?.action || ''}`;
  return /discount|coupon|offer|%\s*off/i.test(hay);
}

module.exports = {
  isStopMessage, classify, buildDraft, containsBanned, priceRangeText, matchService, AUTOMATION_RULES, isBannedRule, STOP_RE };
