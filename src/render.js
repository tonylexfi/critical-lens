/* Critical Lens: shared renderers. Every visual is generated from item.visual_spec,
   so new variants are new data, not new pictures. build.js inlines this file into
   index.html and feedback-form.html. */
(function (global) {
  'use strict';

  let uid = 0;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Genetic notation in item text uses ^X or ^{xy} for superscripts (X^w, L^M, c^{ch}).
  // Unicode modifier letters render unreadably small in many serif fonts, so we mark up instead.
  const SUP = /\^\{([^}]*)\}|\^([A-Za-z0-9+])/g;
  const UNI = { M: 'ᴹ', N: 'ᴺ', R: 'ᴿ', W: 'ᵂ', w: 'ʷ', h: 'ʰ', ch: 'ᶜʰ', '+': '⁺' };
  const plain = s => String(s).replace(SUP, (m, a, b) => UNI[a || b] || (a || b));
  const rich = s => esc(s).replace(SUP, (m, a, b) => `<sup>${a || b}</sup>`);
  // SVG has no <sup>; shift a smaller tspan up, then reset the baseline.
  const rs = s => esc(s).replace(SUP, (m, a, b) =>
    `<tspan dy="-0.5em" font-size="72%">${a || b}</tspan><tspan dy="0.36em">\u200b</tspan>`);

  // Colorblind-safe: phenotypes are never encoded by hue alone. Each fill token pairs a
  // tone with a pattern or a value contrast, and every mark also carries a text label.
  const FILLS = {
    gold: { fill: '#f1cf6b', ink: '#3b2f05' },
    light: { fill: '#ffffff', ink: '#1f2733' },
    dark: { fill: '#5b2333', ink: '#ffffff' },
    slate: { fill: '#a3afbf', ink: '#1f2733' },
    blue: { fill: '#bcd3ea', ink: '#14304f' },
    rose: { fill: '#efc9d3', ink: '#4a1626' },
    hatch: { fill: 'url(#P-hatch)', ink: '#14303a' },
    dots: { fill: 'url(#P-dots)', ink: '#4a1626' },
    affected: { fill: 'url(#P-affected)', ink: '#ffffff' }
  };
  const fill = (token, p) => (FILLS[token] || FILLS.light).fill.replace('P-', p + '-');
  const ink = token => (FILLS[token] || FILLS.light).ink;

  function defs(p) {
    return `<defs>
      <pattern id="${p}-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="8" height="8" fill="#d6e6ec"/><rect width="3" height="8" fill="#4f8797"/></pattern>
      <pattern id="${p}-dots" width="9" height="9" patternUnits="userSpaceOnUse">
        <rect width="9" height="9" fill="#f5d9e2"/><circle cx="4.5" cy="4.5" r="2" fill="#b0577a"/></pattern>
      <pattern id="${p}-affected" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="7" height="7" fill="#2e3a52"/><rect width="2" height="7" fill="#7e8bab"/></pattern>
      <marker id="${p}-head" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" fill="#4a5568"/></marker>
    </defs>`;
  }

  // Attributes for a selectable element. Several SVG nodes may share one target
  // (e.g. an antigen glyph and its legend entry); only the first gets the DOM id.
  function sel(o, target, label) {
    let a = `class="sel" data-target="${esc(target)}" data-label="${esc(plain(label))}"`;
    if (o.interactive) a += ` tabindex="0" role="button" aria-pressed="false" aria-label="${esc(plain(label))}"`;
    if (o.ids && !o.used.has(target)) { o.used.add(target); a += ` id="${esc(target)}"`; }
    return a;
  }

  const svgOpen = (w, h, label, p) =>
    `<svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(plain(label))}" class="vis-svg" style="max-width:${w}px">${defs(p)}`;

  function plate(cx, cy, w, h) {
    return `<rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="6" fill="#fff" fill-opacity=".9"/>`;
  }

  /* ---------- Punnett square ---------- */
  function punnett(s, o, p) {
    const n = s.top.length, cs = 108, x0 = 128, y0 = 92;
    const W = x0 + n * cs + 24, legendY = y0 + n * cs + 34, H = legendY + 26;
    let g = svgOpen(W, H, 'Punnett square', p);
    g += `<text x="${x0 + (n * cs) / 2}" y="22" class="t-lab" text-anchor="middle">${rs(s.top_label)}</text>`;
    g += `<text x="20" y="${y0 + (n * cs) / 2}" class="t-lab" text-anchor="middle" transform="rotate(-90 20 ${y0 + (n * cs) / 2})">${rs(s.left_label)}</text>`;
    s.top.forEach((a, i) => {
      const cx = x0 + i * cs + cs / 2;
      g += `<circle cx="${cx}" cy="58" r="21" class="gamete"/><text x="${cx}" y="65" class="t-allele" text-anchor="middle">${rs(a)}</text>`;
    });
    s.left.forEach((a, j) => {
      const cy = y0 + j * cs + cs / 2;
      g += `<circle cx="${x0 - 36}" cy="${cy}" r="21" class="gamete"/><text x="${x0 - 36}" y="${cy + 7}" class="t-allele" text-anchor="middle">${rs(a)}</text>`;
    });
    s.cells.forEach((row, r) => row.forEach((c, k) => {
      const t = `cell-r${r + 1}c${k + 1}`, x = x0 + k * cs, y = y0 + r * cs, st = s.phenotypes[c.ph];
      g += `<g ${sel(o, t, `Punnett cell row ${r + 1}, column ${k + 1}: ${c.g}, ${st.label.toLowerCase()}`)}>
        <rect x="${x}" y="${y}" width="${cs}" height="${cs}" fill="${fill(st.fill, p)}" class="hl box"/>
        ${plate(x + cs / 2, y + cs / 2, 78, 52)}
        <text x="${x + cs / 2}" y="${y + cs / 2 + 2}" class="t-geno" text-anchor="middle">${rs(c.g)}</text>
        <text x="${x + cs / 2}" y="${y + cs / 2 + 19}" class="t-small" text-anchor="middle">${rs(c.ph)}</text>
      </g>`;
    }));
    let lx = x0;
    Object.values(s.phenotypes).forEach(ph => {
      g += `<rect x="${lx}" y="${legendY - 12}" width="16" height="16" fill="${fill(ph.fill, p)}" stroke="#4a5568"/>
        <text x="${lx + 22}" y="${legendY + 1}" class="t-small">${rs(ph.label)}</text>`;
      lx += 22 + ph.label.length * 7 + 22;
    });
    return g + '</svg>';
  }

  /* ---------- Pedigree ---------- */
  function pedigree(s, o, p) {
    const W = 620, gy = 66, gap = 150, r = 21, pos = {};
    s.generations.forEach((gen, gi) => {
      const sp = gen.spacing || (gen.members.length > 2 ? 150 : 190);
      gen.members.forEach((m, i) => {
        pos[m.id] = { x: W / 2 + (i - (gen.members.length - 1) / 2) * sp, y: gy + gi * gap, m };
      });
    });
    const H = gy + (s.generations.length - 1) * gap + 104;
    let g = svgOpen(W, H, 'Family pedigree', p);
    const roman = ['I', 'II', 'III', 'IV'];
    s.generations.forEach((gen, gi) => {
      g += `<text x="18" y="${gy + gi * gap + 6}" class="t-lab">${roman[gi]}</text>`;
    });
    (s.matings || []).forEach(mt => {
      const [a, b] = mt.parents.map(id => pos[id]);
      const y = a.y, mid = (a.x + b.x) / 2, sibY = y + gap / 2;
      g += `<line x1="${a.x + r}" y1="${y}" x2="${b.x - r}" y2="${y}" class="pline"/>`;
      g += `<line x1="${mid}" y1="${y}" x2="${mid}" y2="${sibY}" class="pline"/>`;
      const kids = mt.children.map(id => pos[id]);
      const xs = kids.map(k => k.x);
      g += `<line x1="${Math.min(...xs, mid)}" y1="${sibY}" x2="${Math.max(...xs, mid)}" y2="${sibY}" class="pline"/>`;
      kids.forEach(k => { g += `<line x1="${k.x}" y1="${sibY}" x2="${k.x}" y2="${k.y - r}" class="pline"/>`; });
    });
    Object.values(pos).forEach(({ x, y, m }) => {
      const f = m.affected ? fill('affected', p) : '#ffffff';
      const shape = m.sex === 'M'
        ? `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" fill="${f}" class="hl sym"/>`
        : `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" class="hl sym"/>`;
      const desc = `Individual ${m.id}, ${m.sex === 'M' ? 'male' : 'female'}, ${m.affected ? 'affected' : 'unaffected'}${m.label ? ', labeled ' + m.label : ''}`;
      g += `<g ${sel(o, 'individual-' + m.id, desc)}>
        <rect x="${x - 46}" y="${y - r - 22}" width="92" height="${2 * r + 64}" class="hit"/>
        ${shape}
        <text x="${x - r - 6}" y="${y - r - 6}" class="t-tiny" text-anchor="end">${esc(m.id)}</text>
        ${m.label ? `<text x="${x}" y="${y + r + 22}" class="t-geno-sm" text-anchor="middle">${rs(m.label)}</text>` : ''}
      </g>`;
    });
    const ly = H - 22;
    g += `<rect x="40" y="${ly - 12}" width="16" height="16" fill="#fff" class="sym"/><text x="62" y="${ly + 1}" class="t-small">Unaffected male</text>
      <circle cx="200" cy="${ly - 4}" r="8" fill="#fff" class="sym"/><text x="214" y="${ly + 1}" class="t-small">Unaffected female</text>
      <rect x="350" y="${ly - 12}" width="16" height="16" fill="${fill('affected', p)}" class="sym"/><text x="372" y="${ly + 1}" class="t-small">Affected (shaded)</text>`;
    return g + '</svg>';
  }

  /* ---------- Flowchart ---------- */
  function flowchart(s, o, p) {
    const W = s.width || 620, H = s.height || 420, N = {};
    s.nodes.forEach(n => { N[n.id] = n; });
    let g = svgOpen(W, H, 'Flowchart', p);
    s.arrows.forEach(a => {
      const f = N[a.from], t = N[a.to];
      const x1 = f.x + f.w / 2, y1 = f.y + f.h, x2 = t.x + t.w / 2, y2 = t.y - 3;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, lw = a.label.length * 6.6 + 16;
      g += `<g ${sel(o, a.id, `Arrow from "${f.text[0]}" to "${t.text[0]}": ${a.label}`)}>
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="hit-line"/>
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="hl arrow" marker-end="url(#${p}-head)"/>
        <rect x="${mx - lw / 2}" y="${my - 11}" width="${lw}" height="20" rx="10" class="arrow-tag"/>
        <text x="${mx}" y="${my + 3}" class="t-tiny" text-anchor="middle">${rs(a.label)}</text>
      </g>`;
    });
    s.nodes.forEach(n => {
      const lines = n.text, cy = n.y + n.h / 2 - (lines.length - 1) * 9;
      g += `<g ${sel(o, 'node-' + n.id, `Box: ${lines.join(' ')}`)}>
        <rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10" class="hl node"/>
        ${lines.map((l, i) => `<text x="${n.x + n.w / 2}" y="${cy + i * 18 + 5}" class="${i ? 't-small' : 't-node'}" text-anchor="middle">${rs(l)}</text>`).join('')}
      </g>`;
    });
    return g + '</svg>';
  }

  /* ---------- Bar chart ---------- */
  function bar(s, o, p) {
    const W = 560, H = 340, x0 = 78, top = 52, ph = 200, base = top + ph;
    const ymax = s.y_max || Math.max(...s.bars.map(b => b.value)) || 1;
    const col = (W - x0 - 24) / s.bars.length, bw = Math.min(96, col * 0.6);
    let g = svgOpen(W, H, s.title, p);
    g += `<text x="${W / 2}" y="24" class="t-lab" text-anchor="middle">${rs(s.title)}</text>`;
    for (let i = 0; i <= 4; i++) {
      const v = Math.round((ymax * i) / 4), y = base - (ph * i) / 4;
      g += `<line x1="${x0}" y1="${y}" x2="${W - 20}" y2="${y}" class="gridline"/>
        <text x="${x0 - 8}" y="${y + 4}" class="t-tiny" text-anchor="end">${v}</text>`;
    }
    g += `<text x="18" y="${top + ph / 2}" class="t-small" text-anchor="middle" transform="rotate(-90 18 ${top + ph / 2})">${rs(s.y_label)}</text>`;
    s.bars.forEach((b, i) => {
      const cx = x0 + col * i + col / 2, h = (ph * b.value) / ymax, x = cx - bw / 2;
      g += `<g ${sel(o, b.id, `Bar ${b.label} (${b.sub}): ${b.value}`)}>
        <rect x="${cx - col / 2 + 6}" y="${top - 8}" width="${col - 12}" height="${ph + 60}" class="hit"/>
        <rect x="${x}" y="${base - h}" width="${bw}" height="${Math.max(h, 0)}" fill="${fill(b.fill, p)}" class="hl bar"/>
        ${b.value === 0 ? `<line x1="${x}" y1="${base}" x2="${x + bw}" y2="${base}" class="zero"/>` : ''}
        <text x="${cx}" y="${base - h - 8}" class="t-node" text-anchor="middle">${b.value}</text>
        <text x="${cx}" y="${base + 22}" class="t-node" text-anchor="middle">${rs(b.label)}</text>
        <text x="${cx}" y="${base + 40}" class="t-tiny" text-anchor="middle">${rs(b.sub)}</text>
      </g>`;
    });
    g += `<line x1="${x0}" y1="${base}" x2="${W - 20}" y2="${base}" class="axis"/>`;
    return g + '</svg>';
  }

  /* ---------- Cell surface diagram ---------- */
  function glyph(shape, x, y, sz, f) {
    if (shape === 'triangle') return `<path d="M${x},${y - sz} L${x + sz},${y + sz * 0.8} L${x - sz},${y + sz * 0.8} Z" fill="${f}" class="hl glyph"/>`;
    if (shape === 'square') return `<rect x="${x - sz * 0.85}" y="${y - sz * 0.85}" width="${sz * 1.7}" height="${sz * 1.7}" fill="${f}" class="hl glyph"/>`;
    return `<path d="M${x},${y - sz * 1.15} L${x + sz * 1.15},${y} L${x},${y + sz * 1.15} L${x - sz * 1.15},${y} Z" fill="${f}" class="hl glyph"/>`;
  }
  function cell(s, o, p) {
    const W = 580, H = 330, cx = 190, cy = 160, R = 104;
    let g = svgOpen(W, H, s.cell_label, p);
    g += `<ellipse cx="${cx}" cy="${cy}" rx="${R}" ry="${R}" class="rbc"/>
      <ellipse cx="${cx}" cy="${cy}" rx="${R * 0.5}" ry="${R * 0.5}" class="rbc-in"/>
      <text x="${cx}" y="${cy + 5}" class="t-small" text-anchor="middle">cell interior</text>`;
    // Interleave antigen types round-robin so mixed surfaces read as mixed.
    const pools = s.antigens.map(a => Array(a.count).fill(a.type)), seq = [];
    while (pools.some(q => q.length)) pools.forEach(q => q.length && seq.push(q.shift()));
    seq.forEach((type, i) => {
      const t = s.types[type], ang = (i / seq.length) * Math.PI * 2 - Math.PI / 2;
      const sx = cx + Math.cos(ang) * R, sy = cy + Math.sin(ang) * R;
      const gx = cx + Math.cos(ang) * (R + 22), gy = cy + Math.sin(ang) * (R + 22);
      g += `<g ${sel(o, 'antigen-' + type, `${t.label} on the cell surface`)}>
        <line x1="${sx}" y1="${sy}" x2="${gx}" y2="${gy}" class="stalk"/>
        ${glyph(t.shape, gx, gy, 13, fill(t.fill, p))}
        <text x="${gx}" y="${gy + 4}" class="t-glyph" text-anchor="middle" fill="${ink(t.fill)}">${rs(t.short)}</text>
      </g>`;
    });
    const present = [...new Set(seq)];
    g += `<text x="372" y="86" class="t-lab">Surface antigens</text>`;
    present.forEach((type, i) => {
      const t = s.types[type], y = 124 + i * 46;
      g += `<g ${sel(o, 'antigen-' + type, `Legend: ${t.label}`)}>
        <rect x="362" y="${y - 22}" width="200" height="40" class="hit"/>
        ${glyph(t.shape, 386, y, 12, fill(t.fill, p))}
        <text x="386" y="${y + 4}" class="t-glyph" text-anchor="middle" fill="${ink(t.fill)}">${rs(t.short)}</text>
        <text x="410" y="${y + 5}" class="t-node">${rs(t.label)}</text>
      </g>`;
    });
    g += `<text x="${cx}" y="${H - 8}" class="t-lab" text-anchor="middle">${rs(s.cell_label)}</text>`;
    return g + '</svg>';
  }

  /* ---------- Sex-linked cross diagram ---------- */
  function cross(s, o, p) {
    const W = 640, H = 426, bw = 230, bh = 142, xs = [40, 370], C = {};
    let g = svgOpen(W, H, 'Inheritance diagram', p);
    const box = (ind, x, y, row) => {
      const eyeF = ind.eye === 'dark' ? fill('dark', p) : '#ffffff';
      // Labels sit on the side arrows don't cross: top for parents (arrows leave below),
      // bottom for offspring (arrows arrive from above).
      const top = row === 'p', titleY = top ? y + 24 : y + bh - 34, phenoY = top ? y + 45 : y + bh - 13;
      let b = `<g ${sel(o, (top ? 'parent-' : 'offspring-') + ind.id, `${ind.title}: ${ind.chromosomes.map(c => c.label).join('')}, ${ind.pheno}`)}>
        <rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="12" class="hl node"/>
        <text x="${x + 16}" y="${titleY}" class="t-node">${rs(ind.title)}</text>
        <ellipse cx="${x + 25}" cy="${phenoY - 4}" rx="9" ry="7" fill="${eyeF}" class="eye"/>
        <text x="${x + 40}" y="${phenoY}" class="t-small">${rs(ind.pheno)}</text>`;
      ind.chromosomes.forEach((c, i) => {
        const cx = x + bw / 2 + (i ? 34 : -34), h = c.kind === 'Y' ? 34 : 50, ty = top ? y + 58 : y + 16;
        C[c.id] = { x: cx, top: ty, bottom: ty + h + 22 };
        b += `<rect x="${cx - 9}" y="${ty}" width="18" height="${h}" rx="9" class="chrom ${c.kind === 'Y' ? 'chrom-y' : ''}"/>
          <text x="${cx}" y="${ty + h + 18}" class="t-geno-sm" text-anchor="middle">${rs(c.label)}</text>`;
      });
      return b + '</g>';
    };
    s.parents.forEach((ind, i) => { g += box(ind, xs[i], 14, 'p'); });
    s.offspring.forEach((ind, i) => { g += box(ind, xs[i], 270, "o"); });
    g += `<text x="12" y="80" class="t-lab" transform="rotate(-90 12 80)">Parents</text>
      <text x="12" y="340" class="t-lab" transform="rotate(-90 12 340)">Offspring</text>`;
    s.arrows.forEach(a => {
      const f = C[a.from], t = C[a.to];
      const y1 = f.bottom + 2, y2 = t.top - 6;
      const d = `M${f.x},${y1} C${f.x},${y1 + 56} ${t.x},${y2 - 56} ${t.x},${y2}`;
      g += `<g ${sel(o, a.id, `Inheritance arrow: ${a.label}`)}>
        <path d="${d}" class="hit-line" fill="none"/>
        <path d="${d}" class="hl arrow" fill="none" marker-end="url(#${p}-head)"/>
      </g>`;
    });
    return g + '</svg>';
  }

  const RENDERERS = { punnett, pedigree, flowchart, bar, cell, cross };

  function claims(list, o, asProse) {
    if (!list || !list.length) return '';
    const parts = list.map((c, i) =>
      `<span ${sel(o, c.id, `Sentence ${i + 1}: ${c.text}`)}><span class="hl-text">${rich(c.text)}</span></span>`);
    return `<p class="ai-prose${asProse ? ' ai-prose-lg' : ''}">${parts.join(' ')}</p>`;
  }

  /* render(spec, {interactive, ids}) -> HTML string: figure (if any) + AI explanation text */
  function render(spec, opts) {
    const o = Object.assign({ interactive: false, ids: false }, opts, { used: new Set() });
    const p = 'cl' + (++uid);
    const fn = RENDERERS[spec.type];
    const fig = fn ? `<figure class="vis">${fn(spec, o, p)}</figure>` : '';
    return fig + `<div class="ai-text">${claims(spec.claims, o, !fn)}</div>`;
  }

  // Human-readable name for any target id, used in feedback text.
  function describeTarget(spec, target) {
    const tmp = document.createElement('div');
    tmp.innerHTML = render(spec, {});
    const el = tmp.querySelector(`[data-target="${CSS.escape(target)}"]`);
    return el ? el.getAttribute('data-label') : target;
  }

  global.CLRender = { render, describeTarget, esc, rich, plain };
})(window);
