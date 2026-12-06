// Critical Lens app server: plain node:http + node:sqlite, no dependencies.
//   PORT            default 3000
//   DATABASE_FILE   default app/data/critical-lens.db
//   INSTRUCTOR_CODE overrides the generated instructor sign-up code
//   COOKIE_SECURE=1 marks session cookies Secure (set this behind HTTPS)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { open, tx, seed, getSetting } = require('./db');
const engine = require('./engine');
const { validateItem } = require('../src/validate');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;
const db = open(process.env.DATABASE_FILE || path.join(__dirname, 'data', 'critical-lens.db'));
seed(db, path.join(ROOT, 'items.json'));
const INSTRUCTOR_CODE = process.env.INSTRUCTOR_CODE || getSetting(db, 'instructor_code');
const SESSION_DAYS = 30;

/* ---------- helpers ---------- */
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = msg => new HttpError(400, msg);
const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const parseItem = row => Object.assign(JSON.parse(row.data), { verified: !!row.verified });
const principles = () => JSON.parse(getSetting(db, 'principles'));

function send(res, status, body, headers = {}) {
  const isStr = typeof body === 'string';
  res.writeHead(status, Object.assign({
    'Content-Type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  }, headers));
  res.end(isStr ? body : JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 1e6) { reject(new HttpError(413, 'Request too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(bad('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
function sessionCookie(token, maxAge) {
  return `cl_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}`;
}

/* ---------- passwords and sessions ---------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [, salt, key] = stored.split('$');
  const a = Buffer.from(key, 'hex'), b = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString().replace('T', ' ').slice(0, 19);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha(token), userId, exp);
  return sessionCookie(token, SESSION_DAYS * 86400);
}
function currentUser(req) {
  const t = cookies(req).cl_session;
  if (!t) return null;
  return db.prepare(`SELECT u.id, u.email, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha(t), now()) || null;
}

// Simple in-memory brake on password guessing: 20 tries per IP per 15 minutes.
const tries = new Map();
function throttle(req) {
  const ip = req.socket.remoteAddress, t = Date.now(), e = tries.get(ip);
  if (!e || e.reset < t) { tries.set(ip, { n: 1, reset: t + 15 * 6e4 }); return; }
  if (++e.n > 20) throw new HttpError(429, 'Too many attempts. Try again in a few minutes.');
}

/* ---------- auth routes ---------- */
async function register(req) {
  throttle(req);
  const b = await readJson(req);
  const name = String(b.name || '').trim().slice(0, 80);
  const email = String(b.email || '').trim().toLowerCase().slice(0, 200);
  const password = String(b.password || '');
  const code = String(b.code || '').trim().toUpperCase();
  if (!name) throw bad('Enter your name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad('Enter a valid email');
  if (password.length < 8) throw bad('Password must be at least 8 characters');
  let role, classRow = null;
  if (code && code === INSTRUCTOR_CODE.toUpperCase()) role = 'instructor';
  else {
    classRow = db.prepare('SELECT id FROM classes WHERE join_code = ?').get(code);
    if (!classRow) throw bad('That class code was not found. Ask your instructor for it.');
    role = 'student';
  }
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'An account with that email already exists. Sign in instead.');
  const cookie = tx(db, () => {
    const { lastInsertRowid: uid } = db.prepare('INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)').run(email, name, hashPassword(password), role);
    if (classRow) db.prepare('INSERT INTO enrollments (user_id, class_id) VALUES (?, ?)').run(uid, classRow.id);
    return createSession(uid);
  });
  return { status: 201, body: { role }, headers: { 'Set-Cookie': cookie } };
}

async function login(req) {
  throttle(req);
  const b = await readJson(req);
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(b.email || '').trim().toLowerCase());
  if (!u || !checkPassword(String(b.password || ''), u.password_hash)) throw new HttpError(401, 'Wrong email or password');
  return { body: { role: u.role }, headers: { 'Set-Cookie': createSession(u.id) } };
}

async function joinClass(req, user) {
  const code = String((await readJson(req)).code || '').trim().toUpperCase();
  const c = db.prepare('SELECT id, name FROM classes WHERE join_code = ?').get(code);
  if (!c) throw bad('That class code was not found');
  db.prepare('INSERT OR IGNORE INTO enrollments (user_id, class_id) VALUES (?, ?)').run(user.id, c.id);
  return { body: { class: c } };
}

/* ---------- student routes ---------- */
function studentClass(user) {
  const c = db.prepare(`SELECT c.* FROM enrollments e JOIN classes c ON c.id = e.class_id
    WHERE e.user_id = ? ORDER BY e.created_at DESC LIMIT 1`).get(user.id);
  if (!c) throw new HttpError(409, 'You are not in a class yet');
  return c;
}
function pool(cls) {
  return db.prepare(`SELECT * FROM items WHERE active = 1 ${cls.show_unverified ? '' : 'AND verified = 1'} ORDER BY position`).all().map(parseItem);
}
function resultOut(r) {
  return Object.assign({}, r, {
    verdict_correct: !!r.verdict_correct, mark_correct: !!r.mark_correct, principle_correct: !!r.principle_correct,
    missed: !!r.missed, is_flawed: !!r.is_flawed, finalized: !!r.finalized,
    cer: JSON.parse(r.cer), cer_revised: r.cer_revised ? JSON.parse(r.cer_revised) : null
  });
}
const attemptResults = id => db.prepare('SELECT * FROM results WHERE attempt_id = ? ORDER BY id').all(id).map(resultOut);
const itemById = id => { const r = db.prepare('SELECT * FROM items WHERE id = ?').get(id); return r ? parseItem(r) : null; };

function studentState(user) {
  const cls = studentClass(user);
  const base = { class: { id: cls.id, name: cls.name }, principles: principles(), min_words: engine.MIN_WORDS, user: { name: user.name } };
  const att = db.prepare('SELECT * FROM attempts WHERE user_id = ? AND class_id = ? ORDER BY id DESC LIMIT 1').get(user.id, cls.id);
  if (!att) return Object.assign(base, { phase: 'intro', total: pool(cls).length });
  const R = attemptResults(att.id);
  const items = pool(cls);
  const total = R.length + items.filter(i => !R.some(r => r.item_id === i.id)).length;
  const prog = { attempt_id: att.id, done: R.length, total };
  if (att.finished_at) return Object.assign(base, prog, { phase: 'summary', summary: engine.summarize(R), results: R.map(r => Object.assign(r, { concept: (itemById(r.item_id) || {}).concept })) });
  const pending = R.find(r => !r.finalized);
  if (pending) {
    const it = itemById(pending.item_id);
    return Object.assign(base, prog, { phase: 'feedback', item: engine.safeItem(it), result: pending, feedback: engine.feedback(it, it.verified), seen: R.length });
  }
  let cur = att.current_item_id && items.find(i => i.id === att.current_item_id);
  if (!cur) {
    const next = engine.pickNext(items, R.map(r => ({ item: itemById(r.item_id), missed: r.missed })));
    if (!next) {
      db.prepare('UPDATE attempts SET finished_at = ?, current_item_id = NULL WHERE id = ?').run(now(), att.id);
      return studentState(user);
    }
    cur = next.item;
    db.prepare('UPDATE attempts SET current_item_id = ?, current_route = ?, current_assigned_at = ? WHERE id = ?').run(cur.id, next.route, now(), att.id);
    att.current_route = next.route;
  }
  return Object.assign(base, prog, { phase: 'item', item: engine.safeItem(cur), route: att.current_route, seen: R.length + 1 });
}

function startAttempt(user) {
  const cls = studentClass(user);
  db.prepare("UPDATE attempts SET finished_at = COALESCE(finished_at, datetime('now')) WHERE user_id = ? AND class_id = ?").run(user.id, cls.id);
  db.prepare('INSERT INTO attempts (user_id, class_id) VALUES (?, ?)').run(user.id, cls.id);
  return studentState(user);
}

async function answer(req, user) {
  const b = await readJson(req);
  const cls = studentClass(user);
  const att = db.prepare('SELECT * FROM attempts WHERE user_id = ? AND class_id = ? AND finished_at IS NULL ORDER BY id DESC LIMIT 1').get(user.id, cls.id);
  if (!att || att.current_item_id !== b.item_id) throw new HttpError(409, 'This case is no longer current. Reload the page.');
  const it = itemById(att.current_item_id);
  let g;
  try { g = engine.grade(it, b, principles()); } catch (e) { throw bad(e.message); }
  const timeSec = Math.max(0, Math.round((Date.now() - Date.parse(att.current_assigned_at.replace(' ', 'T') + 'Z')) / 1000));
  tx(db, () => {
    db.prepare(`INSERT INTO results (attempt_id, user_id, class_id, item_id, verdict, verdict_correct, marked_element, mark_correct,
      principle_chosen, principle_correct, cer, misconception_flag, missed, is_flawed, difficulty, routed_by, time_sec)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      att.id, user.id, cls.id, it.id, g.verdict, +g.verdict_correct, g.marked_element, +g.mark_correct,
      g.principle_chosen, +g.principle_correct, JSON.stringify(g.cer), g.misconception_flag, +g.missed, +g.is_flawed,
      g.difficulty, att.current_route || 'start', timeSec);
    db.prepare('UPDATE attempts SET current_item_id = NULL WHERE id = ?').run(att.id);
  });
  return { body: studentState(user) };
}

async function revise(req, user, id) {
  const b = await readJson(req);
  const r = db.prepare('SELECT * FROM results WHERE id = ? AND user_id = ?').get(Number(id), user.id);
  if (!r) throw new HttpError(404, 'Result not found');
  if (r.finalized) throw new HttpError(409, 'This answer has already been finalized');
  let revised = null;
  if (b.cer_revised) { try { revised = engine.cleanCER(b.cer_revised, false); } catch (e) { throw bad(e.message); } revised.correction = String(b.cer_revised.correction || '').trim().slice(0, 4000); }
  db.prepare("UPDATE results SET cer_revised = ?, finalized = 1, revised_at = datetime('now') WHERE id = ?").run(revised ? JSON.stringify(revised) : null, r.id);
  return { body: studentState(user) };
}

/* ---------- instructor routes ---------- */
function ownClass(user, id) {
  const c = db.prepare('SELECT * FROM classes WHERE id = ? AND instructor_id = ?').get(Number(id), user.id);
  if (!c) throw new HttpError(404, 'Class not found');
  return c;
}
function newJoinCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    const code = Array.from(crypto.randomBytes(6), x => alphabet[x % alphabet.length]).join('');
    if (!db.prepare('SELECT 1 FROM classes WHERE join_code = ?').get(code)) return code;
  }
}
const classOut = c => ({ id: c.id, name: c.name, join_code: c.join_code, show_unverified: !!c.show_unverified, created_at: c.created_at,
  students: db.prepare('SELECT COUNT(*) n FROM enrollments WHERE class_id = ?').get(c.id).n });

function dashboard(cls) {
  const students = db.prepare(`SELECT u.id, u.name, u.email, e.created_at joined FROM enrollments e JOIN users u ON u.id = e.user_id
    WHERE e.class_id = ? ORDER BY u.name`).all(cls.id);
  const R = db.prepare('SELECT * FROM results WHERE class_id = ? ORDER BY id').all(cls.id).map(resultOut);
  const items = db.prepare('SELECT * FROM items ORDER BY position').all().map(parseItem);
  const rate = (xs, f) => xs.length ? xs.filter(f).length / xs.length : null;
  const mis = {};
  R.filter(r => r.misconception_flag).forEach(r => {
    const m = mis[r.misconception_flag] = mis[r.misconception_flag] || { tag: r.misconception_flag, count: 0, students: new Set(), items: new Set() };
    m.count++; m.students.add(r.user_id); m.items.add(r.item_id);
  });
  return {
    class: classOut(cls),
    overall: engine.summarize(R),
    misconceptions: Object.values(mis).map(m => ({ tag: m.tag, count: m.count, students: m.students.size, items: [...m.items] })).sort((a, b) => b.count - a.count),
    students: students.map(s => {
      const mine = R.filter(r => r.user_id === s.id);
      const last = mine[mine.length - 1];
      return Object.assign(s, engine.summarize(mine), {
        attempts: db.prepare('SELECT COUNT(*) n FROM attempts WHERE user_id = ? AND class_id = ?').get(s.id, cls.id).n,
        last_active: last ? last.created_at : null
      });
    }),
    items: items.map(it => {
      const mine = R.filter(r => r.item_id === it.id);
      return {
        id: it.id, concept: it.concept, is_flawed: it.is_flawed, difficulty: it.difficulty, verified: it.verified, n: mine.length,
        verdict_accuracy: rate(mine, r => r.verdict_correct), mark_accuracy: rate(mine, r => r.mark_correct),
        principle_accuracy: rate(mine, r => r.principle_correct), revision_rate: rate(mine, r => r.cer_revised),
        avg_time_sec: mine.length ? Math.round(mine.reduce((a, r) => a + r.time_sec, 0) / mine.length) : null
      };
    })
  };
}

function classResults(cls, userId) {
  const rows = db.prepare(`SELECT r.*, u.name student_name, u.email student_email FROM results r JOIN users u ON u.id = r.user_id
    WHERE r.class_id = ? ${userId ? 'AND r.user_id = ?' : ''} ORDER BY r.id`).all(...(userId ? [cls.id, Number(userId)] : [cls.id]));
  return rows.map(resultOut);
}

function resultsCsv(rows) {
  const cols = ['created_at', 'student_name', 'student_email', 'attempt_id', 'item_id', 'is_flawed', 'difficulty', 'routed_by', 'verdict', 'verdict_correct',
    'marked_element', 'mark_correct', 'principle_chosen', 'principle_correct', 'misconception_flag', 'time_sec',
    'claim', 'evidence', 'reasoning', 'correction', 'revised_claim', 'revised_evidence', 'revised_reasoning', 'revised_correction'];
  // Leading = + - @ would be read as a formula by spreadsheets; prefix with a quote.
  const cell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const lines = rows.map(r => {
    const rv = r.cer_revised || {};
    const flat = Object.assign({}, r, r.cer, { revised_claim: rv.claim, revised_evidence: rv.evidence, revised_reasoning: rv.reasoning, revised_correction: rv.correction });
    return cols.map(c => cell(flat[c])).join(',');
  });
  return '﻿' + [cols.join(','), ...lines].join('\r\n');
}

function itemOut(row) {
  const u = id => id ? (db.prepare('SELECT name FROM users WHERE id = ?').get(id) || {}).name || null : null;
  return { data: parseItem(row), verified: !!row.verified, verified_by: u(row.verified_by), verified_at: row.verified_at,
    active: !!row.active, updated_by: u(row.updated_by), updated_at: row.updated_at, position: row.position };
}
function checkItem(data, isNew) {
  const ids = new Set(db.prepare('SELECT id FROM items').all().map(r => r.id));
  if (isNew) ids.add(data.id);
  const errs = validateItem(data, { ids, principleIds: new Set(principles().map(p => p.id)) });
  if (errs.length) { const e = bad('The item has problems'); e.details = errs; throw e; }
}

async function saveItem(req, user, id) {
  const { data } = await readJson(req);
  if (!data || typeof data !== 'object') throw bad('Send { data: item }');
  const isNew = !id;
  if (isNew && db.prepare('SELECT 1 FROM items WHERE id = ?').get(data.id)) throw new HttpError(409, `An item with id ${data.id} already exists`);
  if (!isNew && data.id !== id) throw bad('The id of an existing item cannot change. Duplicate it instead.');
  const row = isNew ? null : db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!isNew && !row) throw new HttpError(404, 'Item not found');
  checkItem(data, isNew);
  // Any change to content needs a fresh human check against the textbook.
  const clean = Object.assign({}, data, { verified: false });
  const json = JSON.stringify(clean);
  tx(db, () => {
    if (isNew) {
      const pos = (db.prepare('SELECT MAX(position) m FROM items').get().m ?? -1) + 1;
      db.prepare('INSERT INTO items (id, position, data, verified, updated_by, updated_at) VALUES (?, ?, ?, 0, ?, ?)').run(data.id, pos, json, user.id, now());
    } else {
      const changed = JSON.stringify(Object.assign(JSON.parse(row.data), { verified: false })) !== json;
      if (!changed) return;
      db.prepare('UPDATE items SET data = ?, verified = 0, verified_by = NULL, verified_at = NULL, updated_by = ?, updated_at = ? WHERE id = ?').run(json, user.id, now(), id);
    }
    db.prepare('INSERT INTO item_history (item_id, action, data, user_id) VALUES (?, ?, ?, ?)').run(data.id, isNew ? 'create' : 'edit', json, user.id);
  });
  return { status: isNew ? 201 : 200, body: itemOut(db.prepare('SELECT * FROM items WHERE id = ?').get(data.id)) };
}

async function setItemFlag(req, user, id, field) {
  const b = await readJson(req);
  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id);
  if (!row) throw new HttpError(404, 'Item not found');
  const on = !!b.value;
  tx(db, () => {
    if (field === 'verified') {
      db.prepare('UPDATE items SET verified = ?, verified_by = ?, verified_at = ? WHERE id = ?').run(+on, on ? user.id : null, on ? now() : null, id);
      db.prepare('INSERT INTO item_history (item_id, action, data, user_id) VALUES (?, ?, ?, ?)').run(id, on ? 'verify' : 'unverify', String(b.note || '').slice(0, 1000) || null, user.id);
    } else {
      db.prepare('UPDATE items SET active = ? WHERE id = ?').run(+on, id);
      db.prepare('INSERT INTO item_history (item_id, action, user_id) VALUES (?, ?, ?)').run(id, on ? 'restore' : 'archive', user.id);
    }
  });
  return { body: itemOut(db.prepare('SELECT * FROM items WHERE id = ?').get(id)) };
}

/* ---------- routing ---------- */
const routes = [];
const route = (method, pattern, role, fn) => routes.push({ method, re: new RegExp('^' + pattern + '$'), role, fn });

route('POST', '/api/register', null, req => register(req));
route('POST', '/api/login', null, req => login(req));
route('POST', '/api/logout', 'any', req => {
  const t = cookies(req).cl_session;
  if (t) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(t));
  return { body: { ok: true }, headers: { 'Set-Cookie': sessionCookie('', 0) } };
});
route('GET', '/api/me', 'any', (req, u) => ({ body: u }));
route('POST', '/api/join', 'student', joinClass);

route('GET', '/api/student/state', 'student', (req, u) => ({ body: studentState(u) }));
route('POST', '/api/student/start', 'student', (req, u) => ({ body: startAttempt(u) }));
route('POST', '/api/student/answer', 'student', answer);
route('POST', '/api/student/results/(\\d+)/revise', 'student', (req, u, id) => revise(req, u, id));

route('GET', '/api/principles', 'instructor', () => ({ body: principles() }));
route('GET', '/api/instructor/code', 'instructor', () => ({ body: { code: INSTRUCTOR_CODE } }));
route('GET', '/api/classes', 'instructor', (req, u) => ({ body: db.prepare('SELECT * FROM classes WHERE instructor_id = ? ORDER BY id').all(u.id).map(classOut) }));
route('POST', '/api/classes', 'instructor', async (req, u) => {
  const name = String((await readJson(req)).name || '').trim().slice(0, 120);
  if (!name) throw bad('Give the class a name');
  const { lastInsertRowid } = db.prepare('INSERT INTO classes (name, join_code, instructor_id) VALUES (?, ?, ?)').run(name, newJoinCode(), u.id);
  return { status: 201, body: classOut(db.prepare('SELECT * FROM classes WHERE id = ?').get(lastInsertRowid)) };
});
route('PATCH', '/api/classes/(\\d+)', 'instructor', async (req, u, id) => {
  const c = ownClass(u, id), b = await readJson(req);
  if (typeof b.show_unverified === 'boolean') db.prepare('UPDATE classes SET show_unverified = ? WHERE id = ?').run(+b.show_unverified, c.id);
  if (typeof b.name === 'string' && b.name.trim()) db.prepare('UPDATE classes SET name = ? WHERE id = ?').run(b.name.trim().slice(0, 120), c.id);
  return { body: classOut(db.prepare('SELECT * FROM classes WHERE id = ?').get(c.id)) };
});
route('GET', '/api/classes/(\\d+)/dashboard', 'instructor', (req, u, id) => ({ body: dashboard(ownClass(u, id)) }));
route('GET', '/api/classes/(\\d+)/students/(\\d+)', 'instructor', (req, u, id, sid) => {
  const c = ownClass(u, id);
  const rows = classResults(c, sid).map(r => Object.assign(r, { concept: (itemById(r.item_id) || {}).concept }));
  return { body: { results: rows } };
});
route('GET', '/api/classes/(\\d+)/results\\.json', 'instructor', (req, u, id) => {
  const c = ownClass(u, id);
  return { body: { class: classOut(c), exported_at: new Date().toISOString(), results: classResults(c) }, headers: { 'Content-Disposition': `attachment; filename="critical-lens-class-${c.id}.json"` } };
});
route('GET', '/api/classes/(\\d+)/results\\.csv', 'instructor', (req, u, id) => {
  const c = ownClass(u, id);
  return { body: resultsCsv(classResults(c)), headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="critical-lens-class-${c.id}.csv"` } };
});

route('GET', '/api/items', 'instructor', () => ({ body: db.prepare('SELECT * FROM items ORDER BY position').all().map(itemOut) }));
route('GET', '/api/items/export', 'instructor', () => ({
  body: { meta: JSON.parse(getSetting(db, 'bank_meta')), principles: principles(), items: db.prepare('SELECT * FROM items WHERE active = 1 ORDER BY position').all().map(parseItem) },
  headers: { 'Content-Disposition': 'attachment; filename="items.json"' }
}));
route('POST', '/api/items', 'instructor', (req, u) => saveItem(req, u, null));
route('PUT', '/api/items/([A-Za-z0-9._-]+)', 'instructor', (req, u, id) => saveItem(req, u, id));
route('POST', '/api/items/([A-Za-z0-9._-]+)/verify', 'instructor', (req, u, id) => setItemFlag(req, u, id, 'verified'));
route('POST', '/api/items/([A-Za-z0-9._-]+)/active', 'instructor', (req, u, id) => setItemFlag(req, u, id, 'active'));
route('GET', '/api/items/([A-Za-z0-9._-]+)/history', 'instructor', (req, u, id) => ({
  body: db.prepare(`SELECT h.id, h.action, h.data, h.created_at, u.name user_name FROM item_history h LEFT JOIN users u ON u.id = h.user_id
    WHERE h.item_id = ? ORDER BY h.id DESC`).all(id)
}));

/* ---------- static files ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const SHARED = { '/render.js': path.join(ROOT, 'src', 'render.js'), '/render.css': path.join(ROOT, 'src', 'render.css') };
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin'
};

function serveStatic(req, res, user) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') { res.writeHead(302, { Location: !user ? '/login.html' : user.role === 'instructor' ? '/instructor.html' : '/student.html' }); return res.end(); }
  const file = SHARED[p] || path.join(PUBLIC, path.normalize(p).replace(/^([/\\])+/, ''));
  if (!SHARED[p] && !file.startsWith(PUBLIC + path.sep)) return send(res, 404, 'Not found');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found');
    res.writeHead(200, Object.assign({ 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }, SECURITY));
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, currentUser(req));
    const m = routes.map(r => ({ r, m: r.method === req.method && url.pathname.match(r.re) })).find(x => x.m);
    if (!m) throw new HttpError(404, 'Not found');
    // CSRF: state-changing requests must be JSON from this origin (browsers can't send that cross-site without CORS).
    if (req.method !== 'GET') {
      if (!(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, 'Send JSON');
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, 'Cross-origin request refused');
    }
    const user = m.r.role ? currentUser(req) : null;
    if (m.r.role && !user) throw new HttpError(401, 'Please sign in');
    if (m.r.role && m.r.role !== 'any' && user.role !== m.r.role) throw new HttpError(403, 'Not allowed for your account');
    const out = await m.r.fn(req, user, ...m.m.slice(1));
    send(res, out.status || 200, out.body, out.headers);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    send(res, status, { error: status === 500 ? 'Something went wrong on the server' : e.message, details: e.details });
  }
});

server.listen(PORT, () => {
  console.log(`Critical Lens running at http://localhost:${PORT}`);
  console.log(`Instructor sign-up code: ${INSTRUCTOR_CODE}${process.env.INSTRUCTOR_CODE ? ' (from INSTRUCTOR_CODE)' : ' (generated; set INSTRUCTOR_CODE to choose your own)'}`);
});
