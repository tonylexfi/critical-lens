// Grading and adaptive routing. Runs on the server so students never receive the answer key.
'use strict';

const MIN_WORDS = 15;
const MAX_TEXT = 4000;
const words = s => (s || '').trim().split(/\s+/).filter(Boolean).length;

// What a student may see before answering: no flaw status, targets, corrections or evidence.
function safeItem(it) {
  return {
    id: it.id, concept: it.concept, learning_objective: it.learning_objective,
    scenario: it.scenario, format: it.format, visual_spec: it.visual_spec, difficulty: it.difficulty
  };
}

// Revealed only after the student has submitted.
function feedback(it, verified) {
  return {
    is_flawed: it.is_flawed, error_target: it.error_target, alt_targets: it.alt_targets || [],
    visual_spec_correct: it.visual_spec_correct || null, correction: it.correction, principle: it.principle,
    principle_ids: it.principle_ids, misconception: it.misconception, textbook_evidence: it.textbook_evidence,
    verified: !!verified
  };
}

const family = it => it.variant_of || it.id;

// pool: available items in bank order; done: this attempt's results in answer order, joined with their items.
function pickNext(pool, done) {
  const seen = new Set(done.map(d => d.item.id));
  const unseen = pool.filter(i => !seen.has(i.id));
  if (!unseen.length) return null;
  const byDiff = (a, b) => a.difficulty - b.difficulty || pool.indexOf(a) - pool.indexOf(b);
  const last = done[done.length - 1];
  if (last && last.missed) {
    // Missed: re-test the same misconception in a different form before moving on.
    const sib = unseen.filter(i => family(i) === family(last.item)).sort(byDiff)[0];
    if (sib) return { item: sib, route: 'variant' };
  }
  const cur = last ? last.item.difficulty : 1;
  const up = unseen.filter(i => i.difficulty >= cur).sort(byDiff)[0];
  return { item: up || unseen.sort(byDiff)[0], route: last ? 'difficulty' : 'start' };
}

function cleanCER(c, needCorrection) {
  if (!c || typeof c !== 'object') throw new Error('Claim, evidence and reasoning are required');
  const out = {};
  for (const k of ['claim', 'evidence', 'reasoning', 'correction']) {
    const v = typeof c[k] === 'string' ? c[k].trim() : '';
    if (v.length > MAX_TEXT) throw new Error(`${k} is too long`);
    out[k] = v;
  }
  if (words(out.claim) + words(out.evidence) + words(out.reasoning) < MIN_WORDS) throw new Error(`Write at least ${MIN_WORDS} words across claim, evidence and reasoning`);
  if (needCorrection && !out.correction) throw new Error('A proposed correction is required when you reject');
  if (!needCorrection) out.correction = '';
  return out;
}

// answer: { verdict, mark, principle, other, cer } as sent by the client. Throws on invalid input.
function grade(it, answer, principles) {
  const verdict = answer.verdict;
  if (verdict !== 'accept' && verdict !== 'reject') throw new Error('Choose accept or reject');
  const mark = typeof answer.mark === 'string' ? answer.mark.slice(0, 100) : '';
  if (!mark) throw new Error('Mark an element first');
  let principleChosen;
  if (answer.principle === 'other') {
    const other = typeof answer.other === 'string' ? answer.other.trim().slice(0, 300) : '';
    if (!other) throw new Error('Describe the principle');
    principleChosen = 'Other: ' + other;
  } else {
    const p = principles.find(x => x.id === answer.principle);
    if (!p) throw new Error('Choose a principle');
    principleChosen = p.label;
  }
  const cer = cleanCER(answer.cer, verdict === 'reject');
  const verdictCorrect = (verdict === 'reject') === it.is_flawed;
  const markCorrect = [it.error_target, ...(it.alt_targets || [])].includes(mark);
  const missed = !verdictCorrect || !markCorrect;
  return {
    verdict, verdict_correct: verdictCorrect, marked_element: mark, mark_correct: markCorrect,
    principle_chosen: principleChosen, principle_correct: it.principle_ids.includes(answer.principle),
    cer, misconception_flag: missed ? it.misconception_tag : null, missed,
    is_flawed: it.is_flawed, difficulty: it.difficulty
  };
}

function summarize(R) {
  const flawed = R.filter(r => r.is_flawed), acc = R.filter(r => !r.is_flawed);
  const rate = (xs, f) => xs.length ? xs.filter(f).length / xs.length : null;
  const flags = {};
  R.filter(r => r.misconception_flag).forEach(r => { (flags[r.misconception_flag] = flags[r.misconception_flag] || []).push(r.item_id); });
  return {
    items_completed: R.length,
    error_detection_rate: rate(flawed, r => r.verdict === 'reject'),
    error_localization_rate: rate(flawed, r => r.verdict === 'reject' && r.mark_correct),
    correct_acceptance_rate: rate(acc, r => r.verdict === 'accept'),
    principle_accuracy: rate(R, r => r.principle_correct),
    revisions_made: R.filter(r => r.cer_revised).length,
    misconceptions_flagged: flags
  };
}

module.exports = { safeItem, feedback, pickNext, grade, cleanCER, summarize, MIN_WORDS };
