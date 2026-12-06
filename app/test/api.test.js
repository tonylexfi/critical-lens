// End-to-end API tests: starts the server on a temporary database. Run with `npm test`.
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-test-'));
let srv;

before(async () => {
  srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '..', 'server.js')], {
    env: Object.assign({}, process.env, { PORT, DATABASE_FILE: path.join(tmp, 'test.db'), INSTRUCTOR_CODE: 'INS-TEST' }), stdio: 'pipe'
  });
  await new Promise((resolve, reject) => {
    srv.stdout.on('data', d => String(d).includes('running at') && resolve());
    srv.on('exit', c => reject(new Error('server exited ' + c)));
  });
});
after(() => { srv.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  return async (method, url, body, headers = {}) => {
    const r = await fetch(BASE + url, {
      method, headers: Object.assign(body ? { 'Content-Type': 'application/json' } : {}, cookie ? { Cookie: cookie } : {}, headers),
      body: body ? JSON.stringify(body) : undefined, redirect: 'manual'
    });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, json, text };
  };
}
const CER = { claim: 'The summary confuses genotype and phenotype ratios here.', evidence: 'Claim two says the phenotypes are 1:2:1.', reasoning: 'YY and Yy look the same.', correction: '3 yellow : 1 green' };

let joinCode, classId;
const prof = client(), stu = client(), other = client();

test('instructor registers with the instructor code and creates a class', async () => {
  assert.equal((await prof('POST', '/api/register', { name: 'Prof', email: 'prof@x.edu', password: 'password1', code: 'ins-test' })).json.role, 'instructor');
  const c = await prof('POST', '/api/classes', { name: 'Bio 101' });
  assert.equal(c.status, 201);
  joinCode = c.json.join_code; classId = c.json.id;
});

test('registration rejects bad input and unknown codes', async () => {
  const c = client();
  assert.equal((await c('POST', '/api/register', { name: 'A', email: 'a@x.edu', password: 'short', code: joinCode })).status, 400);
  assert.equal((await c('POST', '/api/register', { name: 'A', email: 'a@x.edu', password: 'password1', code: 'NOPE' })).status, 400);
  assert.equal((await c('POST', '/api/register', { name: 'A', email: 'prof@x.edu', password: 'password1', code: joinCode })).status, 409);
});

test('student never receives the answer key before answering', async () => {
  assert.equal((await stu('POST', '/api/register', { name: 'Stu', email: 'stu@x.edu', password: 'password1', code: joinCode })).json.role, 'student');
  const s = (await stu('POST', '/api/student/start', {})).json;
  assert.equal(s.phase, 'item');
  assert.equal(s.item.id, '12.2-punnett-01');
  for (const k of ['is_flawed', 'error_target', 'alt_targets', 'correction', 'visual_spec_correct', 'textbook_evidence', 'misconception']) assert.ok(!(k in s.item), k + ' leaked');
});

test('answers are validated, graded on the server and routed to a variant when missed', async () => {
  assert.equal((await stu('POST', '/api/student/answer', { item_id: '12.2-punnett-01', verdict: 'reject', mark: 'claim-2', principle: 'ratios', cer: { claim: 'too short' } })).status, 400);
  assert.equal((await stu('POST', '/api/student/answer', { item_id: '12.2-lethal-09', verdict: 'reject', mark: 'bar-3', principle: 'lethal', cer: CER })).status, 409);
  // Miss item 1 on purpose: accept a flawed item.
  const s = (await stu('POST', '/api/student/answer', { item_id: '12.2-punnett-01', verdict: 'accept', mark: 'cell-r1c1', principle: 'dominance', cer: CER })).json;
  assert.equal(s.phase, 'feedback');
  assert.equal(s.result.verdict_correct, false);
  assert.equal(s.result.misconception_flag, 'genotype-phenotype confusion');
  assert.ok(s.feedback.visual_spec_correct);
  // Reloading shows the same feedback until the student finishes revising.
  assert.equal((await stu('GET', '/api/student/state')).json.phase, 'feedback');
  const n = (await stu('POST', `/api/student/results/${s.result.id}/revise`, { cer_revised: Object.assign({}, CER, { reasoning: CER.reasoning + ' Revised.' }) })).json;
  assert.equal(n.phase, 'item');
  assert.equal(n.item.id, '12.2-punnett-02');
  assert.equal(n.route, 'variant');
  assert.equal((await stu('POST', `/api/student/results/${s.result.id}/revise`, { cer_revised: null })).status, 409);
});

