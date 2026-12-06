#!/usr/bin/env node
/*
  convert.js: map Yifan's §12.2 questions into the Critical Lens item schema.

  STATUS: stub. No questions_12_2.* file was in this folder when it was written.

  How to use
  1. Put the question file next to this script as one of:
       questions_12_2.json  array of objects
       questions_12_2.csv   header row + one question per row
     Recognized columns/keys (case-insensitive; first match wins):
       id           id | question_id | number | #
       question     question | prompt | stem | text
       answer       answer | correct | correct_answer | key
       explanation  explanation | rationale | feedback
       difficulty   difficulty | level | tag | difficulty_tag   (easy/medium/hard or 1/2/3)
       options      options | choices  (JSON array, or "A) ...; B) ..." string)
  2. Run:  node convert.js
  3. Output:
       items_imported.json   draft items (format "text", verified false)
       upgrade_candidates.md questions worth turning into visual scenarios
  4. Review by hand. A converted question is not an item yet: someone still has to
     write the AI explanation, decide accurate vs. flawed, and add textbook_evidence.
     Merge into items.json only after that, then run `node build.js`.
*/
'use strict';
const fs = require('fs');
const path = require('path');

const dir = __dirname;
const src = ['questions_12_2.json', 'questions_12_2.csv'].map(f => path.join(dir, f)).find(f => fs.existsSync(f));

if (!src) {
  console.log('No questions_12_2.json or questions_12_2.csv found next to convert.js.');
  console.log('Add the file and run again. See the comment at the top of this script for the expected format.');
  process.exit(0);
}

const rows = src.endsWith('.json') ? JSON.parse(fs.readFileSync(src, 'utf8')) : parseCSV(fs.readFileSync(src, 'utf8'));
const pick = (row, keys) => {
  const k = Object.keys(row).find(x => keys.includes(x.trim().toLowerCase()));
  return k == null ? '' : String(row[k] ?? '').trim();
};
const DIFF = { easy: 1, medium: 2, hard: 3, '1': 1, '2': 2, '3': 3 };

// Which visual format a question could be upgraded to, by keyword.
const UPGRADES = [
  { format: 'punnett', why: 'cross / ratio question: render as a clickable Punnett square', re: /punnett|ratio|monohybrid|\bf2\b|\bf1\b|offspring|cross(ed)?\b/i },
  { format: 'pedigree', why: 'family / inheritance pattern: render as a pedigree', re: /pedigree|family|carrier|affected|generation/i },
  { format: 'diagram (cross)', why: 'sex-linked: render as an inheritance-arrow diagram', re: /x-linked|sex-linked|hemizygous|\bx chromosome|white[- ]eye|drosophila|hemophilia|color ?blind/i },
  { format: 'diagram (cell)', why: 'codominance / gene products: render as a cell-surface diagram', re: /codominan|blood (type|group)|antigen|\bmn\b|\babo\b/i },
  { format: 'chart', why: 'phenotype distribution: render as a bar chart', re: /incomplete dominance|snapdragon|pink|lethal|percent|proportion|how many/i },
  { format: 'diagram (flowchart)', why: 'procedure: render as a decision flowchart', re: /test cross|testcross|unknown genotype|determine the genotype/i }
];

const items = [], candidates = [];
rows.forEach((row, i) => {
  const qid = pick(row, ['id', 'question_id', 'number', '#']) || String(i + 1);
  const question = pick(row, ['question', 'prompt', 'stem', 'text']);
  if (!question) return;
  const answer = pick(row, ['answer', 'correct', 'correct_answer', 'key']);
  const explanation = pick(row, ['explanation', 'rationale', 'feedback']);
  const diffRaw = pick(row, ['difficulty', 'level', 'tag', 'difficulty_tag']).toLowerCase();
  const id = `12.2-import-${String(qid).padStart(2, '0')}`;
  items.push({
    id,
    concept: 'TODO',
    learning_objective: 'TODO',
    scenario: question,
    format: 'text',
    visual_spec: { type: 'text', claims: [{ id: 'claim-1', text: answer ? `TODO: AI explanation of "${answer}"` : 'TODO: AI explanation' }] },
    visual_spec_correct: null,
    is_flawed: null,
    error_target: 'claim-1',
    alt_targets: [],
    misconception: 'TODO',
    misconception_tag: 'TODO',
    principle: 'TODO',
    principle_ids: [],
    correction: explanation || 'TODO',
    textbook_evidence: 'TODO: cite §12.2',
    verify_claims: [],
    difficulty: DIFF[diffRaw] || 2,
    variant_of: null,
    verified: false,
    source: { file: path.basename(src), question_id: qid, original_difficulty_tag: diffRaw || null, answer }
  });
  const hits = UPGRADES.filter(u => u.re.test(question + ' ' + answer + ' ' + explanation));
  if (hits.length) candidates.push({ id, question, hits });
});

fs.writeFileSync(path.join(dir, 'items_imported.json'), JSON.stringify({ items }, null, 2));
const md = ['# Upgrade candidates', '', `${candidates.length} of ${items.length} imported questions could become visual scenarios.`, '',
  ...candidates.map(c => `- **${c.id}**: ${c.question.replace(/\s+/g, ' ').slice(0, 160)}\n  - ${c.hits.map(h => `${h.format}: ${h.why}`).join('\n  - ')}`)];
fs.writeFileSync(path.join(dir, 'upgrade_candidates.md'), md.join('\n') + '\n');
console.log(`Converted ${items.length} questions -> items_imported.json; ${candidates.length} upgrade candidates -> upgrade_candidates.md`);

function parseCSV(text) {
  const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); out.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); out.push(row); }
  const [head, ...body] = out.filter(r => r.some(x => x.trim()));
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.replace(/^﻿/, ''), r[i] ?? ''])));
}
