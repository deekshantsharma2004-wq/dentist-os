// Smoke test for bot + automations executor. Spawns the real server on a
// scratch port with a COPY of the DB (server/data is untouched by pointing
// PORT only — db.js path is fixed, so we snapshot/restore db.json around it).
// No real WhatsApp send: no Meta credentials exist in seed, so approve must
// fail honestly with 503 and the draft must stay pending.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dbPath = path.join(root, 'server', 'db.json');
const backup = fs.existsSync(dbPath) ? fs.readFileSync(dbPath) : null;
const PORT = 4199;
const base = `http://127.0.0.1:${PORT}/api`;
let pass = 0, fail = 0;
const check = (name, cond) => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`); };

async function call(method, p, body, token) {
  const res = await fetch(base + p, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}

(async () => {
  const srv = spawn('node', ['server/index.js'], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(base + '/settings'); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
    // login as clinic admin (seed demo account — local test only)
    const login = await call('POST', '/auth/login', { email: 'admin@smilecraft.com', password: 'admin123' });
    check('login works', login.status === 200 && !!login.data.token);
    const token = login.data.token;

    // 1. price enquiry -> draft with range, no diagnosis, not sent
    const d1 = await call('POST', '/bot/draft', { phone: '9876500111', text: 'Braces ka price kitna hai?' }, token);
    check('price draft created', d1.status === 201 && d1.data.draft.status === 'pending');
    check('price draft has range + checkup line', /₹.*–.*₹/.test(d1.data.draft.draftText) && /checkup/.test(d1.data.draft.draftText));
    check('draft never claims doctor', !/main doctor|i am a doctor/i.test(d1.data.draft.draftText));

    // 2. medical -> escalated
    const d2 = await call('POST', '/bot/draft', { phone: '9876500111', text: 'Daant me bahut dard hai, kaunsi dawa lu?' }, token);
    check('medical escalated', d2.data.draft.escalate === true && d2.data.draft.flow === 'medical-escalation');
    check('medical draft names no medicine', !/paracetamol|ibuprofen|antibiotic/i.test(d2.data.draft.draftText));

    // 3. STOP -> 400, no draft
    const d3 = await call('POST', '/bot/draft', { phone: '9876500111', text: 'STOP' }, token);
    check('STOP refused as draft', d3.status === 400);

    // 4. approve without Meta config -> honest 503, draft stays pending
    const ap = await call('POST', `/bot/drafts/${d1.data.draft.id}/approve`, {}, token);
    check('approve without Meta/consent = honest 403/503 (never fake-sent)', [403, 503].includes(ap.status));
    const list = await call('GET', '/bot/drafts?status=pending', null, token);
    check('draft still pending after failed approve', list.data.some(d => d.id === d1.data.draft.id));

    // 5. banned edit blocked
    const ap2 = await call('POST', `/bot/drafts/${d1.data.draft.id}/approve`, { editedText: 'Painless treatment, 100% guarantee!' }, token);
    check('banned-word edit blocked', ap2.status === 400);

    // 6. reject works
    const rj = await call('POST', `/bot/drafts/${d2.data.draft.id}/reject`, {}, token);
    check('reject works', rj.status === 200 && rj.data.draft.status === 'rejected');

    // 7. automations dry-run writes nothing
    const before = (await call('GET', '/bot/drafts', null, token)).data.length;
    const dry = await call('POST', '/jobs/run', { type: 'automations', dryRun: true, limit: 50 }, token);
    check('automations dry-run ok', dry.status === 200 && dry.data.job.type === 'automations');
    const after = (await call('GET', '/bot/drafts', null, token)).data.length;
    check('dry-run created no drafts', before === after);

    // 8. automations run creates approval drafts / honest skips, never fake-sent
    const run = await call('POST', '/jobs/run', { type: 'automations', dryRun: false, limit: 50 }, token);
    check('automations run ok', run.status === 200);
    check('no fake sent without Meta', (run.data.totals.sent || 0) === 0);
    console.log('  totals:', JSON.stringify(run.data.totals), 'reasons:', JSON.stringify(run.data.reasons));

    // 9. banned automation rule cannot be created
    const banned = await call('POST', '/automations', { name: 'Birthday Discount', trigger: 'birthday', action: 'Send 20% off coupon', key: 'birthday_wish', active: true }, token);
    check('banned discount rule refused', banned.status === 400);

    // 10. logs exist for weekly review
    const logs = await call('GET', '/bot/logs', null, token);
    check('bot logs recorded', logs.status === 200 && logs.data.length >= 3);

    // 11. unauthenticated blocked
    const unauth = await call('GET', '/bot/drafts');
    check('unauth blocked', unauth.status === 401);
  } finally {
    srv.kill();
    if (backup) fs.writeFileSync(dbPath, backup);
  }
  console.log(`\n${pass} PASS / ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
