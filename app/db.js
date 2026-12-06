// SQLite storage (Node's built-in node:sqlite, so there is nothing to install).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'instructor')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS classes (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  join_code TEXT NOT NULL UNIQUE,
  instructor_id INTEGER NOT NULL REFERENCES users(id),
  show_unverified INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS enrollments (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, class_id)
);
CREATE INDEX IF NOT EXISTS enrollments_class ON enrollments(class_id);
CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  position INTEGER NOT NULL,
  data TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  verified_by INTEGER REFERENCES users(id),
  verified_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS item_history (
  id INTEGER PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id),
  action TEXT NOT NULL,
  data TEXT,
  user_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS item_history_item ON item_history(item_id);
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  current_item_id TEXT,
  current_route TEXT,
  current_assigned_at TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS attempts_user ON attempts(user_id);
CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY,
  attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES items(id),
  verdict TEXT NOT NULL,
  verdict_correct INTEGER NOT NULL,
  marked_element TEXT NOT NULL,
  mark_correct INTEGER NOT NULL,
  principle_chosen TEXT NOT NULL,
  principle_correct INTEGER NOT NULL,
  cer TEXT NOT NULL,
  cer_revised TEXT,
  misconception_flag TEXT,
  missed INTEGER NOT NULL,
  is_flawed INTEGER NOT NULL,
  difficulty INTEGER NOT NULL,
  routed_by TEXT NOT NULL,
  time_sec INTEGER NOT NULL,
  finalized INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  revised_at TEXT,
  UNIQUE (attempt_id, item_id)
);
CREATE INDEX IF NOT EXISTS results_class ON results(class_id);
CREATE INDEX IF NOT EXISTS results_user ON results(user_id);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

function open(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}

function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

const getSetting = (db, key) => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key); return r ? r.value : null; };
const setSetting = (db, key, value) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);

// First run: load the seed bank from items.json and create the instructor sign-up code.
function seed(db, bankFile) {
  const bank = JSON.parse(fs.readFileSync(bankFile, 'utf8'));
  tx(db, () => {
    if (!getSetting(db, 'principles')) setSetting(db, 'principles', JSON.stringify(bank.principles));
    if (!getSetting(db, 'bank_meta')) setSetting(db, 'bank_meta', JSON.stringify(bank.meta));
    if (!db.prepare('SELECT 1 FROM items LIMIT 1').get()) {
      const ins = db.prepare('INSERT INTO items (id, position, data, verified) VALUES (?, ?, ?, ?)');
      const hist = db.prepare("INSERT INTO item_history (item_id, action, data) VALUES (?, 'seed', ?)");
      bank.items.forEach((it, i) => { ins.run(it.id, i, JSON.stringify(it), it.verified ? 1 : 0); hist.run(it.id, JSON.stringify(it)); });
    }
    if (!getSetting(db, 'instructor_code')) setSetting(db, 'instructor_code', 'INS-' + crypto.randomBytes(5).toString('hex').toUpperCase());
  });
}

module.exports = { open, tx, seed, getSetting, setSetting };
