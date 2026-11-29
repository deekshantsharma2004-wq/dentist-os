# Patient Portal OTP — design & setup (Dentist OS)

**Status: code ready, delivery NOT live until a clinic completes DLT + MSG91 setup.**
Do not tell patients "portal login is live" before a real test SMS is received.

## How it works (implemented in `server/api.js`, mirrored in `api-demo.js`)
1. Patient enters a 10-digit Indian mobile → `POST /portal/otp/request`.
2. Server generates a 6-digit crypto-random code, stores only its SHA-256 hash
   (with a per-process pepper), 5-minute expiry, max 5 wrong attempts,
   60-second resend gap, per-phone + per-IP rate limits.
3. Patient verifies → `POST /portal/otp/verify` → code is burned (one-time use)
   and the portal payload is returned. Clinical notes are never exposed.
4. Phone-only login is retired (`/portal/login` → HTTP 410) — a phone number
   alone must never grant access to clinical records.

## Delivery (MSG91 direct REST — no SDK)
- Endpoint: `POST https://api.msg91.com/api/v5/flow` with `authkey` header.
- Per-clinic config lives in Admin → Integrations → SMS Gateway (MSG91):
  `authKey`, `senderId`, `templateId`. Stored per tenant in the DB
  (masked in API responses; plain at rest today — see security audit C4,
  encrypt before scale).
- **Honest failure:** if any of the three fields is missing, the request
  endpoint returns HTTP 503 with a plain explanation and sends nothing.
  The code is never returned in a production response.
- Dev only: with `ALLOW_DEV_OTP=true` (never in production) the code is
  returned in the response so the flow is testable without SMS.

## DLT checklist (clinic must complete — India)
1. Register the clinic entity on a DLT platform (e.g. via the operator/MSG91).
2. Register the Sender ID (6 chars) for the clinic.
3. Register an OTP template, e.g.:
   `Your Dentist OS verification code is {#var#}. Valid for 5 minutes. Do not share it.`
   Keep the variable as the only dynamic part; get the template approved.
4. Create the matching Flow in MSG91 and copy its Flow/Template ID.
5. Paste Auth Key + Sender ID + Template ID in Admin → Integrations.
6. Send one real test OTP to a clinic-owned number and verify end-to-end
   before telling patients the portal is live.

## Environment
- `OTP_PEPPER` — set a long random secret in production (`.env.example`).
- Tuning knobs: `OTP_TTL_MS`, `OTP_RESEND_MS`, `OTP_MAX_ATTEMPTS`,
  `OTP_REQUEST_LIMIT`, `OTP_IP_LIMIT`, `OTP_VERIFY_IP_LIMIT`, `OTP_WINDOW_MS`.
- Known limits: OTP store is in-memory (single instance; restart clears codes),
  SMS cost is charged by MSG91 per message at the clinic's account.
