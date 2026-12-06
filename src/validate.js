// Item validation shared by build.js (offline pages) and the app server.
'use strict';

const TYPES = ['punnett', 'pedigree', 'flowchart', 'bar', 'cell', 'cross', 'text'];
const FORMATS = ['punnett', 'pedigree', 'diagram', 'chart', 'text'];

// Mirrors the target ids produced by src/render.js.
function targets(s) {
  const t = new Set((s.claims || []).map(c => c.id));
  if (s.type === 'punnett') s.cells.forEach((r, i) => r.forEach((_, k) => t.add(`cell-r${i + 1}c${k + 1}`)));
  if (s.type === 'pedigree') s.generations.forEach(g => g.members.forEach(m => t.add('individual-' + m.id)));
  if (s.type === 'flowchart') { s.nodes.forEach(n => t.add('node-' + n.id)); s.arrows.forEach(a => t.add(a.id)); }
  if (s.type === 'bar') s.bars.forEach(b => t.add(b.id));
  if (s.type === 'cell') s.antigens.forEach(a => t.add('antigen-' + a.type));
  if (s.type === 'cross') {
    s.arrows.forEach(a => t.add(a.id));
    s.parents.forEach(p => t.add('parent-' + p.id));
    s.offspring.forEach(o => t.add('offspring-' + o.id));
  }
  return t;
}

const isArr = Array.isArray;
const isStr = v => typeof v === 'string' && v.trim().length > 0;

// Minimal shape checks so a malformed spec is rejected instead of crashing the renderer.
function specErrors(s, label) {
  const e = [];
  if (!s || typeof s !== 'object') return [`${label} must be an object`];
  if (!TYPES.includes(s.type)) return [`${label}.type must be one of ${TYPES.join(', ')}`];
  if (s.claims !== undefined && (!isArr(s.claims) || s.claims.some(c => !isStr(c.id) || !isStr(c.text)))) e.push(`${label}.claims must be [{id, text}]`);
  if (s.type === 'text' && !(isArr(s.claims) && s.claims.length)) e.push(`${label}: text items need claims`);
  if (s.type === 'punnett' && !(isArr(s.top) && isArr(s.left) && isArr(s.cells) && s.phenotypes &&
      s.cells.every(r => isArr(r) && r.every(c => c && s.phenotypes[c.ph])))) e.push(`${label}: punnett needs top, left, cells[{g, ph}] and phenotypes for every ph`);
  if (s.type === 'pedigree' && !(isArr(s.generations) && s.generations.every(g => isArr(g.members) && g.members.every(m => isStr(m.id))))) e.push(`${label}: pedigree needs generations[{members[{id, sex, affected}]}]`);
  if (s.type === 'pedigree' && isArr(s.generations)) {
    const ids = new Set(s.generations.flatMap(g => (g.members || []).map(m => m.id)));
    (s.matings || []).forEach(m => [...(m.parents || []), ...(m.children || [])].forEach(id => ids.has(id) || e.push(`${label}: mating refers to unknown individual ${id}`)));
  }
  if (s.type === 'flowchart') {
    if (!(isArr(s.nodes) && isArr(s.arrows))) e.push(`${label}: flowchart needs nodes and arrows`);
    else {
      const ids = new Set(s.nodes.map(n => n.id));
      s.nodes.forEach(n => ['x', 'y', 'w', 'h'].every(k => typeof n[k] === 'number') && isArr(n.text) || e.push(`${label}: node ${n.id} needs x, y, w, h and text[]`));
      s.arrows.forEach(a => ids.has(a.from) && ids.has(a.to) && isStr(a.label) || e.push(`${label}: arrow ${a.id} needs valid from, to and label`));
    }
  }
  if (s.type === 'bar' && !(isArr(s.bars) && s.bars.every(b => isStr(b.id) && typeof b.value === 'number'))) e.push(`${label}: bar needs bars[{id, label, value}]`);
  if (s.type === 'cell' && !(isArr(s.antigens) && s.types && s.antigens.every(a => s.types[a.type] && Number.isInteger(a.count)))) e.push(`${label}: cell needs antigens[{type, count}] and types for each`);
  if (s.type === 'cross') {
    const ok = isArr(s.parents) && isArr(s.offspring) && isArr(s.arrows) && s.parents.length === 2 && s.offspring.length <= 2;
    if (!ok) e.push(`${label}: cross needs 2 parents, up to 2 offspring and arrows`);
    else {
      const chr = new Set([...s.parents, ...s.offspring].flatMap(i => (i.chromosomes || []).map(c => c.id)));
      s.arrows.forEach(a => chr.has(a.from) && chr.has(a.to) || e.push(`${label}: arrow ${a.id} refers to unknown chromosome`));
    }
  }
  return e;
}

// ctx: { ids: Set of all item ids, principleIds: Set }
function validateItem(it, ctx) {
  const e = [];
  if (!it || typeof it !== 'object') return ['item must be an object'];
  if (!/^[A-Za-z0-9._-]{3,64}$/.test(it.id || '')) e.push('id must be 3–64 letters, digits, dots, dashes or underscores');
  ['concept', 'learning_objective', 'scenario', 'principle', 'correction', 'textbook_evidence', 'misconception', 'misconception_tag', 'error_target']
    .forEach(k => isStr(it[k]) || e.push(`${k} is required`));
  if (!FORMATS.includes(it.format)) e.push(`format must be one of ${FORMATS.join(', ')}`);
  if (typeof it.is_flawed !== 'boolean') e.push('is_flawed must be true or false');
  if (![1, 2, 3].includes(it.difficulty)) e.push('difficulty must be 1, 2 or 3');
  if (!isArr(it.principle_ids) || !it.principle_ids.length) e.push('principle_ids needs at least one principle');
  else it.principle_ids.forEach(p => ctx.principleIds.has(p) || e.push(`unknown principle ${p}`));
  if (it.alt_targets !== undefined && !isArr(it.alt_targets)) e.push('alt_targets must be an array');
  if (it.verify_claims !== undefined && !isArr(it.verify_claims)) e.push('verify_claims must be an array');
  if (it.variant_of && !ctx.ids.has(it.variant_of)) e.push(`variant_of ${it.variant_of} not found`);
  if (it.variant_of === it.id) e.push('variant_of cannot point to itself');
  e.push(...specErrors(it.visual_spec, 'visual_spec'));
  if (it.is_flawed && !it.visual_spec_correct) e.push('flawed items need visual_spec_correct');
  if (it.visual_spec_correct) e.push(...specErrors(it.visual_spec_correct, 'visual_spec_correct'));
  if (!e.length) {
    const t = targets(it.visual_spec);
    [it.error_target, ...(it.alt_targets || [])].forEach(x => t.has(x) || e.push(`target ${x} is not an element of visual_spec`));
  }
  return e;
}

function validateBank(b) {
  const ctx = { ids: new Set(b.items.map(i => i.id)), principleIds: new Set(b.principles.map(p => p.id)) };
  const errs = [];
  if (ctx.ids.size !== b.items.length) errs.push('duplicate item ids');
  b.items.forEach(it => validateItem(it, ctx).forEach(m => errs.push(`${it.id}: ${m}`)));
  return errs;
}

module.exports = { targets, validateItem, validateBank, TYPES, FORMATS };
