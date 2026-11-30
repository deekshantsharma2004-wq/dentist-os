const fs = require('fs');
const path = require('path');

// DENTOS_DB_PATH lets tests / multi-instance deploys point the JSON DB
// somewhere else without touching the repo's server/db.json.
const DB_PATH = process.env.DENTOS_DB_PATH || path.join(__dirname, 'db.json');
const IS_PROD = process.env.NODE_ENV === 'production';

let db = null;
let saveCount = 0;

function load(seedFn) {
  if (fs.existsSync(DB_PATH)) {
    try {
      db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    } catch (e) {
      try { fs.copyFileSync(DB_PATH, DB_PATH + '.corrupt'); } catch (_) {}
      // NEVER silently reseed demo data over a real clinic's database.
      // In production: fail loud and refuse to start (restore from backup).
      // In dev/demo: reseed so local work can continue.
      if (IS_PROD && process.env.ALLOW_DEMO_RESEED !== '1') {
        console.error('[db] FATAL: db.json is corrupted. Refusing to start in production. Restore from a backup (db.json.bak*) or set ALLOW_DEMO_RESEED=1 to force a demo reseed.', e.message);
        process.exit(1);
      }
      console.error('[db] db.json was corrupted; backed up to db.json.corrupt and reseeded (dev mode).', e.message);
      db = typeof seedFn === 'function' ? seedFn() : seedFn;
      save();
    }
  } else {
    db = typeof seedFn === 'function' ? seedFn() : seedFn;
    save();
  }
}

function save() {
  // Atomic write: a crash mid-write corrupts db.json if we write in place.
  const tmp = DB_PATH + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, JSON.stringify(db, null, 2));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, DB_PATH);
  // Rotating backups: keep the last 3 snapshots (every 50 saves) beside the DB.
  saveCount += 1;
  if (saveCount % 50 === 0) {
    try {
      for (let i = 2; i >= 1; i--) {
        const from = DB_PATH + '.bak' + i;
        if (fs.existsSync(from)) fs.copyFileSync(from, DB_PATH + '.bak' + (i + 1));
      }
      fs.copyFileSync(DB_PATH, DB_PATH + '.bak1');
    } catch (_) {}
  }
}

function get() {
  return db;
}

function reset() {
  try { fs.unlinkSync(DB_PATH); } catch (e) {}
  db = null;
}

module.exports = { load, save, get, reset };
