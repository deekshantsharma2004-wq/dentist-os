# Phases — Dentist OS Roadmap

**Last updated:** 2026-11-29
The full product is too large for one pass, so it is delivered in phases. Status legend: ✅ done · 🔶 in progress · ⬜ not started

---

## Phase 0 — Documentation 🔶
PRD, Architecture, Rules, Phases (this folder). **PRD ✅ · Architecture ✅ · Rules ✅ · Phases ✅**

## Phase 1 — Public site ✅
Landing, Services, Team, Reviews, Contact, footer/header, mobile layout.

## Phase 2 — Booking wizard ✅
3-step wizard (Treatment / Date & Time / Details & Confirm — reduced from 6 on 2026-11-29), slot engine (45-min, lunch break, booked-slot lockout), validation on every step, quick-pick date chips, IST dates. ScrollToTop on route change (2026-11-29 UI fix round).
*Remaining punch-list: confirm-screen service row check, seed phones → 10-digit consistency (see Phase 8).*

## Phase 3 — Patient portal ✅
Phone login, appointment history, invoices scoped to patient.

## Phase 4 — Admin core ✅
Dashboard (today's appts, pending ₹, revenue chart, goals), Patients, Appointments, Dentists CRUD.

## Phase 5 — Clinical suite ✅
Treatment Plans, interactive Tooth Chart (FDI numbering), Invoices with payment status.

## Phase 6 — Growth suite ✅
Lead CRM, Social Media, Reviews moderation, Recall, QR Codes.

## Phase 7 — Operations suite ✅
Tasks, Inventory, Automations (rule engine UI), AI Assistant, WhatsApp inbox UI, Settings, Agency Management, Website Manager.

## Phase 8 — QA & audit 🔶 (current)
- ✅ (29 Nov 2026) Public-site visual fix: wrong-branding AI hero photos removed (CSS/icon panels, no fake clinic photo), fake stats (4.7/10k+) replaced with live counts + DEMO label, banned words (Painless/100%) removed from copy + seed (LS key bumped), Inter + Space Grotesk font system, mobile hamburger nav, safe-area + 44px tap targets, meta/OG/favicon. Builds pass (server + demo); live phone render still UNVERIFIED.
- ✅ Home + dashboard verified in real browser (correct data, IST)
- ✅ Wizard steps 1–4, date validation, date chips live-tested
- ✅ Slot engine verified (9:00–17:45, lunch gap, no double-booking)
- ✅ IST times everywhere (15:30 stays 15:30 — original app's 21:30 bug fixed)
- ✅ ₹ on money fields only
- ✅ Full booking → confirm screen end-to-end (Test Patient, 5 Sept 09:00 → synced to admin Appointments)
- ✅ Review submit → moderation queue → publish → public round-trip (4.8★/4 consistent)
- ✅ Seed patient phones fixed to true 10-digit (9876500111–0999; earlier sed had over-stripped to 9 digits); demo LS key bumped to v2 for auto re-seed
- ✅ Portal login live-tested (Arjun Kapoor, 9876500111 → dashboard with appts 15:30 IST, plans, invoices)
- ✅ Admin spot-checks: Tooth Chart (16 → Root Canal, color persists), AI Assistant (Today's schedule reply, IST), Settings (all sections render)
- ✅ QR generation spot-check (New QR → label + URL → Generate → scannable image renders, persists)
- ✅ (29 Nov 2026) Seed dates refreshed (+84 days → Nov 2026, dashboard today/revenue non-zero) + LS key bumped to v4; demo passwords removed from README/AGENTS (demo-only warning + set-admin-password path). Log: `~/workspace/dentist-os-work/research/24-seed-password-fix-2026-11-29.md`
- ✅ (30 Nov 2026) Remaining-fixes round (research/42): full role matrix (server+demo+client route guards), per-patient tooth chart, server invoice numbering + GST fields, admin double-booking/past-date checks, 12h session expiry (demo too), fresh relative seed dates, soft-delete + audit log (who changed what), CSV export (patients/invoices), integrations test-connection (honest config check, secrets masked), settings version check. Builds PASS, server smoke 29/29 PASS (temp DB). Still open: secrets at-rest encryption/Postgres (Phase 9), demo password rotation, real WhatsApp/OTP/Razorpay live tests (founder connects accounts), iPhone render.
- ⬜ Real-device test of booking wizard (native date picker)

## Phase 9 — Production deployment ⬜
- Provision Render/Railway service, `npm run build && npm start`
- Environment variables for port; persistent disk for JSON DB (or managed Postgres)
- Custom domain + HTTPS
- Move live demo link to production URL in README

## Phase 10 — Real integrations ⬜
- WhatsApp Cloud API (send/receive real messages; portal notifications)
- SMS gateway (booking confirmations, recall reminders)
- Payment gateway (invoice payment links — Razorpay)
- Email service (review requests, no-show follow-ups)

## Phase 11 — Multi-tenant SaaS 🔶 v1 SHIPPED (4 Sep 2026)
- ✅ Staff auth: login page (/admin-login) with 6 demo accounts; admin routes guarded (redirect to login without session)
- ✅ Roles: super (agency owner) / admin (clinic admin) / dentist / receptionist — role-filtered sidebar nav
- ✅ Per-clinic isolation: tenantId on every record; API scopes all reads/writes to the staff member's clinic; cross-tenant write/delete blocked (403)
- ✅ White-label theming: per-tenant brandColor (HSL) drives --primary across the admin UI (SmileCraft teal, CityDent purple, WhiteField amber) — live-verified
- ✅ Agency owner: sees all clinics aggregated + tenant switcher (All clinics / per-clinic) + Agency Mgmt module
- ✅ Server parity: server/api.js mirrors the demo shim (token sessions, same scoping); seed unified via demoData.json
- ✅ Live-verified: login redirect, role nav, isolation (CityDent sees only its patient), theme colors, tenant switcher, aggregated dashboard
- ✅ (Sep 6) Staff login discoverable: "Staff Login" link in public header + footer → /admin-login
- ✅ (Sep 6) Real notifications bell in admin header (tasks + low stock + pending invoices, click-through to module); fake search box removed — no dead UI controls remain
- ✅ (Sep 6) CRITICAL FIX: tenant-scoped PUT mutated a filtered copy instead of the real record — every staff edit (Mark Paid, Publish review, patient edits…) silently failed for non-super roles. Fixed in api-demo.js (mutate original array after tenant check); server version was already correct. Live-verified: Mark Paid + review publish both persist now.
- ✅ (Sep 6) Integrations hub built & live-verified: /admin/integrations — 6 connectors (WhatsApp, SMS, Razorpay, Google Calendar, SMTP, Google Reviews) with per-clinic credential storage; super admin clinic switcher; schema documented in docs/INTEGRATIONS.md. Fixed en-route bug: PUT /integrations handler was mis-inserted in routeGet (save failed 404) — moved into routePut, E2E verified CityDent WhatsApp save + persistence across reload.
- ✅ (Sep 6) Audit sweep: nav↔route parity CLEAN, admin pages all wired, client API↔api-demo↔server parity CLEAN (incl. /integrations, /dashboard, /settings, portal, booking routes).
- ✅ (Sep 6) Patient experience round: multi-service booking (pick 2+ services, combined estimate, stored as joined service string); real clinic photos on Home (hero + Why Choose Us, AI-generated); explicit "Pay at clinic — nothing to pay online" on confirm + success (research: standard dental practice = no prepay for regular bookings; optional deposits only for high-value treatments, Phase 10 via Razorpay); portal upgraded with profile card, next-checkup recall card, upcoming/past appointment split, reschedule info, Book Appointment CTA. Fixed en route: portal recall lookup used wrong entity key (recalls vs recall) in demo + server — now tenant-scoped; live-verified multi-select (₹800+₹4,500=₹5,300) and portal recall card (Priya Sharma, 10 Sept 2026).
- ✅ (Sep 6) Multi-tenant settings isolation SHIPPED: settings now per-clinic (CityDent/WhiteField have own clinicName/hero/tagline/services; tenant 1 falls back to global public site settings). GET /settings is ALWAYS the public tenant-1 website — staff sessions can never alter public site content; staff pages (Settings, WebsiteMgr) use GET /settings/mine for their own clinic. PUT /settings writes to the caller's tenant only (tenant 1 = global). Dashboard goals/monthly now tenant-scoped (tenantSettings(t)) in demo + server. Smoke-tested live: CityDent admin sees CityDent settings, PUT doesn't touch SmileCraft or public site; public home stays SmileCraft even with CityDent session. Seed data: fresh demo dates (2 appts today, next-day bookings), Sep Paid invoice so Revenue This Month is non-zero. - Partly open in hardening: password hashing + JWT, staff CRUD UI in admin
- ⬜ Postgres migration for production DB (Phase 9+ prerequisite for scale)

---

**Next action:** Phase 9 production deploy (Render/Railway) with the multi-tenant server; then Phase 10 integrations.

---

## Money + Ops round (29 Nov 2026, research/29)
- ✅ Razorpay payment-link code ready (official SDK; clinic KYC keys bina honest 503, webhook HMAC-verified hi Paid mark karta hai) — live nahi, clinic keys baki
- ✅ Expenses & Payables ledger (admin page + tenant-scoped CRUD)
- ✅ EMI/staged flag on invoices (server-side schedule, koi charge claim nahi)
- ✅ Waitlist auto-fill (cancelled slot → PendingApproval offer → staff approve → booking; koi auto-message nahi)
- ✅ Online intake form (public /intake + admin list, consent-gated)
- ✅ Missed-call rescue log (manual entry + callback task; koi telephony nahi)
- Smoke: dono build PASS, server API 17/17 PASS (temp DB). Deploy nahi hua.

## Admin-control round (29 Nov 2026, research/37)
- ✅ Settings: services photo field, Booking Timings card (open/close/lunch/slot-length/closed days) — slot engine ab settings.timings se slots generate karta hai (server + demo parity; defaults = purani fixed 11-slot list, closed Sunday)
- ✅ Announcement banner (offersText + showOfferBanner) public layout me; discount/coupon/%-off/guarantee/painless/100% claims server+demo dono par blocked
- ✅ Website Mgr: FAQ editor (add/edit/delete/reorder), naye toggles (Gallery, Why Choose Us, FAQ, Stats bar, Announcement) — saare toggles ab public pages par asal me kaam karte hain (pehle dead the)
- ✅ Dentists: photo URL field; Team page owner photo use karta hai, warna demo stock (DEMO label sirf stock par)
- ✅ Clinic Audit page (/admin/audit) + GET /audit (server+demo): bookings this/prev month, no-show count+rate, pending invoices, recall due, lead conversion, top treatments — sab real records se, koi invented number nahi
- ✅ LS key v9→v10 (seed me timings/faqs/offers/service photos jude)
- Smoke: dono build PASS, server API 31/31 PASS (temp DB; real db.json untouched). Deploy nahi hua.

## Blog system round (30 Nov 2026, research/39)
- ✅ Public blog: /blog list + /blog/:slug article (answer-first format, Article JSON-LD, internal links services/booking, "jaankari hai, ilaaj dentist hi batayega" disclaimer har article par)
- ✅ Admin Blog editor (/admin/blog, admin+super): draft create/edit, Publish sirf admin click se — auto-publish kabhi nahi; banned claims (discount/coupon/% off/guarantee/painless/100%/best/cheapest) server+demo dono par blocked; slug per-clinic unique
- ✅ Seed: 3 draft articles (root canal dard, baccho ke daant, braces ki umar) — teeno Draft, public par kuch nahi dikhta jab tak publish na ho
- ✅ Demo parity (api-demo.js) + server routes; LS key v10→v11
- Smoke: dono build PASS, server API 10/10 PASS (temp DB; real db.json untouched). Deploy nahi hua.
- ⬜ Weekly draft automation — sirf plan (research/39), cron founder haan ke baad

## Fix-All round (30 Nov 2026, research/45 — founder order "GO ON FIX ALL")
- ✅ SuccessToast wired: Settings, WebsiteMgr, Patients, Invoices (save + mark-paid + status), Appointments (book/reschedule/status), Leads (add/edit/status), Blog (save/publish/unpublish), Staff, Intake convert, review unpublish
- ✅ ErrorState (plain language + retry) ALL admin pages par: Patients, Appointments, Invoices, Leads, Dashboard, Dentists, Automations, Reviews, Blog, Settings, WebsiteMgr, Expenses, Tasks, Recall, Social, Inventory, QR, TreatmentPlans, ClinicalNotes, Consents, LabTracker, Prescriptions, Waitlist, MissedCalls, Intake, WhatsApp, Agency, Practice Helper
- ✅ Edit-UI: Patients edit (pehle se tha, ab toast + no fake lastVisit), Appointments Reschedule (date/time edit, double-book 409 server se), Invoices status select (Paid locked), Leads edit modal (name/phone/source/status/notes)
- ✅ Staff & Logins page (/admin/staff, admin+super): list, add (temp password, force-change), role change, deactivate/reactivate — server+demo parity; inactive login blocked; khud ko deactivate/role-change band; last-admin guard; audit log entries
- ✅ window.confirm → ConfirmModal: Automations, Dentists, Inventory, Patients, QR, Reviews, Social, Agency, LabTracker, BlogAdmin, Appointments (repo rule ab poori)
- ✅ Blog: article-to-article inline links [text](/blog/slug) safe renderer se (koi HTML inject nahi), cover photo field (admin + public render), sitemap dynamic note
- ✅ MAJOR fixes: review unpublish, intake→patient convert, incident close, Tasks assignees asal dentists se (fake naam hate), money guard server+demo (negative/zero amount 400), 404 page + ErrorBoundary
- Smoke: dono build PASS, server API 23/23 PASS (temp DB port 4021; real db.json untouched). Deploy nahi hua — parent karega.

## Big-rounds (30 Nov 2026, research/46 — founder order "team laga do, isko ready karo")
- ✅ X-Ray Vault (/admin/xray-vault): patient-wise X-ray/photo upload (browser resize → base64, ~2 MB cap), list/view, soft-delete (admin only) — storage only, koi AI diagnosis claim nahi; server+demo parity, tenant isolation
- ✅ Consultant Payouts (/admin/payouts): dentist sharePercent (Dentists page, 0–100 guard), invoice par optional dentistId, GET /payouts monthly report (collected × share, unattributed alag) — hisaab sirf, payment clinic karega
- ✅ Tally CSV export (Invoices page): Sales voucher format, CGST/SGST split — CA se mapping confirm karni hogi
- ✅ Public conversion: WhatsApp CTA (wa.me, Settings whatsapp/phone se) mobile bar + footer; +91 phone normalize Book + Portal (Contact/Intake pehle se the); Home claims cleanup (absolute claims → process language)
- ✅ Pagination (Patients/Invoices 10-per-page, Appointments 5 date-groups) + code-split (admin pages lazy; public bundle ~952KB → ~311KB, Dashboard/recharts alag chunk)
- ✅ Patient Profile (/admin/patients/:id, founder add-on): naam click → poori profile — details edit, appointments, plans+estimates, tooth chart summary, prescriptions (dentist approve), invoices, lab cases, consents, intake, X-rays, clinical notes; har section role ke hisaab se (locked section = saaf note, page crash nahi)
- ✅ Parity fix: server me generic GET /:table/:id missing tha (demo me tha) — joda gaya
- Smoke: dono build PASS, server API 28/28 PASS (temp DB port 4022), demo api-demo jsdom run-test 16/16 PASS. Deploy nahi hua — parent karega. Visual browser click-through + iPhone render abhi baki (parent/founder).

## Anupama personalized tenant (30 Nov 2026, research/47 — founder order "mano wo apni client hai")
- ✅ Tenant 4 `anupama` (Dr Anupama's Dental & Facial Aesthetics, Vaishali Nagar Jaipur) seed me: apni settings (17 services — dental + facial aesthetics, sab price null = "Price on consultation", koi fake price/review/patient nahi), dentist Dr. Anupama Soni (MDS Gold Medalist, research/35b facts), demo admin login, khaali patient data
- ✅ Public site switch: demo me `?clinic=anupama` (session-sticky), server me `PUBLIC_TENANT_ID` env — default SmileCraft (tenant 1) bilkul unchanged
- ✅ Price-null support server+demo (sanitizer blank→null; Services/Home/Book "Price on consultation" dikhate hain, total "confirmed at consultation"); Settings me price blank chhodna = on-consultation
- ✅ Hardcoded SmileCraft visible text settings-driven (Book header/consent, Home badge/CTA, Reviews intro, Portal phone, footer email fallback hata, tab title clinic naam se)
- ✅ 2 parity bug mile+fix: server GET /settings hardcoded tenant 1 tha; demo PUT /settings root-settings ko PUBLIC_TENANT se bandha tha (ab server jaisa tenant-1-specific)
- Smoke: dono build PASS, server API 14/14 PASS (temp DB port 4023, PUBLIC_TENANT_ID=4), demo jsdom run-test 14/14 PASS (Anupama window + default SmileCraft regression). LS key v14→v15. Deploy nahi hua — parent karega. Doctor se confirm baki: prices, timings, photos, phone, email (research/47 list).
