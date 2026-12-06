#!/usr/bin/env node
// Inlines items.json and the shared renderer (src/render.js, src/render.css) into
// index.html and feedback-form.html so both open offline as single files.
// Run after editing any of those sources:  node build.js
'use strict';
const fs = require('fs');
const path = require('path');
const { validateBank } = require('./src/validate');

const dir = __dirname;
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');

const bank = JSON.parse(read('items.json'));
validate(bank);

// `</` must not appear raw inside an inline <script>.
const itemsJs = 'window.CL_ITEMS = ' + JSON.stringify(bank).replace(/<\//g, '<\\/') + ';';
const blocks = {
  ITEMS: itemsJs,
  RENDER_JS: read('src/render.js').replace(/<\//g, '<\\/'),
  RENDER_CSS: read('src/render.css')
};

for (const page of ['index.html', 'feedback-form.html']) {
  let html = read(page);
  for (const [name, body] of Object.entries(blocks)) {
    const re = new RegExp(`/\\*BEGIN:${name}\\*/[\\s\\S]*?/\\*END:${name}\\*/`);
    if (!re.test(html)) continue;
    html = html.replace(re, () => `/*BEGIN:${name}*/\n${body}\n/*END:${name}*/`);
  }
  fs.writeFileSync(path.join(dir, page), html);
  console.log('built', page);
}

function validate(b) {
  const errs = validateBank(b);
  const flawed = b.items.filter(i => i.is_flawed).length;
  console.log(`${b.items.length} items, ${flawed} flawed (${Math.round(100 * flawed / b.items.length)}%), ${b.items.filter(i => !i.verified).length} unverified`);
  if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
}
