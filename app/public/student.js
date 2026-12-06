// Student workbench. The server owns the answer key: it sends one case at a time,
// grades each submission and decides what comes next.
(function () {
  'use strict';
  const { render, describeTarget, esc, rich } = window.CLRender;
  const { api, toast, pct } = window.CL;
  const app = document.getElementById('app');
  const $ = s => app.querySelector(s);
  let S = null;          // last state from the server
  let A = null;          // the answer being built for the current case

  function progress() {
    const label = document.getElementById('prog-label'), fill = document.getElementById('prog-fill');
    if (!S || S.phase === 'intro') { label.textContent = 'Not started'; fill.style.width = '0'; return; }
    label.textContent = S.phase === 'summary' ? `Complete · ${S.done} of ${S.total}` : `Case ${S.seen} of ${S.total}`;
    fill.style.width = (S.total ? 100 * S.done / S.total : 0) + '%';
  }

  function show(state) {
    S = state;
    document.getElementById('class-name').textContent = `${state.class.name} · Biology 2e §12.2`;
    progress();
    if (state.phase === 'intro') intro();
    else if (state.phase === 'item') caseScreen(false);
    else if (state.phase === 'feedback') { caseScreen(true); feedback(); }
    else summary();
    window.scrollTo({ top: 0 });
  }

  async function call(method, url, body, btn) {
    if (btn) btn.disabled = true;
    try { return await api(method, url, body); }
    catch (e) { toast(e.message); if (btn) btn.disabled = false; throw e; }
  }

  /* ---------- Intro ---------- */
  function intro() {
    app.innerHTML = `<section class="hero card">
      <h1>Can you catch the AI?</h1>
      <p>You'll review ${S.total} explanations and diagrams written by an AI tutor about Mendelian inheritance (OpenStax Biology 2e, §12.2). Some are accurate. Some contain <b>one</b> conceptual error. You won't be told which.</p>
      <ol>
        <li><b>Decide</b>: accept it as accurate, or reject it.</li>
        <li><b>Mark</b> the faulty part (or, if you accept, the part that carries the key reasoning). Click a Punnett cell, a pedigree symbol, an arrow, a bar or a sentence.</li>
        <li><b>Name the principle</b> involved.</li>
        <li><b>Justify</b> with Claim, Evidence and Reasoning, and propose a correction if you rejected.</li>
        <li>Then you'll see textbook-grounded feedback and get one chance to <b>revise</b>.</li>
      </ol>
      <p class="note">Your answers are saved as you go, so you can stop and come back later. Your instructor can see them.</p>
      <button class="btn btn-primary" id="start" type="button" ${S.total ? '' : 'disabled'}>Start the first case</button>
      ${S.total ? '' : '<p class="note">There are no cases available in your class yet.</p>'}
    </section>`;
    $('#start').addEventListener('click', e => call('POST', '/api/student/start', {}, e.target).then(show));
  }

  /* ---------- Case screen ---------- */
  function cerFields(prefix, v, showCorrection) {
    v = v || {};
    return `
      <label class="f" for="${prefix}claim">Claim <span>· your judgment in one sentence</span></label>
      <textarea id="${prefix}claim" rows="2">${esc(v.claim || '')}</textarea>
      <label class="f" for="${prefix}evidence">Evidence <span>· what in the visual or text</span></label>
      <textarea id="${prefix}evidence" rows="2">${esc(v.evidence || '')}</textarea>
      <label class="f" for="${prefix}reasoning">Reasoning <span>· which principle connects them</span></label>
      <textarea id="${prefix}reasoning" rows="3">${esc(v.reasoning || '')}</textarea>
      <div class="corr-wrap" ${showCorrection ? '' : 'hidden'}>
        <label class="f" for="${prefix}correction">Proposed correction <span>· required when you reject</span></label>
        <textarea id="${prefix}correction" rows="2">${esc(v.correction || '')}</textarea>
      </div>`;
  }

  function caseScreen(locked) {
    const it = S.item, r = S.result;
    A = { verdict: null, mark: null, principle: '', other: '' };
    const routeNote = !locked && S.route === 'variant' ? '<p class="note">This case revisits an idea from your previous answer in a different form.</p>' : '';
    const opts = `<option value="">Choose a principle…</option>` + S.principles.map(p => `<option value="${p.id}" title="${esc(p.detail)}">${esc(p.label)}</option>`).join('') + '<option value="other">Other (describe)</option>';
    app.innerHTML = `
      <div class="grid">
        <section class="card">
          <div class="case-head"><span class="chip">${esc(it.concept)}</span></div>
          <p class="lo">Learning objective: ${esc(it.learning_objective)}</p>
          ${routeNote}
          <p class="scenario">${rich(it.scenario)}</p>
          <div class="ai-card">
            <div class="ai-tag">AI tutor output</div>
            <div id="case-visual" class="${locked ? '' : 'interactive'}">${render(it.visual_spec, { interactive: !locked, ids: true })}</div>
          </div>
          <div class="mark-hint" id="mark-hint" aria-live="polite">${locked ? '' : 'Make your decision in step 1, then mark the visual or text.'}</div>
        </section>
        <aside class="steps" aria-label="Your critique">
          <div class="step" id="s1"><h3><span class="num">1</span> Verdict</h3>
            <div class="choice" role="group" aria-label="Verdict">
              <button type="button" data-v="accept" aria-pressed="false">Accept<small>as accurate</small></button>
              <button type="button" data-v="reject" aria-pressed="false">Reject<small>contains an error</small></button>
            </div></div>
          <div class="step locked" id="s2"><h3><span class="num">2</span> <span id="s2-title">Mark it</span></h3>
            <div class="note" id="s2-body">Click an element in the case on the left. Keyboard: Tab to it, then Enter.</div></div>
          <div class="step locked" id="s3"><h3><span class="num">3</span> Principle</h3>
            <label class="f" for="principle" id="s3-label">Which principle does it violate?</label>
            <select id="principle">${opts}</select>
            <input type="text" id="principle-other" placeholder="Describe the principle" hidden aria-label="Other principle"></div>
          <div class="step locked" id="s4"><h3><span class="num">4</span> Claim · Evidence · Reasoning</h3>
            ${cerFields('', locked ? r.cer : null, locked ? r.verdict === 'reject' : false)}
            <div class="wc" id="wc"></div>
            <div class="submit-row"><span class="req" id="req"></span>
              <button class="btn btn-primary" type="button" id="submit" disabled>Submit critique</button></div></div>
        </aside>
      </div>
      <section id="feedback" hidden></section>`;
    if (locked) return showSubmitted();
    wire();
  }

  // Read-only view of an answer already submitted (after a reload during feedback).
  function showSubmitted() {
    const r = S.result;
    $('#s1').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === r.verdict)));
    $('#s2-body').innerHTML = `Marked: <strong>${esc(describeTarget(S.item.visual_spec, r.marked_element))}</strong>`;
    $('#principle').outerHTML = `<p style="margin:4px 0 0">${esc(r.principle_chosen)}</p>`;
    app.querySelectorAll('#s4 textarea').forEach(t => { t.disabled = true; });
    ['#s1', '#s2', '#s3', '#s4'].forEach(id => { $(id).classList.remove('locked'); $(id).classList.add('done'); $(id).style.opacity = '.75'; });
    $('#submit').hidden = true; $('#wc').hidden = true; $('#req').textContent = 'Submitted';
    app.querySelectorAll('#case-visual .sel').forEach(el => el.classList.toggle('is-selected', el.dataset.target === r.marked_element));
  }

  function wire() {
    const vis = $('#case-visual');
    $('#s1').querySelectorAll('button[data-v]').forEach(b => b.addEventListener('click', () => setVerdict(b.dataset.v)));
    const pick = el => {
      if (!A.verdict) { toast('Choose Accept or Reject first.'); return; }
      setMark(el.dataset.target, el.dataset.label);
    };
    vis.addEventListener('click', e => { const el = e.target.closest('.sel'); if (el) pick(el); });
    vis.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const el = e.target.closest('.sel'); if (!el) return;
      e.preventDefault(); pick(el);
    });
    $('#principle').addEventListener('change', e => {
      A.principle = e.target.value;
      $('#principle-other').hidden = e.target.value !== 'other';
      if (e.target.value === 'other') $('#principle-other').focus();
      refresh();
    });
    $('#principle-other').addEventListener('input', e => { A.other = e.target.value; refresh(); });
    ['claim', 'evidence', 'reasoning', 'correction'].forEach(k => $('#' + k).addEventListener('input', refresh));
    $('#submit').addEventListener('click', submit);
    refresh();
  }

  function setVerdict(v) {
    A.verdict = v;
    $('#s1').querySelectorAll('button[data-v]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
    const reject = v === 'reject';
    $('#s2-title').textContent = reject ? 'Mark the faulty part' : 'Mark the key reasoning';
    if (!A.mark) $('#s2-body').textContent = reject ? 'Click the one element (cell, symbol, arrow, bar or sentence) that is wrong.' : 'Click the one element that carries the key reasoning that makes this correct.';
    $('#s3-label').textContent = reject ? 'Which principle does it violate?' : 'Which principle makes it correct?';
    $('.corr-wrap').hidden = !reject;
    refresh();
  }

  function setMark(target, label) {
    A.mark = target;
    $('#case-visual').querySelectorAll('.sel').forEach(el => {
      const on = el.dataset.target === target;
      el.classList.toggle('is-selected', on);
      if (el.hasAttribute('aria-pressed')) el.setAttribute('aria-pressed', String(on));
    });
    $('#s2-body').innerHTML = `Marked: <strong>${esc(label)}</strong><br><span class="note">Click another element to change it.</span>`;
    $('#mark-hint').innerHTML = `Marked: <strong>${esc(label)}</strong>`;
    refresh();
  }

  const words = s => (s || '').trim().split(/\s+/).filter(Boolean).length;
  function readCER(prefix) {
    const g = k => ((app.querySelector('#' + (prefix || '') + k) || {}).value || '').trim();
    return { claim: g('claim'), evidence: g('evidence'), reasoning: g('reasoning'), correction: g('correction') };
  }

  function refresh() {
    const cer = readCER(), min = S.min_words;
    const n = words(cer.claim) + words(cer.evidence) + words(cer.reasoning);
    const principleOk = A.principle && (A.principle !== 'other' || A.other.trim());
    const corrOk = A.verdict !== 'reject' || cer.correction.length > 0;
    const steps = [!!A.verdict, !!A.mark, !!principleOk, n >= min && corrOk];
    ['#s1', '#s2', '#s3', '#s4'].forEach((id, i) => {
      $(id).classList.toggle('done', steps[i]);
      $(id).classList.toggle('locked', i > 0 && !steps.slice(0, i).every(Boolean));
    });
    $('#wc').textContent = `${n} / ${min} words across Claim, Evidence and Reasoning`;
    $('#wc').classList.toggle('ok', n >= min);
    const missing = [];
    if (!A.verdict) missing.push('verdict'); if (!A.mark) missing.push('mark');
    if (!principleOk) missing.push('principle'); if (n < min) missing.push(`${min - n} more words`);
    if (!corrOk) missing.push('correction');
    $('#req').textContent = missing.length ? 'Still needed: ' + missing.join(', ') : 'Ready to submit.';
    $('#submit').disabled = missing.length > 0;
  }

  async function submit(e) {
    const body = { item_id: S.item.id, verdict: A.verdict, mark: A.mark, principle: A.principle, other: A.other, cer: readCER() };
    const next = await call('POST', '/api/student/answer', body, e.target);
    S = next; progress();
    showSubmitted();
    feedback();
  }

  /* ---------- Feedback and revision ---------- */
  function paint(container, mark, answers) {
    container.querySelectorAll('.sel').forEach(el => {
      el.classList.toggle('is-selected', !!mark && el.dataset.target === mark);
      el.classList.toggle('is-answer', answers.includes(el.dataset.target));
    });
  }

  function feedback() {
    const it = S.item, r = S.result, f = S.feedback, fb = document.getElementById('feedback');
    const keyLabel = describeTarget(it.visual_spec, f.error_target);
    const atStake = S.principles.filter(p => f.principle_ids.includes(p.id)).map(p => p.label).join(' / ');
    fb.hidden = false;
    fb.innerHTML = `<div class="card">
      <h2 style="margin:0 0 12px;font-size:18px">Feedback</h2>
      <div class="fb-head">
        <div class="verdict ${r.verdict_correct ? 'ok' : 'bad'}"><b>Verdict</b><p>You chose <em>${r.verdict === 'reject' ? 'Reject' : 'Accept'}</em>. ${f.is_flawed ? 'This output contained an error.' : 'This output was accurate.'}</p></div>
        <div class="verdict ${r.mark_correct ? 'ok' : 'bad'}"><b>Marked element</b><p>${r.mark_correct ? 'You marked the right element.' : `The ${f.is_flawed ? 'error' : 'key reasoning'} is in: ${esc(keyLabel.replace(/\.$/, ''))}.`}</p></div>
        <div class="verdict ${r.principle_correct ? 'ok' : 'bad'}"><b>Principle</b><p>${r.principle_correct ? 'Matches the principle at stake.' : `The principle at stake: ${esc(atStake)}.`}</p></div>
      </div>
      <div class="legend-row"><span><i class="sw sw-you"></i>Your mark</span><span><i class="sw sw-ans"></i>${f.is_flawed ? 'Where the error is / what changed' : 'Key reasoning'}</span></div>
      <div class="side ${f.is_flawed ? '' : 'single'}">
        <div><h4>${f.is_flawed ? 'What the AI produced' : 'What the AI produced (accurate)'}</h4><div class="ai-card" id="fb-shown">${render(it.visual_spec, {})}</div></div>
        ${f.is_flawed ? `<div><h4>Accurate version</h4><div class="ai-card" id="fb-correct">${render(f.visual_spec_correct, {})}</div></div>` : ''}
      </div>
      <dl class="explain">
        <div>
          <dt>${f.is_flawed ? 'Correction' : 'Why it holds up'}</dt><dd>${rich(f.correction)}</dd>
          <dt>Principle</dt><dd>${rich(f.principle)}</dd>
          ${f.is_flawed ? `<dt>Misconception behind the error</dt><dd>${rich(f.misconception)}</dd>` : ''}
        </div>
        <div><dt>Textbook evidence</dt><dd class="evidence">${rich(f.textbook_evidence)}</dd>
          ${f.verified ? '' : '<dd class="note">This case has not yet been checked against the textbook by your instructor.</dd>'}</div>
      </dl>
      <div class="revise" id="revise">
        <h3 style="margin:0 0 4px;font-size:15px">Revise your justification (one chance)</h3>
        <p class="note" style="margin:0 0 8px">Your first answer is saved. Edit your Claim–Evidence–Reasoning in light of the feedback, or keep it as is.</p>
        <div class="cer-grid">${cerFields('rv-', r.cer, true)}</div>
        <div class="next-row">
          <button class="btn" type="button" id="keep">Keep my original and continue</button>
          <button class="btn btn-primary" type="button" id="save-rev">Save revision and continue</button>
        </div>
      </div>
    </div>`;
    paint(fb.querySelector('#fb-shown'), r.marked_element, [f.error_target]);
    if (f.is_flawed) paint(fb.querySelector('#fb-correct'), null, [f.error_target]);
    const url = `/api/student/results/${r.id}/revise`;
    fb.querySelector('#keep').addEventListener('click', e => call('POST', url, { cer_revised: null }, e.target).then(show));
    fb.querySelector('#save-rev').addEventListener('click', e => call('POST', url, { cer_revised: readCER('rv-') }, e.target).then(show));
    fb.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- Summary ---------- */
  function summary() {
    const sm = S.summary, R = S.results || [];
    const flawedN = R.filter(r => r.is_flawed).length, accN = R.length - flawedN;
    const flags = Object.entries(sm.misconceptions_flagged);
    app.innerHTML = `<section class="hero card" style="max-width:900px">
      <h1>Session summary</h1>
      <div class="stats">
        <div class="stat"><div class="v">${pct(sm.error_detection_rate)}</div><div class="k">Error detection: flawed outputs you rejected (${flawedN} flawed)</div></div>
        <div class="stat"><div class="v">${pct(sm.correct_acceptance_rate)}</div><div class="k">Correct acceptance: accurate outputs you accepted (${accN} accurate)</div></div>
        <div class="stat"><div class="v">${pct(sm.error_localization_rate)}</div><div class="k">Errors rejected <em>and</em> pinpointed</div></div>
      </div>
      <h3 class="section-title">Ideas to review</h3>
      ${flags.length ? `<ul>${flags.map(([k, ids]) => `<li><b>${esc(k)}</b> (${ids.length} case${ids.length > 1 ? 's' : ''})</li>`).join('')}</ul>` : '<p class="note">None. Every verdict and mark was on target.</p>'}
      <h3 class="section-title">Your answers</h3>
      <div class="tbl-wrap"><table class="res">
        <thead><tr><th>#</th><th>Concept</th><th>Verdict</th><th>Mark</th><th>Principle</th><th>Revised</th><th>Time</th></tr></thead>
        <tbody>${R.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.concept || r.item_id)}</td>
          <td>${r.verdict_correct ? '✓' : '✗'} ${r.verdict}</td><td>${r.mark_correct ? '✓' : '✗'}</td>
          <td>${r.principle_correct ? '✓' : '✗'}</td><td>${r.cer_revised ? 'yes' : 'no'}</td><td>${r.time_sec}s</td></tr>`).join('')}</tbody>
      </table></div>
      <div class="next-row"><button class="btn btn-primary" type="button" id="again">Start a new round</button></div>
    </section>`;
    $('#again').addEventListener('click', e => call('POST', '/api/student/start', {}, e.target).then(show));
  }

  CL.header('student').then(() => api('GET', '/api/student/state')).then(show).catch(e => {
    if (e.status === 409) app.innerHTML = `<section class="hero card"><h1>Join a class</h1><p>${esc(e.message)}. Enter the code your instructor gave you.</p>
      <input type="text" id="jc" style="text-transform:uppercase;max-width:240px"> <button class="btn btn-primary" id="jbtn" type="button">Join</button></section>`;
    const j = document.getElementById('jbtn');
    if (j) j.addEventListener('click', () => call('POST', '/api/join', { code: document.getElementById('jc').value }, j).then(() => api('GET', '/api/student/state')).then(show));
  });
})();
