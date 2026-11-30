#!/usr/bin/env node
// Nightly backup for the JSON DB. Usage:
//   node scripts/backup-db.js            # copy db.json -> backups/db-YYYYMMDD-HHmm.json, keep last 14
// Cron example (daily 2 AM IST):  30 20 * * *  cd /path/to/dentist-os && node scripts/backup-db.js
// Restore: stop server, copy chosen backup over db.json (or DENTOS_DB_PATH), start server.
const fs = require('fs');
const path = require('path');

const DB_PATH = process.env.DENTOS_DB_PATH || path.join(__dirname, '..', 'server', 'db.json');
const DIR = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups');
const KEEP = Number(process.env.BACKUP_KEEP || 14);

if (!fs.existsSync(DB_PATH)) { console.error('DB not found:', DB_PATH); process.exit(1); }
// Validate JSON before backing up (never archive a corrupt file as "good").
try { JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); } catch (e) { console.error('DB is corrupt, backup skipped:', e.message); process.exit(1); }

fs.mkdirSync(DIR, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const dest = path.join(DIR, `db-${stamp}.json`);
fs.copyFileSync(DB_PATH, dest);
console.log('Backup written:', dest);

const files = fs.readdirSync(DIR).filter((f) => f.startsWith('db-') && f.endsWith('.json')).sort();
for (const f of files.slice(0, Math.max(0, files.length - KEEP))) {
  fs.unlinkSync(path.join(DIR, f));
  console.log('Pruned old backup:', f);
}
