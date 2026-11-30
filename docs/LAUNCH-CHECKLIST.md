# Dentist OS — Real Clinic Launch Checklist (Day-1)

## Pehle (paperwork — sabse lamba time yahi leta hai)
- [ ] Meta Business account + WhatsApp Cloud API: clinic ka apna number, phoneNumberId + permanent token + app secret (Admin → Integrations → WhatsApp)
- [ ] WhatsApp message templates Meta se approve (reminder + recall) — 24h window ke bahar template hi jata hai
- [ ] MSG91: DLT entity + sender ID + OTP template approve (portal login iske bina nahi chalega — portal = Phase 2 samjho)
- [ ] Razorpay: clinic KYC + keys + **webhook secret** (bina iske payment auto-Paid nahi hoga)
- [ ] Domain + HTTPS (SSL) ready

## Server setup (developer/agency)
- [ ] Production deploy: `NODE_ENV=production`, `DENTOS_DB_PATH` persistent disk par, `TRUST_PROXY=1`
- [ ] Clean DB: `ADMIN_EMAIL` + `ADMIN_PASSWORD` env set karke pehla boot, ya `scripts/reset-for-clinic.js` (server band karke)
- [ ] `PUBLIC_TENANT_ID` sahi clinic par set — site kholkar dekho: **apni clinic ka naam dikh raha hai?**
- [ ] `CRON_SECRET` set + scheduler `POST /api/jobs/run` (reminders ke liye)
- [ ] Backup cron: `node scripts/backup-db.js` roz raat + ek restore drill karke dekho
- [ ] `/api/health` check

## Clinic setup (Admin panel)
- [ ] Settings: clinic naam, address, phone, timings, services + daam, GSTIN (billing profile)
- [ ] Website Mgr: hero/FAQ/photos apne wale — DEMO badge wali photos hatao, "demo clinic" wala FAQ text badlo
- [ ] Staff accounts banao (har bande ka apna login), temp password do
- [ ] Purane patients: CSV import (dry-run pehle)
- [ ] Integrations test button — "configured, not live-tested" ka matlab hai keys daali hain, live test baki hai

## Pehla din (live test — bina iske "live" mat bolo)
- [ ] Ek asli booking website se → Admin me dikhi → confirm call
- [ ] Ek asli WhatsApp reminder apne number par (consent wala patient)
- [ ] Ek chhota Razorpay payment (₹1 test) → invoice auto-Paid hua?
- [ ] Ek OTP login patient portal par (MSG91 ready ho tab)
- [ ] Staff SOP (docs/STAFF-SOP-HINDI.md) sabko samjhao

## Sach jo clinic ko pehle din bata dena hai
- WhatsApp/OTP/Razorpay setup me din lagte hain — pehle hafte ye manual rahenge
- Booking website se "request" aati hai, clinic confirm karta hai
- Data ek server file me hai (JSON) — backup roz hota hai, Postgres upgrade Phase 11 me hai
