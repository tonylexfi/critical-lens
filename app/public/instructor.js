// Instructor pages: class dashboard and item editor.
(function () {
  'use strict';
  const { render, esc, rich } = window.CLRender;
  const { api, toast, download, pct } = window.CL;
  const dash = document.getElementById('tab-dash'), itemsTab = document.getElementById('tab-items');
  const dlg = document.getElementById('dlg');
  const fmtDate = s => s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';

  /* ---------- tabs ---------- */
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    dash.hidden = b.dataset.tab !== 'dash'; itemsTab.hidden = b.dataset.tab !== 'items';
    if (b.dataset.tab === 'items' && !ED.items) loadItems();
    try { localStorage.setItem('cl-tab', b.dataset.tab); } catch (e) { /* storage unavailable */ }
  }));

  function ask(title, bodyHtml, okLabel) {
    return new Promise(resolve => {
      dlg.innerHTML = `<form method="dialog"><h3 style="margin:0 0 8px">${esc(title)}</h3>${bodyHtml}
        <div class="next-row"><button class="btn" value="cancel">Cancel</button><button class="btn btn-primary" value="ok">${esc(okLabel)}</button></div></form>`;
      // Resolve from the submit itself: the dialog's close event is not dispatched reliably in background tabs.
      let settled = false;
      const done = v => { if (!settled) { settled = true; resolve(v); } };
      dlg.querySelector('form').addEventListener('submit', e => done(e.submitter && e.submitter.value === 'ok' ? dlg : null));
      dlg.oncancel = () => done(null);
      dlg.onclose = () => done(null);
      dlg.showModal();
      const first = dlg.querySelector('input, textarea'); if (first) first.focus();
    });
  }

  /* ---------- Classes dashboard ---------- */
  const D = { classes: [], current: null, data: null, student: null };

  async function loadClasses(selectId) {
    D.classes = await api('GET', '/api/classes');
    D.current = selectId || (D.current && D.current.id) || (D.classes[0] && D.classes[0].id) || null;
    D.current = D.classes.find(c => c.id === D.current) || null;
    if (D.current) D.data = await api('GET', `/api/classes/${D.current.id}/dashboard`);
    drawDash();
  }

  async function newClass() {
    const d = await ask('New class', '<label class="f" for="cn">Class name</label><input type="text" id="cn" placeholder="e.g. BIO 101 Section 2">', 'Create class');
    if (!d) return;
    try { const c = await api('POST', '/api/classes', { name: d.querySelector('#cn').value }); await loadClasses(c.id); toast('Class created'); }
    catch (e) { toast(e.message); }
  }

  function drawDash() {
    if (!D.classes.length) {
      dash.innerHTML = `<section class="hero card"><h1>Create your first class</h1>
        <p>Each class gets a join code. Students create their account with it, and their answers show up here.</p>
        <button class="btn btn-primary" id="nc" type="button">New class</button></section>`;
      dash.querySelector('#nc').addEventListener('click', newClass);
      return;
    }
    const d = D.data, c = d.class, o = d.overall;
    const link = `${location.origin}/login.html?code=${c.join_code}`;
    dash.innerHTML = `
      <div class="row" style="margin-bottom:14px">
        <label for="cls" class="sr-only">Class</label>
        <select id="cls" style="width:auto;min-width:220px">${D.classes.map(x => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <button class="btn btn-sm" id="nc" type="button">New class</button>
        <span class="spacer"></span>
        <button class="btn btn-sm" id="ex-csv" type="button">Export CSV</button>
        <button class="btn btn-sm" id="ex-json" type="button">Export JSON</button>
      </div>
      <div class="card">
        <div class="row">
          <div><div class="note">Join code</div><span class="code">${esc(c.join_code)}</span></div>
          <div style="flex:1;min-width:240px"><div class="note">Sign-up link for students</div>
            <div class="row"><input type="text" readonly value="${esc(link)}" id="jl" style="flex:1"><button class="btn btn-sm" id="copy" type="button">Copy</button></div></div>
        </div>
        <label class="row" style="margin-top:12px;font-size:14px"><input type="checkbox" id="unv" ${c.show_unverified ? 'checked' : ''}>
          Include items not yet verified against the textbook <span class="note">(turn off once your items are checked)</span></label>
      </div>
      <div class="stats">
        <div class="stat"><div class="v">${c.students}</div><div class="k">Students enrolled · ${o.items_completed} answers</div></div>
        <div class="stat"><div class="v">${pct(o.error_detection_rate)}</div><div class="k">Error detection (flawed outputs rejected)</div></div>
        <div class="stat"><div class="v">${pct(o.correct_acceptance_rate)}</div><div class="k">Correct acceptance (accurate outputs accepted)</div></div>
      </div>
      <h3 class="section-title">Misconceptions flagged</h3>
      <div class="card">${d.misconceptions.length ? `<div class="tbl-wrap"><table class="res"><thead><tr><th>Misconception</th><th class="num-cell">Times</th><th class="num-cell">Students</th><th>Cases</th></tr></thead>
        <tbody>${d.misconceptions.map(m => `<tr><td><b>${esc(m.tag)}</b></td><td class="num-cell">${m.count}</td><td class="num-cell">${m.students}</td><td>${m.items.map(esc).join(', ')}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="empty">Nothing flagged yet.</p>'}</div>
      <h3 class="section-title">Students</h3>
      <div class="card">${d.students.length ? `<div class="tbl-wrap"><table class="res"><thead><tr><th>Name</th><th class="num-cell">Answers</th><th class="num-cell">Detection</th><th class="num-cell">Acceptance</th><th class="num-cell">Pinpointed</th><th class="num-cell">Principle</th><th>Flags</th><th>Last active</th></tr></thead>
        <tbody>${d.students.map(s => `<tr class="click ${D.student === s.id ? 'active' : ''}" data-sid="${s.id}" tabindex="0"><td><b>${esc(s.name)}</b><div class="note">${esc(s.email)}</div></td>
          <td class="num-cell">${s.items_completed}</td><td class="num-cell">${pct(s.error_detection_rate)}</td><td class="num-cell">${pct(s.correct_acceptance_rate)}</td>
          <td class="num-cell">${pct(s.error_localization_rate)}</td><td class="num-cell">${pct(s.principle_accuracy)}</td>
          <td>${Object.keys(s.misconceptions_flagged).map(k => `<span class="pill pill-warn">${esc(k)}</span>`).join(' ')}</td><td class="note">${fmtDate(s.last_active)}</td></tr>`).join('')}</tbody></table></div>`
        : `<p class="empty">No students yet. Share the join code or link above.</p>`}</div>
      <div id="drill"></div>
      <h3 class="section-title">Cases</h3>
      <div class="card"><div class="tbl-wrap"><table class="res"><thead><tr><th>Case</th><th>Type</th><th class="num-cell">Answers</th><th class="num-cell">Verdict right</th><th class="num-cell">Mark right</th><th class="num-cell">Principle right</th><th class="num-cell">Revised</th><th class="num-cell">Avg time</th></tr></thead>
        <tbody>${d.items.map(i => `<tr><td><b>${esc(i.concept)}</b><div class="note">${esc(i.id)} · d${i.difficulty} ${i.verified ? '<span class="pill pill-ok">verified</span>' : '<span class="pill pill-warn">unverified</span>'}</div></td>
          <td>${i.is_flawed ? 'flawed' : 'accurate'}</td><td class="num-cell">${i.n}</td><td class="num-cell">${pct(i.verdict_accuracy)}</td><td class="num-cell">${pct(i.mark_accuracy)}</td>
          <td class="num-cell">${pct(i.principle_accuracy)}</td><td class="num-cell">${pct(i.revision_rate)}</td><td class="num-cell">${i.avg_time_sec == null ? 'n/a' : i.avg_time_sec + 's'}</td></tr>`).join('')}</tbody></table></div></div>`;
    dash.querySelector('#cls').addEventListener('change', e => { D.student = null; loadClasses(Number(e.target.value)); });
    dash.querySelector('#nc').addEventListener('click', newClass);
    dash.querySelector('#copy').addEventListener('click', () => { navigator.clipboard.writeText(link).then(() => toast('Link copied'), () => toast('Select the link and copy it')); });
    dash.querySelector('#unv').addEventListener('change', async e => {
      try { await api('PATCH', `/api/classes/${c.id}`, { show_unverified: e.target.checked }); toast(e.target.checked ? 'Unverified items included' : 'Only verified items will be served'); }
      catch (err) { toast(err.message); e.target.checked = !e.target.checked; }
    });
    dash.querySelector('#ex-csv').addEventListener('click', () => exportResults('csv'));
    dash.querySelector('#ex-json').addEventListener('click', () => exportResults('json'));
    dash.querySelectorAll('tr[data-sid]').forEach(tr => {
      const open = () => showStudent(Number(tr.dataset.sid));
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
    });
    if (D.student) showStudent(D.student);
  }

  async function exportResults(kind) {
    const c = D.data.class, r = await fetch(`/api/classes/${c.id}/results.${kind}`, { credentials: 'same-origin' });
    if (!r.ok) return toast('Export failed');
    download(`critical-lens-${c.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.${kind}`, await r.text(), kind === 'csv' ? 'text/csv' : 'application/json');
  }

  async function showStudent(sid) {
    D.student = sid;
    dash.querySelectorAll('tr[data-sid]').forEach(tr => tr.classList.toggle('active', Number(tr.dataset.sid) === sid));
    const s = D.data.students.find(x => x.id === sid);
    const { results } = await api('GET', `/api/classes/${D.data.class.id}/students/${sid}`);
    const cer = c => c ? `<p style="margin:2px 0"><b>Claim:</b> ${esc(c.claim)}</p><p style="margin:2px 0"><b>Evidence:</b> ${esc(c.evidence)}</p><p style="margin:2px 0"><b>Reasoning:</b> ${esc(c.reasoning)}</p>${c.correction ? `<p style="margin:2px 0"><b>Correction:</b> ${esc(c.correction)}</p>` : ''}` : '';
    const box = dash.querySelector('#drill');
    box.innerHTML = `<h3 class="section-title">${esc(s.name)}: all answers <button class="btn btn-sm" id="close-drill" type="button">Close</button></h3>
      <div class="card">${results.length ? `<div class="tbl-wrap"><table class="res"><thead><tr><th>When</th><th>Case</th><th>Verdict</th><th>Mark</th><th>Principle</th><th>Justification</th><th>Revision</th></tr></thead>
      <tbody>${results.map(r => `<tr><td class="note">${fmtDate(r.created_at)}<br>round ${r.attempt_id}</td><td><b>${esc(r.concept || r.item_id)}</b><div class="note">${esc(r.item_id)} · ${r.time_sec}s</div></td>
        <td>${r.verdict_correct ? '✓' : '✗'} ${r.verdict}</td><td>${r.mark_correct ? '✓' : '✗'} <span class="note">${esc(r.marked_element)}</span></td>
        <td>${r.principle_correct ? '✓' : '✗'} <span class="note">${esc(r.principle_chosen)}</span></td>
        <td style="min-width:240px">${cer(r.cer)}</td><td style="min-width:200px">${r.cer_revised ? cer(r.cer_revised) : '<span class="note">kept original</span>'}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="empty">No answers yet.</p>'}</div>`;
    box.querySelector('#close-drill').addEventListener('click', () => { D.student = null; box.innerHTML = ''; drawDash(); });
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- Item editor ---------- */
  const ED = { items: null, sel: null, isNew: false, principles: [] };

  async function loadItems(selectId) {
    [ED.items, ED.principles] = await Promise.all([api('GET', '/api/items'), api('GET', '/api/principles')]);
    if (selectId) ED.sel = selectId;
    if (!ED.sel && ED.items.length) ED.sel = ED.items[0].data.id;
    ED.isNew = false;
    drawItems();
  }

  function drawItems() {
    const cur = ED.items.find(i => i.data.id === ED.sel);
    const verifiedN = ED.items.filter(i => i.verified && i.active).length, activeN = ED.items.filter(i => i.active).length;
    itemsTab.innerHTML = `
      <div class="row" style="margin-bottom:14px">
        <span class="note">${verifiedN} of ${activeN} active items verified against the textbook.</span>
        <span class="spacer"></span>
        <button class="btn btn-sm" id="exp" type="button">Download items.json</button>
      </div>
      <div class="editor">
        <div class="card item-list" role="list">${ED.items.map(i => `<button type="button" role="listitem" data-id="${esc(i.data.id)}" aria-current="${i.data.id === ED.sel && !ED.isNew}">
          <div class="t">${esc(i.data.concept)}</div>
          <div class="s">${esc(i.data.id)} · ${i.data.is_flawed ? 'flawed' : 'accurate'} · d${i.data.difficulty}</div>
          <div>${i.verified ? '<span class="pill pill-ok">verified</span>' : '<span class="pill pill-warn">unverified</span>'} ${i.active ? '' : '<span class="pill">archived</span>'}</div>
        </button>`).join('')}</div>
        <div id="ed"></div>
      </div>`;
    itemsTab.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => { ED.sel = b.dataset.id; ED.isNew = false; drawItems(); }));
    itemsTab.querySelector('#exp').addEventListener('click', async () => {
      const r = await fetch('/api/items/export', { credentials: 'same-origin' });
      download('items.json', await r.text(), 'application/json');
    });
    drawEditor(ED.isNew ? ED.draft : cur);
  }

  function drawEditor(entry) {
    const box = itemsTab.querySelector('#ed');
    if (!entry) { box.innerHTML = '<p class="empty card">Select an item.</p>'; return; }
    const it = entry.data, isNew = ED.isNew;
    const json = JSON.stringify(Object.assign({}, it, { verified: undefined }), null, 2);
    box.innerHTML = `<div class="card">
      <div class="row">
        <h2 style="margin:0;font-size:18px">${isNew ? 'New item' : esc(it.concept)}</h2>
        ${isNew ? '' : entry.verified ? `<span class="pill pill-ok">verified by ${esc(entry.verified_by || '?')} · ${fmtDate(entry.verified_at)}</span>` : '<span class="pill pill-warn">unverified</span>'}
        <span class="spacer"></span>
        ${isNew ? '' : `<button class="btn btn-sm" id="dup" type="button">Duplicate</button>
          <button class="btn btn-sm" id="arch" type="button">${entry.active ? 'Archive' : 'Restore'}</button>
          <button class="btn btn-sm ${entry.verified ? '' : 'btn-primary'}" id="ver" type="button">${entry.verified ? 'Mark unverified' : 'Mark verified…'}</button>`}
      </div>
      ${!isNew && !entry.verified && (it.verify_claims || []).length ? `<div class="evidence" style="margin-top:12px;font-family:var(--font-ui);font-size:14px"><b>To check against §12.2 before verifying:</b><ul style="margin:4px 0 0">${it.verify_claims.map(c => `<li>${rich(c)}</li>`).join('')}</ul></div>` : ''}
      <h3 class="section-title">Preview</h3>
      <div class="preview-grid" id="pv"></div>
      <h3 class="section-title">Item data <span class="note" style="font-weight:400">· JSON. Superscripts as X^w, L^M, c^{ch}. Saving clears verification.</span></h3>
      <textarea class="json" id="json" spellcheck="false" aria-label="Item JSON">${esc(json)}</textarea>
      <div class="err" id="ed-err" role="alert"></div>
      <div class="next-row">
        ${isNew ? '<button class="btn" id="cancel" type="button">Cancel</button>' : ''}
        <button class="btn" id="check" type="button">Update preview</button>
        <button class="btn btn-primary" id="save" type="button">${isNew ? 'Create item' : 'Save changes'}</button>
      </div>
      ${isNew ? '' : '<h3 class="section-title">History</h3><ul class="history" id="hist"><li class="note">Loading…</li></ul>'}
    </div>`;
    const ta = box.querySelector('#json');
    const preview = () => {
      const err = box.querySelector('#ed-err'); err.textContent = '';
      let d;
      try { d = JSON.parse(ta.value); } catch (e) { err.textContent = 'JSON syntax error: ' + e.message; return null; }
      try {
        box.querySelector('#pv').innerHTML = `<div><h4 class="note" style="margin:0 0 6px">As students see it ${d.is_flawed ? '(flawed)' : '(accurate)'}</h4><div class="ai-card">${render(d.visual_spec, {})}</div></div>` +
          (d.visual_spec_correct ? `<div><h4 class="note" style="margin:0 0 6px">Accurate version (shown at feedback)</h4><div class="ai-card">${render(d.visual_spec_correct, {})}</div></div>` : '');
        box.querySelectorAll('#pv .ai-card:first-of-type [data-target]').forEach(el => el.classList.toggle('is-answer', el.dataset.target === d.error_target));
      } catch (e) { err.textContent = 'Preview failed: ' + e.message + '. Check visual_spec.'; }
      return d;
    };
    preview();
    let t; ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(preview, 500); });
    box.querySelector('#check').addEventListener('click', preview);
    box.querySelector('#save').addEventListener('click', async e => {
      const d = preview(); if (!d) return;
      e.target.disabled = true;
      try {
        await api(isNew ? 'POST' : 'PUT', isNew ? '/api/items' : `/api/items/${encodeURIComponent(it.id)}`, { data: d });
        toast(isNew ? 'Item created' : 'Saved. It now needs verifying again.');
        await loadItems(d.id);
      } catch (err) {
        box.querySelector('#ed-err').innerHTML = esc(err.message) + (err.details ? `<ul>${err.details.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
        e.target.disabled = false;
      }
    });
    if (isNew) { box.querySelector('#cancel').addEventListener('click', () => { ED.isNew = false; drawItems(); }); return; }
    box.querySelector('#dup').addEventListener('click', () => {
      ED.isNew = true;
      ED.draft = { data: Object.assign({}, it, { id: it.id + '-copy', variant_of: it.variant_of || it.id }) };
      drawItems();
    });
    box.querySelector('#arch').addEventListener('click', async () => {
      await api('POST', `/api/items/${encodeURIComponent(it.id)}/active`, { value: !entry.active });
      toast(entry.active ? 'Archived: students will no longer get this item' : 'Restored'); loadItems(it.id);
    });
    box.querySelector('#ver').addEventListener('click', async () => {
      if (entry.verified) { await api('POST', `/api/items/${encodeURIComponent(it.id)}/verify`, { value: false }); toast('Marked unverified'); return loadItems(it.id); }
      const d = await ask('Mark as verified', `<p>Confirm you checked every claim in this item, and its feedback evidence, against the §12.2 text.</p>
        <label class="f" for="vn">Note (optional)</label><textarea id="vn" rows="3" placeholder="e.g. Checked against Figure 12.10; notation matches."></textarea>`, 'Mark verified');
      if (!d) return;
      await api('POST', `/api/items/${encodeURIComponent(it.id)}/verify`, { value: true, note: d.querySelector('#vn').value });
      toast('Verified'); loadItems(it.id);
    });
    api('GET', `/api/items/${encodeURIComponent(it.id)}/history`).then(h => {
      box.querySelector('#hist').innerHTML = h.map(x => `<li><b>${esc(x.action)}</b> · ${fmtDate(x.created_at)}${x.user_name ? ' · ' + esc(x.user_name) : ''}${x.action === 'verify' && x.data ? ` · <span class="note">${esc(x.data)}</span>` : ''}</li>`).join('') || '<li class="note">No history.</li>';
    });
  }

  /* ---------- boot ---------- */
  CL.header('instructor').then(() => loadClasses()).then(() => {
    let tab = null; try { tab = localStorage.getItem('cl-tab'); } catch (e) { /* storage unavailable */ }
    if (tab === 'items') document.querySelector('[data-tab="items"]').click();
  }).catch(e => { if (e.message !== 'wrong page') toast(e.message); });
})();