test('a student can finish all items and gets a summary', async () => {
  let s = (await stu('GET', '/api/student/state')).json;
  let guard = 0;
  while (s.phase === 'item' && guard++ < 20) {
    const a = (await stu('POST', '/api/student/answer', { item_id: s.item.id, verdict: 'reject', mark: 'claim-1', principle: 'other', other: 'my words', cer: CER })).json;
    s = (await stu('POST', `/api/student/results/${a.result.id}/revise`, { cer_revised: null })).json;
  }
  assert.equal(s.phase, 'summary');
  assert.equal(s.summary.items_completed, 10);
  assert.equal(s.summary.correct_acceptance_rate, 0);
});

test('roles are enforced', async () => {
  assert.equal((await stu('GET', '/api/items')).status, 403);
  assert.equal((await prof('GET', '/api/student/state')).status, 403);
  assert.equal((await other('GET', '/api/classes')).status, 401);
  const p2 = client();
  await p2('POST', '/api/register', { name: 'Prof2', email: 'p2@x.edu', password: 'password1', code: 'INS-TEST' });
  assert.equal((await p2('GET', `/api/classes/${classId}/dashboard`)).status, 404, 'other instructors cannot see the class');
});

test('CSRF and path traversal are refused', async () => {
  assert.equal((await prof('POST', '/api/classes', { name: 'x' }, { Origin: 'http://evil.example' })).status, 403);
  const r = await fetch(BASE + '/api/classes', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'name=x' });
  assert.equal(r.status, 415);
  for (const p of ['/../server.js', '/%2e%2e/server.js', '/..%2fdb.js']) assert.equal((await prof('GET', p)).status, 404, p);
});

test('instructor dashboard and exports reflect student work', async () => {
  const d = (await prof('GET', `/api/classes/${classId}/dashboard`)).json;
  assert.equal(d.class.students, 1);
  assert.equal(d.overall.items_completed, 11 - 1);
  assert.equal(d.students[0].name, 'Stu');
  assert.ok(d.misconceptions.length > 0);
  const csv = await prof('GET', `/api/classes/${classId}/results.csv`);
  assert.equal(csv.text.trim().split('\r\n').length, 11);
});

test('editing an item revalidates it and clears verification', async () => {
  const items = (await prof('GET', '/api/items')).json;
  const it = items[0].data;
  assert.equal((await prof('POST', `/api/items/${it.id}/verify`, { value: true })).json.verified, true);
  const broken = Object.assign({}, it, { error_target: 'cell-r9c9' });
  const r = await prof('PUT', `/api/items/${it.id}`, { data: broken });
  assert.equal(r.status, 400);
  assert.ok(r.json.details.some(m => m.includes('cell-r9c9')));
  const edited = Object.assign({}, it, { scenario: it.scenario + ' (edited)' });
  const ok = (await prof('PUT', `/api/items/${it.id}`, { data: edited })).json;
  assert.equal(ok.verified, false);
  const copy = Object.assign({}, it, { id: '12.2-copy-11' });
  assert.equal((await prof('POST', '/api/items', { data: copy })).status, 201);
  assert.equal((await prof('POST', '/api/items', { data: copy })).status, 409);
  const hist = (await prof('GET', `/api/items/${it.id}/history`)).json;
  assert.deepEqual(hist.slice(0, 2).map(h => h.action), ['edit', 'verify']);
});

test('classes can withhold unverified items', async () => {
  await prof('PATCH', `/api/classes/${classId}`, { show_unverified: false });
  const s = (await stu('POST', '/api/student/start', {})).json;
  assert.equal(s.phase, 'summary', 'no verified items left, so nothing to play');
});
