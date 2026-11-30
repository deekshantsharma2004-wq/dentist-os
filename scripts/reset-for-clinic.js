#!/usr/bin/env node
// Reset a DEMO database to a clean production database for a real clinic.
// STOP THE SERVER FIRST (it holds the DB in memory and will overwrite this).
// Usage:
//   ADMIN_EMAIL=owner@clinic.in ADMIN_PASSWORD='StrongPass123' node scripts/reset-for-clinic.js
// The old DB is kept as db.json.demo-backup (never deleted).
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DENTOS_DB_PATH || path.join(__dirname, '..', 'server', 'db.json');
if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD env vars first.');
  process.exit(1);
}
if (String(process.env.ADMIN_PASSWORD).length < 10) {
  console.error('ADMIN_PASSWORD must be at least 10 characters.');
  process.exit(1);
}
if (fs.existsSync(DB_PATH)) {
  fs.copyFileSync(DB_PATH, DB_PATH + '.demo-backup');
  console.log('Old DB kept as', DB_PATH + '.demo-backup');
}
process.env.NODE_ENV = 'production';
delete process.env.DEMO_SEED;
const { cleanProductionSeed } = require('../server/seed');
fs.writeFileSync(DB_PATH, JSON.stringify(cleanProductionSeed(), null, 2));
console.log('Clean clinic DB written. Start the server and log in with ADMIN_EMAIL — password change will be forced on first login.');
