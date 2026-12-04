'use strict';
// Pythagorasverkstan: the content. core.js (stations, stars, sound, result) is the engine and stays as it is.
// Six stations and a quiz. Every station is a round of tasks with a result; tasks are generated each round.

const G = game({ id: 'pythagorasverkstan', stations: [
  { id: 'kv', max: 5, start: startKvadrat },
  { id: 'ss', max: 6, start: startSida },
  { id: 'rv', max: 6, start: startRatvinklig },
  { id: 'ka', max: 5, start: startKartan },
  { id: 'va', max: 5, start: startVardag },
  { id: 'sk', max: 5, start: startSkuggor },
  { id: 'quiz', max: 8, start: startQuiz },
] });
const { feedback, finish, choices } = G;

// ---------- small helpers ----------
const NS = 'http://www.w3.org/2000/svg';
function S(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
}
function T(parent, x, y, text, attrs) { const t = S('text', { x, y, 'text-anchor': 'middle', 'dominant-baseline': 'central', ...attrs }, parent); t.textContent = text; return t; }
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// a number the Swedish way, at most d decimals: 5, 7,2, 12 500
const num = (x, d = 1) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('sv-SE', { maximumFractionDigits: d });
const close = (a, b) => Math.abs(a - b) < 0.051;
function svgPoint(svg, e) { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); }
// drag an svg element with a finger or a mouse (pointer events); move gets svg coordinates
function draggable(svg, el, move, up) {
  el.style.touchAction = 'none'; el.style.cursor = 'grab';
  el.addEventListener('pointerdown', (e) => {
    if (el.dataset.locked) return;
    e.preventDefault(); el.setPointerCapture?.(e.pointerId); G.audio();
    const mv = (ev) => move(svgPoint(svg, ev));
    const end = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end); up?.(); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  });
}
// arrow keys for the same handle (keyboard users)
function arrows(el, step) {
  el.setAttribute('tabindex', '0');
  el.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (d && !el.dataset.locked) { e.preventDefault(); step(d[0], d[1]); }
  });
}

// ---------- the number pad (no phone keyboard pops up, works with a real keyboard too) ----------
function makeKeypad(box) {
  box.classList.add('keypad');
  const keys = ['1', '2', '3', '4', '5', '⌫', '6', '7', '8', '9', '0', ','];
  box.innerHTML = `<div class="kp-top"><span class="kp-show" aria-live="polite"></span><span class="kp-unit"></span><button type="button" class="primary kp-ok">Svara</button></div>
    <div class="kp-keys">${keys.map((k) => `<button type="button" data-k="${k}" aria-label="${k === '⌫' ? 'Sudda' : k === ',' ? 'Decimalkomma' : k}">${k}</button>`).join('')}</div>`;
  const show = box.querySelector('.kp-show'); const ok = box.querySelector('.kp-ok');
  let val = ''; let handler = null; let on = true;
  const render = () => { show.textContent = val || '?'; show.classList.toggle('empty', !val); show.setAttribute('aria-label', 'Ditt svar: ' + (val || 'tomt')); };
  const press = (k) => {
    if (!on) return;
    if (k === '⌫') val = val.slice(0, -1);
    else if (k === ',') { if (!val.includes(',')) val = (val || '0') + ','; }
    else if (val.length < 7) val = (val === '0' ? '' : val) + k;
    render();
  };
  box.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => press(b.dataset.k)));
  ok.addEventListener('click', () => { if (on && handler) handler(val && val !== ',' ? parseFloat(val.replace(',', '.')) : NaN); });
  document.addEventListener('keydown', (e) => {
    if (!on || box.hidden || box.closest('.screen').hidden || box.closest('[hidden]')) return;
    if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === ',' || e.key === '.') press(',');
    else if (e.key === 'Backspace') press('⌫');
    else if (e.key === 'Enter') { e.preventDefault(); ok.click(); }
  });
  render();
  return {
    set(unit, fn) { box.querySelector('.kp-unit').textContent = unit; handler = fn; val = ''; render(); },
    clear() { val = ''; render(); },
    enable(b) { on = b; box.querySelectorAll('button').forEach((x) => { x.disabled = !b; }); },
    show(b) { box.hidden = !b; },
  };
}
const KP = { ss: makeKeypad($('ss-kp')), ka: makeKeypad($('ka-kp')), va: makeKeypad($('va-kp')), sk: makeKeypad($('sk-kp')) };

// a task answered with a number: a hint after the first miss, the whole calculation after the second
function numberTask(sid, { unit, answer, tol = 0.051, hint, solution, report }) {
  const kp = KP[sid]; const fb = $(sid + '-fb'); let tries = 0;
  kp.show(true); kp.enable(true);
  kp.set(unit, (v) => {
    if (Number.isNaN(v)) { fb.className = 'feedback'; fb.textContent = 'Skriv ett tal med knapparna först.'; return; }
    if (Math.abs(v - answer) <= tol) { feedback(fb, true, `✔ Rätt! ${solution}`); done(tries === 0); return; }
    tries++; sk('hint');
    if (tries === 1) { feedback(fb, false, `✘ Inte riktigt. ${hint(v)} Prova igen.`); kp.clear(); }
    else { feedback(fb, false, `✘ Inte riktigt. Så här räknar man: ${solution}`); done(false); }
  });
  function done(first) { kp.enable(false); kp.show(false); report(first); }
}

// one round of n tasks: setup(i, report) shows task i and calls report(firstTry) when it is over
function round(sid, n, setup) {
  const play = $(sid + '-play'); const end = $(sid + '-end'); const next = $(sid + '-next'); const count = $(sid + '-count'); const fb = $(sid + '-fb');
  play.hidden = false; end.innerHTML = ''; let i = 0; let got = 0;
  const show = () => { if (i > 0) window.scrollTo(0, 0); count.textContent = `${i + 1}/${n}`; next.hidden = true; fb.className = 'feedback'; fb.textContent = ''; setup(i, report); };
  function report(first) {
    if (first) got++;
    next.textContent = i < n - 1 ? next.dataset.label || next.textContent : 'Se resultatet';
    next.hidden = false;
    requestAnimationFrame(() => next.scrollIntoView({ block: 'nearest' }));
  }
  next.dataset.label = next.dataset.label || next.textContent;
  next.textContent = next.dataset.label;
  next.onclick = () => {
    i++;
    if (i < n) { show(); return; }
    play.hidden = true; count.textContent = '';
    finish(sid, got, n, end, got === n ? 'rätt på första försöket. Full pott!' : got >= n * 0.7 ? 'rätt på första försöket. Snyggt.' : 'rätt på första försöket. Kör en gång till – uppgifterna blir nya.');
    window.scrollTo(0, 0);
  };
  show();
}

// ============ Station 1: Kvadraterna – build a² + b² = c² ============
function startKvadrat() {
  const svg = $('kv-svg');
  const pairs = []; for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) if (a + b > 2) pairs.push([a, b]);
  const sums = [...new Set(pairs.map(([a, b]) => a * a + b * b))];
  const targets = shuffle(sums).slice(0, 5).sort((x, y) => x - y);
  let a = 2; let b = 1; let target = 0; let reveal = false; let tries = 0; let locked = false;
  $('kv-proof').hidden = true;

  svg.innerHTML = '';
  const art = S('g', {}, svg);
  const mkHandle = (name) => {
    const g = S('g', { role: 'slider', 'aria-label': `Katet ${name}`, 'aria-valuemin': 1, 'aria-valuemax': 7 }, svg);
    g.style.cursor = 'grab';
    S('circle', { r: 0.55, fill: 'var(--accent)', stroke: '#fff', 'stroke-width': 0.15 }, g);
    return g;
  };
  const hA = mkHandle('a'); const hB = mkHandle('b');
  const setA = (v) => { if (locked) return; const nv = clamp(v, 1, 7); if (nv !== a) { a = nv; G.tone(300 + a * 40, 0.05, 0.05); draw(); } };
  const setB = (v) => { if (locked) return; const nv = clamp(v, 1, 7); if (nv !== b) { b = nv; G.tone(300 + b * 40, 0.05, 0.05); draw(); } };
  // the view fits the triangle with room to grow; it changes only between drags so the point stays under the finger
  const fit = () => { const M = clamp(Math.max(a, b) + 2, 4, 7); svg.setAttribute('viewBox', `${-M - 0.6} ${-2 * M - 0.6} ${3 * M + 1.2} ${3 * M + 1.2}`); };
  // one listener on the board: the nearest point is the one that moves (the two can sit close together)
  svg.style.touchAction = 'none';
  svg.onpointerdown = (e) => {
    if (locked) return;
    const p = svgPoint(svg, e); const dA = Math.hypot(p.x - a, p.y); const dB = Math.hypot(p.x, p.y + b);
    if (Math.min(dA, dB) > 1.6) return;
    e.preventDefault(); svg.setPointerCapture?.(e.pointerId); G.audio();
    const which = dA <= dB ? 'a' : 'b';
    svg.onpointermove = (ev) => { const q = svgPoint(svg, ev); if (which === 'a') setA(Math.round(q.x)); else setB(Math.round(-q.y)); };
    svg.onpointerup = svg.onpointercancel = () => { svg.onpointermove = null; svg.onpointerup = null; svg.onpointercancel = null; fit(); };
  };
  arrows(hA, (dx, dy) => { setA(a + (dx || dy)); fit(); });
  arrows(hB, (dx, dy) => { setB(b + (dy || dx)); fit(); });
  G.cleanups.push(() => { svg.innerHTML = ''; svg.onpointerdown = null; });

  function draw() {
    art.innerHTML = '';
    for (let k = -7; k <= 14; k++) { S('line', { x1: k, y1: -14, x2: k, y2: 7, class: 'grid' }, art); S('line', { x1: -7, y1: -k, x2: 14, y2: -k, class: 'grid' }, art); }
    // the squares (svg y = −math y)
    S('rect', { x: 0, y: 0, width: a, height: a, class: 'sq-a' }, art);
    S('rect', { x: -b, y: -b, width: b, height: b, class: 'sq-b' }, art);
    for (let k = 1; k < a; k++) { S('line', { x1: k, y1: 0, x2: k, y2: a, class: 'cell' }, art); S('line', { x1: 0, y1: k, x2: a, y2: k, class: 'cell' }, art); }
    for (let k = 1; k < b; k++) { S('line', { x1: -k, y1: 0, x2: -k, y2: -b, class: 'cell' }, art); S('line', { x1: 0, y1: -k, x2: -b, y2: -k, class: 'cell' }, art); }
    S('polygon', { points: `${a},0 0,${-b} ${b},${-(a + b)} ${a + b},${-a}`, class: 'sq-c' + (reveal ? ' on' : '') }, art);
    S('polygon', { points: `0,0 ${a},0 0,${-b}`, class: 'tri' }, art);
    S('path', { d: 'M0.55,0 V-0.55 H0', class: 'rangle' }, art);
    const fs = (s) => Math.min(1.3, 0.38 * s + 0.2);
    T(art, a / 2, a / 2, String(a * a), { class: 'area', 'font-size': fs(a) });
    T(art, -b / 2, -b / 2, String(b * b), { class: 'area', 'font-size': fs(b) });
    const c2 = a * a + b * b;
    T(art, (a + b) / 2, -(a + b) / 2, reveal ? String(c2) : '?', { class: 'area big', 'font-size': fs(Math.sqrt(c2)) });
    if (a >= 2 && b >= 2) { T(art, a / 2, -0.4, 'a', { class: 'side-l', 'font-size': 0.6 }); T(art, 0.4, -b / 2, 'b', { class: 'side-l', 'font-size': 0.6 }); }
    hA.setAttribute('transform', `translate(${a},0)`); hB.setAttribute('transform', `translate(0,${-b})`);
    hA.setAttribute('aria-valuenow', a); hB.setAttribute('aria-valuenow', b);
    const c = Math.sqrt(c2);
    $('kv-read').innerHTML = `<span class="nw">a = ${a} → a² = <b>${a * a}</b></span> · <span class="nw">b = ${b} → b² = <b>${b * b}</b></span> · <span class="nw">c² = <b>${reveal ? c2 : '?'}</b>` +
      (reveal ? `, c = ${Number.isInteger(c) ? c : '√' + c2 + ' ≈ ' + num(c)}` : '') + '</span>';
  }

  round('kv', targets.length, (i, report) => {
    target = targets[i]; reveal = false; tries = 0; locked = false; a = clamp(a, 1, 7);
    if (a * a + b * b === target) b = b < 7 ? b + 1 : b - 1;   // never start on the answer
    delete hA.dataset.locked; delete hB.dataset.locked;
    $('kv-check').disabled = false;
    $('kv-q').innerHTML = `Dra de orangea punkterna. Bygg en rätvinklig triangel där kvadraten på hypotenusan blir <b>${target} rutor</b>.`;
    draw(); fit();
    $('kv-check').onclick = () => {
      if (locked) return;
      const fb = $('kv-fb'); const c2 = a * a + b * b;
      if (c2 === target) {
        reveal = true; draw(); lock();
        const c = Math.sqrt(target);
        feedback(fb, true, `✔ Rätt! ${a}² + ${b}² = ${a * a} + ${b * b} = ${target}. Kvadraten på hypotenusan har samma area som de två andra tillsammans. c = ${Number.isInteger(c) ? c : '√' + target + ' ≈ ' + num(c)}.`);
        report(tries === 0); return;
      }
      tries++; sk('hint');
      if (tries === 1) {
        feedback(fb, false, `✘ Inte riktigt. Din triangel ger a² + b² = ${a * a} + ${b * b} = ${c2}, inte ${target}. Behöver kvadraterna bli ${c2 < target ? 'större' : 'mindre'}? Prova igen.`);
      } else {
        const [sa, sb] = pairs.find(([x, y]) => x * x + y * y === target);
        a = sa; b = sb; reveal = true; draw(); fit(); lock();
        feedback(fb, false, `✘ Inte riktigt. Så här: ${sa}² + ${sb}² = ${sa * sa} + ${sb * sb} = ${target}. Leta efter två kvadrattal (1, 4, 9, 16, 25, 36 …) som tillsammans blir ${target}.`);
        report(false);
      }
    };
  });
  function lock() { locked = true; hA.dataset.locked = '1'; hB.dataset.locked = '1'; $('kv-check').disabled = true; }
}

// The proof: four equal triangles slide inside a square with side a + b (only translations).
function drawProof() {
  const svg = $('kv-proof-svg'); const t = $('kv-proof-t').value / 100;
  const a = 2; const b = 3; const s = a + b;
  svg.innerHTML = '';
  S('rect', { x: 0, y: 0, width: s, height: s, class: 'pf-frame' }, svg);
  const tris = [
    { p: [[0, 0], [a, 0], [0, b]], d: [0, a] },
    { p: [[a, 0], [s, 0], [s, a]], d: [0, 0] },
    { p: [[s, a], [s, s], [b, s]], d: [-b, 0] },
    { p: [[b, s], [0, s], [0, b]], d: [a, -b] },
  ];
  T(svg, a / 2, -0.15, 'a', { class: 'pf-l', 'font-size': 0.28 }); T(svg, a + b / 2, -0.15, 'b', { class: 'pf-l', 'font-size': 0.28 });
  const tones = ['#8ab8d8', '#9fd0b0', '#f3c9a8', '#c9b8e0'];
  for (const [k, tr] of tris.entries()) S('polygon', { points: tr.p.map(([x, y]) => `${x + tr.d[0] * t},${y + tr.d[1] * t}`).join(' '), class: 'pf-tri', fill: tones[k] }, svg);
  T(svg, s / 2, s / 2, 'c²', { class: 'pf-l', 'font-size': 0.7, opacity: Math.max(0, 1 - 2.5 * t) });
  T(svg, a / 2, a / 2, 'a²', { class: 'pf-l', 'font-size': 0.6, opacity: Math.max(0, 2.5 * t - 1.5) });
  T(svg, a + b / 2, a + b / 2, 'b²', { class: 'pf-l', 'font-size': 0.7, opacity: Math.max(0, 2.5 * t - 1.5) });
  $('kv-proof-text').innerHTML = t < 0.05
    ? 'Nu är den vita ytan i mitten en kvadrat på hypotenusan: <b>c²</b>.'
    : t > 0.95 ? 'Nu är den vita ytan två kvadrater: <b>a² + b²</b>. Trianglarna är samma fyra, så den vita ytan är lika stor hela tiden. Alltså är <b>a² + b² = c²</b> – för alla rätvinkliga trianglar, inte bara den här.'
      : 'Trianglarna flyttas utan att vridas. Den vita ytan ändrar form …';
}
$('kv-proof-t').addEventListener('input', drawProof);
$('kv-why').addEventListener('click', () => { $('kv-play').hidden = true; $('kv-proof').hidden = false; $('kv-proof-t').value = 0; drawProof(); sk('hint'); window.scrollTo(0, 0); });
$('kv-proof-close').addEventListener('click', () => { $('kv-proof').hidden = true; $('kv-play').hidden = false; });

// ============ Station 2: Saknad sida ============
// Draw a right triangle (right angle at P0, legs l1 and l2) turned at random, labels on the sides
function drawTriangle(svg, l1, l2, labels, missing) {
  svg.innerHTML = '';
  const th = (ri(0, 3) * 90 + ri(-22, 22)) * Math.PI / 180; const flip = Math.random() < 0.5 ? -1 : 1;
  const raw = [[0, 0], [l1, 0], [0, l2]].map(([x, y]) => [x * flip, y]).map(([x, y]) => [x * Math.cos(th) - y * Math.sin(th), x * Math.sin(th) + y * Math.cos(th)]);
  const xs = raw.map((p) => p[0]); const ys = raw.map((p) => p[1]);
  const [W, H, pad] = [100, 66, 11];
  const sc = Math.min((W - 2 * pad) / (Math.max(...xs) - Math.min(...xs)), (H - 2 * pad) / (Math.max(...ys) - Math.min(...ys)));
  const ox = (W - (Math.max(...xs) - Math.min(...xs)) * sc) / 2; const oy = (H - (Math.max(...ys) - Math.min(...ys)) * sc) / 2;
  const P = raw.map(([x, y]) => [ox + (x - Math.min(...xs)) * sc, oy + (y - Math.min(...ys)) * sc]);
  S('polygon', { points: P.map((p) => p.join(',')).join(' '), class: 'tri thick' }, svg);
  // the right angle
  const m = Math.min(5, 0.22 * Math.min(l1, l2) * sc);
  const u1 = [(P[1][0] - P[0][0]) / (l1 * sc), (P[1][1] - P[0][1]) / (l1 * sc)]; const u2 = [(P[2][0] - P[0][0]) / (l2 * sc), (P[2][1] - P[0][1]) / (l2 * sc)];
  S('path', { d: `M${P[0][0] + u1[0] * m},${P[0][1] + u1[1] * m} L${P[0][0] + (u1[0] + u2[0]) * m},${P[0][1] + (u1[1] + u2[1]) * m} L${P[0][0] + u2[0] * m},${P[0][1] + u2[1] * m}`, class: 'rangle' }, svg);
  const cx = (P[0][0] + P[1][0] + P[2][0]) / 3; const cy = (P[0][1] + P[1][1] + P[2][1]) / 3;
  [[0, 1], [1, 2], [2, 0]].forEach(([i, j], k) => {
    const mx = (P[i][0] + P[j][0]) / 2; const my = (P[i][1] + P[j][1]) / 2;
    let nx = -(P[j][1] - P[i][1]); let ny = P[j][0] - P[i][0]; const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
    if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
    const fs = k === missing ? 7 : 5.2; const half = labels[k].length * fs * 0.29;
    T(svg, mx + nx * (3.5 + Math.abs(nx) * half), my + ny * (3.5 + fs * 0.25), labels[k], { class: k === missing ? 'lab miss' : 'lab', 'font-size': fs });
  });
}
const TRIPLES = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15], [12, 16, 20], [7, 24, 25], [20, 21, 29], [15, 20, 25], [10, 24, 26], [9, 40, 41], [12, 35, 37]];
function sidaTask(kind) {
  const unit = pick(['cm', 'cm', 'm', 'dm']);
  let a; let b; let c;
  if (kind === 'Hi' || kind === 'Li') { [a, b, c] = pick(TRIPLES); if (Math.random() < 0.5) [a, b] = [b, a]; }
  else if (kind === 'Hd') { do { a = ri(2, 12); b = ri(2, 12); c = Math.hypot(a, b); } while (Number.isInteger(c) || a === b); }
  else { do { c = ri(6, 16); a = ri(2, c - 2); b = Math.sqrt(c * c - a * a); } while (Number.isInteger(b)); }
  return { kind, a, b, c, unit, hyp: kind[0] === 'H', dec: kind[1] === 'd' };
}
function startSida() {
  const tasks = ['Hi', 'Li', 'Hi', 'Li', 'Hd', 'Ld'].map(sidaTask);
  round('ss', tasks.length, (i, report) => {
    const t = tasks[i]; const u = t.unit;
    const labels = t.hyp ? [`${num(t.a)} ${u}`, 'x', `${num(t.b)} ${u}`] : [`${num(t.a)} ${u}`, `${num(t.c)} ${u}`, 'x'];
    drawTriangle($('ss-svg'), t.a, t.b, labels, t.hyp ? 1 : 2);
    const ans = t.hyp ? t.c : t.b;
    $('ss-q').innerHTML = `Hur lång är sidan <b class="x">x</b>?${t.dec ? ' Avrunda till en decimal.' : ''}`;
    const sq = (v) => num(v * v, 2);
    const solution = t.hyp
      ? `x är hypotenusan (mittemot den räta vinkeln): x² = ${num(t.a)}² + ${num(t.b)}² = ${sq(t.a)} + ${sq(t.b)} = ${sq(t.c)}, så x = √${sq(t.c)} ${t.dec ? '≈ ' + num(t.c) : '= ' + num(t.c)} ${u}.`
      : `x är en katet, hypotenusan är ${num(t.c)} ${u}: x² = ${num(t.c)}² − ${num(t.a)}² = ${sq(t.c)} − ${sq(t.a)} = ${sq(t.b)}, så x = √${sq(t.b)} ${t.dec ? '≈ ' + num(t.b) : '= ' + num(t.b)} ${u}.`;
    const hint = (v) => {
      if (t.hyp) {
        if (close(v, t.a + t.b)) return 'Du lade ihop sidorna. Det är <b>kvadraterna</b> som ska läggas ihop: x² = a² + b².';
        if (close(v, t.c * t.c)) return 'Du räknade ut x². Dra roten ur för att få x.';
        return 'x står mittemot den räta vinkeln, så x är hypotenusan: x² = a² + b².';
      }
      if (close(v, Math.hypot(t.c, t.a))) return 'Du lade ihop kvadraterna – men x är en <b>katet</b>. Hypotenusan är redan given, så x² = c² − a².';
      if (close(v, t.c - t.a)) return 'Sidorna dras inte ifrån direkt – det är kvadraterna: x² = c² − a².';
      if (close(v, t.b * t.b)) return 'Du räknade ut x². Dra roten ur för att få x.';
      return `Den längsta sidan, ${num(t.c)} ${u}, står mittemot den räta vinkeln. x är en katet: x² = c² − a².`;
    };
    numberTask('ss', { unit: u, answer: ans, tol: 0.051, hint, solution, report });
  });
}

// ============ Station 3: Rätvinklig? – sort cards ============
const RV = [
  // [sides, unit, context or '']
  [[3, 4, 5], 'cm', ''], [[6, 10, 8], 'cm', ''], [[5, 12, 13], 'cm', ''], [[17, 8, 15], 'm', ''], [[7, 24, 25], 'cm', ''],
  [[20, 21, 29], 'mm', ''], [[1.5, 2, 2.5], 'm', ''], [[12, 35, 37], 'dm', ''],
  [[60, 80, 100], 'cm', 'En snickare kollar ett hörn: 60 cm längs ena väggen, 80 cm längs den andra och 100 cm snett emellan.'],
  [[90, 120, 150], 'cm', 'En hörnsoffa: sidorna mot väggarna är 90 cm och 120 cm, och 150 cm snett emellan.'],
  [[4, 5, 6], 'cm', ''], [[5, 6, 8], 'cm', ''], [[6, 8, 11], 'cm', ''], [[5, 12, 14], 'm', ''], [[10, 11, 15], 'cm', ''],
  [[2, 3, 4], 'm', ''], [[8, 15, 16], 'cm', ''], [[9, 12, 16], 'dm', ''], [[6, 7, 9], 'cm', ''], [[7, 24, 26], 'mm', ''],
  [[3, 4, 5.1], 'm', 'En altan: sidorna är 3 m och 4 m, och diagonalen är 5,1 m.'],
  [[2, 2, 3], 'm', 'En trekantig rabatt: två sidor är 2 m och den tredje 3 m.'],
];
function startRatvinklig() {
  const right = RV.filter(([s]) => { const [x, y, z] = [...s].sort((p, q) => p - q); return Math.abs(x * x + y * y - z * z) < 1e-9; });
  const notRight = RV.filter((r) => !right.includes(r));
  const k = ri(2, 4);
  const deck = shuffle([...shuffle(right).slice(0, k), ...shuffle(notRight).slice(0, 6 - k)]);
  const card = $('rv-card'); const yes = $('rv-yes'); const no = $('rv-no');
  let placed = { yes: 0, no: 0 }; let current = null; let busy = false;
  const counts = () => { $('rv-yes-n').textContent = placed.yes ? `${placed.yes} kort` : ''; $('rv-no-n').textContent = placed.no ? `${placed.no} kort` : ''; };
  counts();
  // drag the card with a finger or the mouse
  let start = null;
  card.onpointerdown = (e) => { if (busy) return; G.audio(); start = [e.clientX, e.clientY]; card.setPointerCapture?.(e.pointerId); card.classList.add('lift'); };
  card.onpointermove = (e) => {
    if (!start) return;
    card.style.transform = `translate(${e.clientX - start[0]}px, ${e.clientY - start[1]}px)`;
    const over = binAt(e.clientX, e.clientY);
    yes.classList.toggle('over', over === yes); no.classList.toggle('over', over === no);
  };
  const drop = (e) => {
    if (!start) return; start = null; card.classList.remove('lift');
    const over = binAt(e.clientX, e.clientY); yes.classList.remove('over'); no.classList.remove('over');
    card.style.transform = '';
    if (over) place(over === yes);
  };
  card.onpointerup = drop; card.onpointercancel = () => { start = null; card.style.transform = ''; card.classList.remove('lift'); };
  const binAt = (x, y) => [yes, no].find((b) => { const r = b.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
  yes.onclick = () => { if (!busy) place(true); }; no.onclick = () => { if (!busy) place(false); };
  let report = null;
  function place(saidRight) {
    busy = true; yes.disabled = no.disabled = true;
    const [s, u] = current; const [x, y, z] = [...s].sort((p, q) => p - q);
    const isRight = Math.abs(x * x + y * y - z * z) < 1e-9;
    placed[saidRight ? 'yes' : 'no']++; counts();
    const sq = (v) => num(v * v, 2);
    const calc = `Längsta sidan är ${num(z, 2)} ${u}. ${num(x, 2)}² + ${num(y, 2)}² = ${sq(x)} + ${sq(y)} = ${num(x * x + y * y, 2)} och ${num(z, 2)}² = ${sq(z)}.`;
    const verdict = isRight ? 'Lika – alltså är triangeln rätvinklig.' : `${num(x * x + y * y, 2)} ≠ ${sq(z)} – alltså är den inte rätvinklig.`;
    card.classList.add('placed', isRight ? 'is-yes' : 'is-no');
    card.querySelector('.verdict').textContent = isRight ? '✔ Rätvinklig' : '✘ Inte rätvinklig';
    if (saidRight === isRight) feedback($('rv-fb'), true, `✔ Rätt! ${calc} ${verdict}`);
    else { sk('hint'); feedback($('rv-fb'), false, `✘ Inte riktigt. ${calc} ${verdict}${isRight ? '' : ' Det kan se rätt ut för ögat, men räkningen avgör.'}`); }
    report(saidRight === isRight);
  }
  round('rv', deck.length, (i, rep) => {
    report = rep; current = deck[i]; busy = false; yes.disabled = no.disabled = false;
    const [s, u, ctx] = current;
    card.className = 'tcard';
    card.innerHTML = `${ctx ? `<p class="ctx">${ctx}</p>` : '<p class="ctx">En triangel har sidorna</p>'}<p class="sides">${s.map((v) => `${num(v, 2)} ${u}`).join(' · ')}</p><p class="verdict"></p>`;
    card.setAttribute('aria-label', `Triangel med sidorna ${s.map((v) => `${num(v, 2)} ${u}`).join(', ')}`);
  });
}

// ============ Station 4: Kartan – distance as the crow flies ============
const PLACES = [['Hemma', 'Skolan'], ['Busshållplatsen', 'Hallen'], ['Kiosken', 'Badet'], ['Biblioteket', 'Skateparken'], ['Fotbollsplanen', 'Affären'], ['Stationen', 'Bion']];
const SCALES = [ // [text, metres per square, how]
  ['1 ruta = 50 m', 50, ''], ['1 ruta = 100 m', 100, ''], ['1 ruta = 20 m', 20, ''],
  ['Skala 1:10 000. En ruta är 1 cm på kartan.', 100, '1 cm · 10 000 = 10 000 cm = 100 m'],
  ['Skala 1:5 000. En ruta är 2 cm på kartan.', 100, '2 cm · 5 000 = 10 000 cm = 100 m'],
  ['Skala 1:5 000. En ruta är 1 cm på kartan.', 50, '1 cm · 5 000 = 5 000 cm = 50 m'],
  ['Skala 1:2 000. En ruta är 1 cm på kartan.', 20, '1 cm · 2 000 = 2 000 cm = 20 m'],
  ['Skala 1:25 000. En ruta är 2 cm på kartan.', 500, '2 cm · 25 000 = 50 000 cm = 500 m'],
];
function startKartan() {
  const svg = $('ka-svg'); const kp = KP.ka;
  const tasks = [];
  for (let i = 0; i < 5; i++) {
    let A; let B;
    do { A = [ri(1, 9), ri(1, 6)]; B = [ri(1, 9), ri(1, 6)]; } while (Math.abs(A[0] - B[0]) < 2 || Math.abs(A[1] - B[1]) < 2);
    tasks.push({ A, B, names: shuffle(pick(PLACES)), scale: i < 2 ? pick(SCALES.slice(0, 3)) : pick(SCALES.slice(3)) });
  }
  G.cleanups.push(() => { svg.innerHTML = ''; });
  round('ka', tasks.length, (i, report) => {
    const { A, B, names, scale } = tasks[i]; const [stext, m, how] = scale;
    const dx = Math.abs(A[0] - B[0]); const dy = Math.abs(A[1] - B[1]);
    let C; do { C = [ri(0, 10), ri(0, 7)]; } while ((C[0] === A[0] && C[1] === B[1]) || (C[0] === B[0] && C[1] === A[1]) || (C[0] === A[0] && C[1] === A[1]) || (C[0] === B[0] && C[1] === B[1]));
    let done = false; let hinted = false;
    kp.show(false);
    const nm = (k) => `<b>${names[k]} (${names[k][0]})</b>`;
    $('ka-q').innerHTML = `<span class="tag">${stext}</span> Dra det orangea hörnet så att du får en rätvinklig triangel med fågelvägen från ${nm(0)} till ${nm(1)} som hypotenusa.`;
    svg.innerHTML = '';
    // the map
    S('rect', { x: 0, y: 0, width: 10, height: 7, class: 'map' }, svg);
    S('ellipse', { cx: 8.3, cy: 1.2, rx: 1.4, ry: 0.8, class: 'lake' }, svg);
    S('rect', { x: 0.4, y: 4.6, width: 2.4, height: 2, rx: 0.4, class: 'park' }, svg);
    S('path', { d: 'M0 3.5 H10 M5.5 0 V7', class: 'road' }, svg);
    for (let x = 0; x <= 10; x++) S('line', { x1: x, y1: 0, x2: x, y2: 7, class: 'mapgrid' }, svg);
    for (let y = 0; y <= 7; y++) S('line', { x1: 0, y1: y, x2: 10, y2: y, class: 'mapgrid' }, svg);
    S('line', { x1: A[0], y1: A[1], x2: B[0], y2: B[1], class: 'crow' }, svg);
    const legs = S('g', {}, svg);
    for (const [P, name] of [[A, names[0]], [B, names[1]]]) {
      S('circle', { cx: P[0], cy: P[1], r: 0.36, class: 'place' }, svg);
      T(svg, P[0], P[1] + 0.02, name[0], { class: 'placeletter', 'font-size': 0.42 });
    }
    const h = S('g', { role: 'button', 'aria-label': 'Hörnet. Flytta med piltangenterna.' }, svg);
    S('circle', { r: 0.75, fill: 'transparent' }, h);
    S('circle', { r: 0.3, fill: 'var(--accent)', stroke: '#fff', 'stroke-width': 0.08 }, h);
    delete h.dataset.locked;
    const drawLegs = (ok) => {
      legs.innerHTML = '';
      S('polyline', { points: `${A[0]},${A[1]} ${C[0]},${C[1]} ${B[0]},${B[1]}`, class: ok ? 'leg ok' : 'leg' }, legs);
      if (ok) {
        const vx = (A[0] === C[0] ? B : A); const vy = (A[0] === C[0] ? A : B);
        const oy = Math.sign(C[1] - vy[1]) * 0.42; const ox = Math.sign(C[0] - vx[0]) * 0.95;
        T(legs, (C[0] + vx[0]) / 2, clamp(C[1] + oy, 0.3, 6.7), `${dx} rutor`, { class: 'leglab', 'font-size': 0.45 });
        T(legs, clamp(C[0] + ox, 0.9, 9.1), (C[1] + vy[1]) / 2, `${dy} rutor`, { class: 'leglab', 'font-size': 0.45 });
        const sx = Math.sign(vx[0] - C[0]) * 0.35; const sy = Math.sign(vy[1] - C[1]) * 0.35;
        S('path', { d: `M${C[0] + sx},${C[1]} V${C[1] + sy} H${C[0]}`, class: 'rangle thin' }, legs);
      }
      h.setAttribute('transform', `translate(${C[0]},${C[1]})`);
    };
    const valid = () => (C[0] === A[0] && C[1] === B[1]) || (C[0] === B[0] && C[1] === A[1]);
    const move = (x, y) => { const n = [clamp(Math.round(x), 0, 10), clamp(Math.round(y), 0, 7)]; if (n[0] !== C[0] || n[1] !== C[1]) { C = n; drawLegs(false); } };
    const release = () => {
      if (done) return;
      if (valid()) {
        done = true; h.dataset.locked = '1'; drawLegs(true); G.tone(700, 0.1, 0.12);
        $('ka-fb').className = 'feedback'; $('ka-fb').innerHTML = `Bra – en rätvinklig triangel. Kateterna är <b>${dx}</b> och <b>${dy}</b> rutor.`;
        $('ka-q').innerHTML = `<span class="tag">${stext}</span> Hur långt är det fågelvägen från ${nm(0)} till ${nm(1)}? Svara i hela meter.`;
        const d = Math.hypot(dx, dy) * m;
        const sol = `Fågelvägen i rutor: √(${dx}² + ${dy}²) = √${dx * dx + dy * dy} ${Number.isInteger(Math.hypot(dx, dy)) ? '=' : '≈'} ${num(Math.hypot(dx, dy), 2)} rutor. ${how ? how + ', så 1 ruta = ' + m + ' m. ' : ''}${num(Math.hypot(dx, dy), 2)} · ${m} m ≈ ${num(d, 0)} m.`;
        numberTask('ka', { unit: 'm', answer: d, tol: Math.max(1, d * 0.012), solution: sol, report,
          hint: (v) => close(v, (dx + dy) * m) ? 'Det där är vägen längs rutorna. Fågelvägen är hypotenusan – den är kortare.'
            : close(v, Math.hypot(dx, dy)) ? `Det är avståndet i rutor. Gör om det till meter: 1 ruta = ${m} m.`
              : `Räkna först fågelvägen i rutor med Pythagoras sats, och gör sedan om till meter (1 ruta = ${m} m).` });
      } else if (!hinted) {
        hinted = true; sk('hint');
        feedback($('ka-fb'), false, '✘ Inte rätvinklig än. Hörnet ska ligga rakt under eller över den ena platsen och i samma höjd som den andra.');
      }
    };
    draggable(svg, h, (p) => move(p.x, p.y), release);
    arrows(h, (ddx, ddy) => { move(C[0] + ddx, C[1] - ddy); release(); });
    drawLegs(false);
  });
}

// ============ Station 5: Stege och skärm – Pythagoras in everyday life ============
function ladderScene(svg, L, d, h, mode) {
  // mode 'drag': the foot can be moved; 'h': height unknown; 'd': distance unknown
  svg.innerHTML = '';
  const sc = 52 / L; const wx = 16; const gy = 60;
  S('rect', { x: 0, y: 0, width: 100, height: gy, class: 'sky' }, svg);
  S('rect', { x: wx - 9, y: 2, width: 9, height: gy - 2, class: 'wall' }, svg);
  for (let y = 6; y < gy; y += 6) S('line', { x1: wx - 9, y1: y, x2: wx, y2: y, class: 'brick' }, svg);
  S('rect', { x: 0, y: gy, width: 100, height: 6, class: 'ground' }, svg);
  const g = S('g', {}, svg);
  const draw = (dd) => {
    g.innerHTML = '';
    const hh = Math.sqrt(L * L - dd * dd); const fx = wx + dd * sc; const ty = gy - hh * sc;
    if (mode === 'd') S('rect', { x: wx - 7, y: ty - 6, width: 6, height: 7, class: 'window' }, g);
    // rails and rungs
    const ux = (fx - wx) / (L * sc); const uy = (gy - ty) / (L * sc); const nx = uy * 1.4; const ny = ux * 1.4;
    S('line', { x1: wx + nx, y1: ty + ny, x2: fx + nx, y2: gy + ny, class: 'rail' }, g);
    S('line', { x1: wx - nx, y1: ty - ny, x2: fx - nx, y2: gy - ny, class: 'rail' }, g);
    for (let s = 0.3; s < L; s += 0.3) { const px = wx + ux * s * sc; const py = ty + uy * s * sc; S('line', { x1: px - nx, y1: py - ny, x2: px + nx, y2: py + ny, class: 'rung' }, g); }
    T(g, (wx + fx) / 2 + 5, (ty + gy) / 2 - 2, `${num(L)} m`, { class: 'lab', 'font-size': 4.6, 'text-anchor': 'start' });
    S('line', { x1: wx - 1.5, y1: gy - 0.5, x2: wx - 1.5, y2: ty, class: 'dim' }, g);
    T(g, wx - 5, (ty + gy) / 2, mode === 'd' ? `${num(h)} m` : 'h', { class: mode === 'd' ? 'lab' : 'lab miss', 'font-size': mode === 'd' ? 4.2 : 6 });
    S('line', { x1: wx, y1: gy + 3, x2: fx, y2: gy + 3, class: 'dim' }, g);
    T(g, (wx + fx) / 2, gy + 3 - 0.01, mode === 'd' ? 'x' : `${num(dd)} m`, { class: mode === 'd' ? 'lab miss onground' : 'lab onground', 'font-size': mode === 'd' ? 5.5 : 4.4 });
    return fx;
  };
  return { draw, sc, wx, gy };
}
function vardagTask(kind) {
  if (kind === 'ladderH' || kind === 'ladderD') {
    const L = pick([3, 3.5, 4, 4.5, 5, 6]);
    if (kind === 'ladderH') { const d = pick([0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5].filter((x) => x <= L / 3)); return { kind, L, d, ans: Math.sqrt(L * L - d * d) }; }
    const h = pick([2.5, 2.8, 3, 3.2, 3.6, 4, 4.2, 4.5, 5.5].filter((x) => x < L * 0.97 && x > L * 0.8)) || L * 0.9;
    return { kind, L, h: Math.round(h * 10) / 10, ans: Math.sqrt(L * L - Math.round(h * 10) * Math.round(h * 10) / 100) };
  }
  if (kind === 'tv') { const [w, h] = pick([[122, 69], [144, 81], [95, 54], [71, 40], [111, 62], [89, 50], [166, 93]]); return { kind, w, h, ans: Math.hypot(w, h) / 2.54 }; }
  if (kind === 'phone') { const [w, h] = pick([[6.8, 14.6], [7, 15], [7.1, 15.4], [6.4, 13.9], [7.4, 16]]); return { kind, w, h, ans: Math.hypot(w, h) / 2.54 }; }
  if (kind === 'kite') { const [L, d, h] = pick([[50, 30, 40], [25, 15, 20], [65, 25, 60], [100, 60, 80], [75, 45, 60], [85, 40, 75]]); return { kind, L, d, ans: h }; }
  if (kind === 'short') { const [w, h, c] = pick([[80, 60, 100], [120, 50, 130], [90, 120, 150], [40, 30, 50], [160, 120, 200], [240, 70, 250]]); return { kind, w, h, c, ans: w + h - c }; }
  const [name, w, h] = pick([['En fotbollsplan', 105, 68], ['En handbollsplan', 40, 20], ['En basketplan', 28, 15], ['En tennisbana', 23.8, 11], ['En ishockeyrink', 60, 30]]);
  return { kind: 'pitch', name, w, h, ans: Math.hypot(w, h) };
}
function startVardag() {
  const svg = $('va-svg');
  const tasks = [vardagTask('ladderH'), vardagTask('tv'), vardagTask(pick(['kite', 'short'])), vardagTask(pick(['pitch', 'phone'])), vardagTask('ladderD')];
  G.cleanups.push(() => { svg.innerHTML = ''; });
  round('va', tasks.length, (i, report) => {
    const t = tasks[i]; const kp = KP.va; kp.show(false);
    const sq = (v) => num(v * v, 2);
    if (t.kind === 'ladderH') {
      const sc = ladderScene(svg, t.L, 0, 0, 'h'); let d = Math.round((t.L * 0.55) * 10) / 10;
      let fx = sc.draw(d);
      const h = S('g', { role: 'slider', 'aria-label': 'Stegens fot. Flytta med piltangenterna.' }, svg);
      S('circle', { r: 7, fill: 'transparent' }, h); S('circle', { r: 2.2, fill: 'var(--accent)', stroke: '#fff', 'stroke-width': 0.6 }, h);
      const place = () => { h.setAttribute('transform', `translate(${fx},${sc.gy})`); };
      place();
      $('va-q').innerHTML = `Stegen är <b>${num(t.L)} m</b> lång. Dra stegens fot så att den står <b>${num(t.d)} m</b> från väggen.`;
      const set = (nd) => { nd = clamp(Math.round(nd * 10) / 10, 0.3, Math.round((t.L - 0.3) * 10) / 10); if (nd !== d) { d = nd; fx = sc.draw(d); place(); G.tone(250 + d * 80, 0.04, 0.04); } };
      const check = () => {
        if (Math.abs(d - t.d) > 0.001 || h.dataset.locked) return;
        h.dataset.locked = '1'; G.tone(700, 0.1, 0.12);
        $('va-q').innerHTML = `Stegen är <b>${num(t.L)} m</b> och foten står <b>${num(t.d)} m</b> från väggen. Hur högt upp på väggen når stegen? Avrunda till en decimal.`;
        numberTask('va', { unit: 'm', answer: t.ans, tol: 0.051, report,
          solution: `Stegen är hypotenusan: h² = ${num(t.L)}² − ${num(t.d)}² = ${sq(t.L)} − ${sq(t.d)} = ${num(t.L * t.L - t.d * t.d, 2)}, så h ≈ ${num(t.ans)} m.`,
          hint: (v) => close(v, Math.hypot(t.L, t.d)) ? 'Stegen är den längsta sidan (hypotenusan). Dra ifrån: h² = stegen² − avståndet².' : close(v, t.L - t.d) ? 'Det är kvadraterna som dras ifrån, inte sidorna.' : 'Stegen, väggen och marken bildar en rätvinklig triangel. Stegen är hypotenusan.' });
      };
      draggable(svg, h, (p) => set((p.x - sc.wx) / sc.sc), check);
      arrows(h, (dx) => { set(d + dx * 0.1); check(); });
      return;
    }
    svg.innerHTML = '';
    if (t.kind === 'ladderD') {
      ladderScene(svg, t.L, t.ans, t.h, 'd').draw(t.ans);
      $('va-q').innerHTML = `En <b>${num(t.L)} m</b> lång stege ska nå ett fönster <b>${num(t.h)} m</b> upp. Hur långt från väggen ska foten stå? Avrunda till en decimal.`;
      numberTask('va', { unit: 'm', answer: t.ans, report,
        solution: `x² = ${num(t.L)}² − ${num(t.h)}² = ${sq(t.L)} − ${sq(t.h)} = ${num(t.L * t.L - t.h * t.h, 2)}, så x ≈ ${num(t.ans)} m.`,
        hint: (v) => close(v, Math.hypot(t.L, t.h)) ? 'Stegen är hypotenusan, så du ska dra ifrån: x² = stegen² − höjden².' : 'Stegen är hypotenusan. Avståndet x är en katet: x² = stegen² − höjden².' });
      return;
    }
    if (t.kind === 'tv' || t.kind === 'phone') {
      const isTv = t.kind === 'tv';
      const ww = isTv ? 62 : 50 * t.w / t.h; const hh = isTv ? 62 * t.h / t.w : 50;
      const x0 = 50 - ww / 2; const y0 = 6;
      S('rect', { x: x0 - 1.5, y: y0 - 1.5, width: ww + 3, height: hh + 3, rx: isTv ? 1.5 : 3.5, class: 'bezel' }, svg);
      S('rect', { x: x0, y: y0, width: ww, height: hh, rx: isTv ? 0.5 : 2.5, class: 'screenrect' }, svg);
      if (isTv) S('path', { d: `M${50 - 8},${y0 + hh + 1.5} L${50 - 12},${y0 + hh + 6} M${50 + 8},${y0 + hh + 1.5} L${50 + 12},${y0 + hh + 6}`, class: 'rail' }, svg);
      S('line', { x1: x0, y1: y0 + hh, x2: x0 + ww, y2: y0, class: 'diag' }, svg);
      T(svg, 50 + 3, y0 + hh / 2 - 3, 'x', { class: 'lab miss', 'font-size': 6 });
      T(svg, 50, y0 + hh + (isTv ? 9 : 5), `${num(t.w)} cm`, { class: 'lab', 'font-size': 4.4 });
      T(svg, x0 - 3, y0 + hh / 2, `${num(t.h)} cm`, { class: 'lab', 'font-size': 4.4, 'text-anchor': 'end' });
      const cm = Math.hypot(t.w, t.h);
      $('va-q').innerHTML = isTv
        ? `En tv-skärm är <b>${num(t.w)} cm</b> bred och <b>${num(t.h)} cm</b> hög. Tv-storlek anges i tum längs diagonalen (1 tum = 2,54 cm). Hur många tum är den? Svara i hela tum.`
        : `En mobilskärm är <b>${num(t.w)} cm</b> bred och <b>${num(t.h)} cm</b> hög. Hur många tum är diagonalen (1 tum = 2,54 cm)? Avrunda till en decimal.`;
      numberTask('va', { unit: 'tum', answer: t.ans, tol: isTv ? 0.55 : 0.06, report,
        solution: `x² = ${num(t.w)}² + ${num(t.h)}² = ${sq(t.w)} + ${sq(t.h)} = ${num(cm * cm, 2)}, så x ≈ ${num(cm)} cm. ${num(cm)} / 2,54 ≈ ${num(t.ans, isTv ? 0 : 1)} tum.`,
        hint: (v) => Math.abs(v - cm) < 1 ? 'Det är diagonalen i centimeter. Dela med 2,54 för att få tum.' : 'Diagonalen är hypotenusan i en rätvinklig triangel med bredden och höjden som kateter. Räkna i cm först, dela sedan med 2,54.' });
      return;
    }
    if (t.kind === 'kite') {
      S('rect', { x: 0, y: 0, width: 100, height: 58, class: 'sky' }, svg); S('rect', { x: 0, y: 58, width: 100, height: 8, class: 'ground' }, svg);
      const sc = Math.min(70 / t.d, 48 / t.ans); const px = 14; const kx = px + t.d * sc; const ky = 58 - t.ans * sc;
      S('line', { x1: px, y1: 55, x2: kx, y2: ky, class: 'string' }, svg);
      S('polygon', { points: `${kx},${ky - 4} ${kx + 3},${ky} ${kx},${ky + 5} ${kx - 3},${ky}`, class: 'kite' }, svg);
      S('circle', { cx: px, cy: 51, r: 1.6, class: 'person' }, svg); S('line', { x1: px, y1: 52.6, x2: px, y2: 58, class: 'personline' }, svg);
      S('line', { x1: kx, y1: ky + 5, x2: kx, y2: 58, class: 'dim' }, svg);
      S('line', { x1: px, y1: 61.5, x2: kx, y2: 61.5, class: 'dim' }, svg);
      T(svg, (px + kx) / 2 - 4, (55 + ky) / 2 - 3, `${t.L} m`, { class: 'lab', 'font-size': 4.6, 'text-anchor': 'end' });
      T(svg, (px + kx) / 2, 61.5, `${t.d} m`, { class: 'lab onground', 'font-size': 4.4 });
      T(svg, kx + 3, (ky + 58) / 2, 'h', { class: 'lab miss', 'font-size': 6, 'text-anchor': 'start' });
      $('va-q').innerHTML = `Draksnöret är <b>${t.L} m</b> långt och spänt. Draken är rakt ovanför en punkt <b>${t.d} m</b> bort. Hur högt flyger draken? (Räkna från handen.)`;
      numberTask('va', { unit: 'm', answer: t.ans, report,
        solution: `Snöret är hypotenusan: h² = ${t.L}² − ${t.d}² = ${num(t.L * t.L)} − ${num(t.d * t.d)} = ${num(t.ans * t.ans)}, så h = ${t.ans} m.`,
        hint: (v) => close(v, Math.hypot(t.L, t.d)) ? 'Snöret är den längsta sidan – dra ifrån: h² = snöret² − avståndet².' : 'Snöret, marken och höjden bildar en rätvinklig triangel där snöret är hypotenusan.' });
      return;
    }
    if (t.kind === 'short') {
      const sc = Math.min(76 / t.w, 46 / t.h); const x0 = 50 - t.w * sc / 2; const y0 = 33 - t.h * sc / 2; const W = t.w * sc; const H = t.h * sc;
      S('rect', { x: x0, y: y0, width: W, height: H, rx: 1, class: 'park' }, svg);
      S('polyline', { points: `${x0},${y0 + H} ${x0 + W},${y0 + H} ${x0 + W},${y0}`, class: 'path-around' }, svg);
      S('line', { x1: x0, y1: y0 + H, x2: x0 + W, y2: y0, class: 'diag' }, svg);
      T(svg, x0 + W / 2, y0 + H + 4.5, `${t.w} m`, { class: 'lab', 'font-size': 4.4 });
      T(svg, x0 + W + 2, y0 + H / 2, `${t.h} m`, { class: 'lab', 'font-size': 4.4, 'text-anchor': 'start' });
      $('va-q').innerHTML = `En park är <b>${t.w} m</b> lång och <b>${t.h} m</b> bred. Du kan gå runt hörnet eller snett över gräset. Hur många meter <b>kortare</b> är vägen snett över?`;
      numberTask('va', { unit: 'm', answer: t.ans, report,
        solution: `Snett över: √(${t.w}² + ${t.h}²) = √${num(t.c * t.c)} = ${t.c} m. Runt hörnet: ${t.w} + ${t.h} = ${t.w + t.h} m. Skillnad: ${t.w + t.h} − ${t.c} = ${t.ans} m.`,
        hint: (v) => close(v, t.c) ? `${t.c} m är vägen snett över. Hur mycket kortare är den än ${t.w} + ${t.h} m?` : 'Räkna ut diagonalen med Pythagoras sats och jämför med vägen runt hörnet.' });
      return;
    }
    if (t.kind === 'pitch') {
      const sc = Math.min(76 / t.w, 46 / t.h); const x0 = 50 - t.w * sc / 2; const y0 = 31 - t.h * sc / 2; const W = t.w * sc; const H = t.h * sc;
      S('rect', { x: x0, y: y0, width: W, height: H, class: 'pitch' }, svg);
      S('line', { x1: 50, y1: y0, x2: 50, y2: y0 + H, class: 'pitchline' }, svg);
      S('circle', { cx: 50, cy: y0 + H / 2, r: Math.min(H / 5, 6), class: 'pitchline' }, svg);
      S('line', { x1: x0, y1: y0 + H, x2: x0 + W, y2: y0, class: 'diag' }, svg);
      T(svg, x0 + W * 0.35, y0 + H * 0.45, 'x', { class: 'lab miss', 'font-size': 6 });
      T(svg, 50, y0 + H + 4.5, `${num(t.w)} m`, { class: 'lab', 'font-size': 4.4 });
      T(svg, x0 + W + 2, y0 + H / 2, `${num(t.h)} m`, { class: 'lab', 'font-size': 4.4, 'text-anchor': 'start' });
      $('va-q').innerHTML = `${t.name} är <b>${num(t.w)} m</b> lång och <b>${num(t.h)} m</b> bred. Hur långt är det från hörn till hörn, snett över? Svara i hela meter.`;
      numberTask('va', { unit: 'm', answer: t.ans, tol: 0.55, report,
        solution: `x² = ${num(t.w)}² + ${num(t.h)}² = ${sq(t.w)} + ${sq(t.h)} = ${num(t.w * t.w + t.h * t.h, 2)}, så x ≈ ${num(t.ans)} ≈ ${num(t.ans, 0)} m.`,
        hint: (v) => close(v, t.w + t.h) ? 'Du lade ihop sidorna. Lägg ihop kvadraterna och dra roten ur.' : 'Diagonalen är hypotenusan, längden och bredden är kateter.' });
    }
  });
}

// ============ Station 6: Skuggorna – similar triangles ============
const SMALL = [['Du', 1.6, 'person'], ['En meterstav', 1, 'stick'], ['En käpp', 1.2, 'stick'], ['Din kompis', 1.5, 'person'], ['En skylt', 2, 'sign']];
const BIG = [['flaggstången', 'flag'], ['trädet', 'tree'], ['lyktstolpen', 'lamp'], ['klätterväggen', 'wall'], ['masten', 'flag']];
function startSkuggor() {
  const svg = $('sk-svg'); const range = $('sk-range');
  const tasks = [];
  while (tasks.length < 5) {
    const [sname, p, stype] = pick(SMALL); const s = pick([0.8, 1, 1.2, 1.5, 2, 2.4]); const k = pick([2, 2.5, 3, 3.5, 4, 4.5, 5, 6]);
    const S2 = Math.round(k * s * 100) / 100; if (Math.abs(S2 * 10 - Math.round(S2 * 10)) > 1e-9) continue;
    if (tasks.some((t) => t.k === k)) continue;
    const [bname, btype] = pick(BIG);
    tasks.push({ sname, p, stype, s, k, S: S2, H: k * p, bname, btype });
  }
  G.cleanups.push(() => { svg.innerHTML = ''; range.oninput = null; });
  round('sk', tasks.length, (i, report) => {
    const t = tasks[i]; const kp = KP.sk; kp.show(false);
    let matched = false;
    range.value = 1; range.disabled = false; $('sk-slide').hidden = false;
    const gy = 56; const x1 = 15; const sc = Math.min((94 - x1 - 9) / (t.s + t.S), 46 / t.H);
    const bx = x1 + t.s * sc + 9;
    const ghost = (k) => {
      svg.querySelector('.ghost-g')?.remove();
      const g = S('g', { class: 'ghost-g' }, svg);
      S('polygon', { points: `${bx},${gy} ${bx},${gy - k * t.p * sc} ${bx + k * t.s * sc},${gy}`, class: 'ghost' + (matched ? ' on' : '') }, g);
      $('sk-k').textContent = `k = ${num(k)}`;
    };
    svg.innerHTML = '';
    S('rect', { x: 0, y: 0, width: 100, height: gy, class: 'sky' }, svg);
    S('circle', { cx: 92, cy: 7, r: 4, class: 'sun' }, svg);
    S('rect', { x: 0, y: gy, width: 100, height: 8, class: 'ground' }, svg);
    // small object and its shadow
    const drawObj = (x, h, type) => {
      if (type === 'person') { S('circle', { cx: x, cy: gy - h + 1.6, r: 1.6, class: 'person' }, svg); S('line', { x1: x, y1: gy - h + 3.2, x2: x, y2: gy, class: 'personline' }, svg); }
      else if (type === 'tree') { S('line', { x1: x, y1: gy, x2: x, y2: gy - h * 0.45, class: 'trunk' }, svg); S('ellipse', { cx: x, cy: gy - h * 0.7, rx: Math.max(3, h * 0.18), ry: h * 0.3, class: 'crown' }, svg); }
      else if (type === 'flag') { S('line', { x1: x, y1: gy, x2: x, y2: gy - h, class: 'pole' }, svg); S('rect', { x, y: gy - h, width: 6, height: 4, class: 'flag' }, svg); }
      else if (type === 'lamp') { S('line', { x1: x, y1: gy, x2: x, y2: gy - h, class: 'pole' }, svg); S('rect', { x: x - 2, y: gy - h, width: 4, height: 2, class: 'lamp' }, svg); }
      else if (type === 'wall') { S('rect', { x: x - 2.5, y: gy - h, width: 2.5, height: h, class: 'wallobj' }, svg); }
      else if (type === 'sign') { S('line', { x1: x, y1: gy, x2: x, y2: gy - h, class: 'pole thin' }, svg); S('rect', { x: x - 2, y: gy - h, width: 4, height: 3, class: 'flag' }, svg); }
      else S('line', { x1: x, y1: gy, x2: x, y2: gy - h, class: 'pole thin' }, svg);
    };
    S('line', { x1: x1, y1: gy, x2: x1 + t.s * sc, y2: gy, class: 'shadow' }, svg);
    S('line', { x1: bx, y1: gy, x2: bx + t.S * sc, y2: gy, class: 'shadow' }, svg);
    S('line', { x1: x1, y1: gy - t.p * sc, x2: x1 + t.s * sc, y2: gy, class: 'ray' }, svg);
    S('line', { x1: bx, y1: gy - t.H * sc, x2: bx + t.S * sc, y2: gy, class: 'ray' }, svg);
    drawObj(x1, t.p * sc, t.stype); drawObj(bx, t.H * sc, t.btype);
    T(svg, x1 + t.s * sc / 2, gy + 4.2, `${num(t.s)} m`, { class: 'lab', 'font-size': 4 });
    T(svg, x1 - 2, gy - t.p * sc / 2, `${num(t.p)} m`, { class: 'lab', 'font-size': 4, 'text-anchor': 'end' });
    T(svg, bx + t.S * sc / 2, gy + 4.2, `${num(t.S)} m`, { class: 'lab', 'font-size': 4 });
    T(svg, bx - 2, gy - t.H * sc / 2, 'x', { class: 'lab miss', 'font-size': 6, 'text-anchor': 'end' });
    ghost(1);
    $('sk-q').innerHTML = `${t.sname} (${num(t.p)} m) får <b>${num(t.s)} m</b> skugga. Samtidigt får ${t.bname} <b>${num(t.S)} m</b> skugga. Dra reglaget och förstora den lilla triangeln tills den passar på den stora.`;
    range.oninput = () => {
      const k = Number(range.value);
      if (!matched && Math.abs(k - t.k) < 0.001) {
        matched = true; range.disabled = true; G.tone(700, 0.1, 0.12); ghost(k);
        $('sk-fb').className = 'feedback'; $('sk-fb').innerHTML = `Den passar! Den stora triangeln är <b>${num(t.k)} gånger</b> så stor: ${num(t.S)} / ${num(t.s)} = ${num(t.k)}. Trianglarna är likformiga.`;
        $('sk-q').innerHTML = `Hur hög är ${t.bname}?${Math.abs(t.H * 10 - Math.round(t.H * 10)) > 1e-9 ? ' Avrunda till en decimal.' : ''}`;
        numberTask('sk', { unit: 'm', answer: t.H, tol: 0.051, report,
          solution: `Skalfaktorn är ${num(t.S)} / ${num(t.s)} = ${num(t.k)}. Alla sidor förstoras lika mycket: x = ${num(t.k)} · ${num(t.p)} = ${num(t.H, 2)} m.`,
          hint: (v) => close(v, t.p + t.S - t.s) ? 'Du lade till skillnaden. Likformiga trianglar förstoras genom att <b>multiplicera</b> alla sidor med samma tal.' : `Skuggan är ${num(t.k)} gånger så lång. Då är höjden också ${num(t.k)} gånger så stor.` });
      } else if (!matched) ghost(k);
    };
  });
}

// ============ The quiz: eight from the bank, an explanation after a wrong answer too ============
// [question, the right answer, three wrong ones, the explanation]
const BANK = [
  ['Vilken sida är hypotenusan i en rätvinklig triangel?', 'Den som står mittemot den räta vinkeln', 'Den kortaste sidan', 'Den sida som är vågrät', 'Vilken som helst av sidorna', 'Hypotenusan står mittemot den räta vinkeln och är alltid den längsta sidan.'],
  ['Kateterna är 6 cm och 8 cm. Hur lång är hypotenusan?', '10 cm', '14 cm', '12 cm', '100 cm', '6² + 8² = 36 + 64 = 100, och √100 = 10.'],
  ['Hypotenusan är 13 cm och ena kateten 5 cm. Hur lång är den andra kateten?', '12 cm', '8 cm', '14 cm', '18 cm', '13² − 5² = 169 − 25 = 144, och √144 = 12.'],
  ['Vilken triangel är rätvinklig?', '9 cm, 12 cm, 15 cm', '4 cm, 5 cm, 6 cm', '5 cm, 6 cm, 8 cm', '2 cm, 3 cm, 4 cm', '9² + 12² = 81 + 144 = 225 = 15².'],
  ['Vad säger Pythagoras sats?', 'a² + b² = c² i en rätvinklig triangel', 'a + b = c i alla trianglar', 'Vinkelsumman i en triangel är 180°', 'a · b = c² i en rätvinklig triangel', 'Kvadraterna på kateterna har tillsammans samma area som kvadraten på hypotenusan. Det gäller bara rätvinkliga trianglar.'],
  ['En snickare mäter 30 cm och 40 cm längs två väggar från ett hörn. Vad ska det vara snett emellan om hörnet är rätt?', '50 cm', '70 cm', '60 cm', '45 cm', '30² + 40² = 900 + 1 600 = 2 500 = 50². Det är 3-4-5 förstorat tio gånger.'],
  ['Kvadraterna på kateterna har arean 9 cm² och 16 cm². Vilken area har kvadraten på hypotenusan?', '25 cm²', '7 cm²', '144 cm²', '5 cm²', 'Areorna läggs ihop: 9 + 16 = 25 cm². Hypotenusan blir då 5 cm.'],
  ['En triangel har sidorna 7, 24 och 25. Är den rätvinklig?', 'Ja, eftersom 7² + 24² = 25²', 'Nej, eftersom 7 + 24 ≠ 25', 'Nej, 25 är för lång', 'Det går inte att avgöra', '49 + 576 = 625 = 25². Stämmer sambandet är triangeln rätvinklig – satsen gäller åt båda hållen.'],
  ['Varför räcker det inte att titta på en triangel för att veta om den är rätvinklig?', 'En vinkel på 88° och en på 90° ser nästan likadana ut', 'Ritningar visar aldrig vinklar', 'Rätvinkliga trianglar ritas alltid snett', 'Det räcker att titta', 'Ögat ser inte skillnad på några grader. Räkna: stämmer a² + b² = c² är vinkeln exakt 90°.'],
  ['√50 ligger mellan …', '7 och 8', '6 och 7', '8 och 9', '24 och 26', '7² = 49 och 8² = 64, så √50 är lite mer än 7.'],
  ['En 5 m lång stege står 3 m från väggen. Hur högt når den?', '4 m', '2 m', '8 m', '5,8 m', '5² − 3² = 25 − 9 = 16 och √16 = 4. Stegen är hypotenusan.'],
  ['En tv-skärms storlek i tum mäts …', 'längs diagonalen', 'längs bredden', 'längs höjden', 'runt kanten', 'Diagonalen räknas ut ur bredd och höjd med Pythagoras sats. 1 tum = 2,54 cm.'],
  ['På en karta i skala 1:10 000 är avståndet 3 cm. Hur långt är det i verkligheten?', '300 m', '30 m', '3 km', '3 000 m', '3 cm · 10 000 = 30 000 cm = 300 m.'],
  ['En karta har skala 1:50 000. Vad betyder det?', '1 cm på kartan är 50 000 cm i verkligheten', '1 cm på kartan är 50 000 m i verkligheten', 'Kartan är 50 000 gånger större än verkligheten', '1 m på kartan är 50 m i verkligheten', '50 000 cm = 500 m. Varje centimeter på kartan är alltså 500 m.'],
  ['Två trianglar är likformiga och den stora är 3 gånger så stor. En sida i den lilla är 4 cm. Hur lång är motsvarande sida i den stora?', '12 cm', '7 cm', '4 cm', '1,3 cm', 'Likformiga figurer: alla sidor multipliceras med samma tal, här 3. 4 · 3 = 12 cm.'],
  ['Vad betyder det att två trianglar är likformiga?', 'De har samma vinklar, och sidorna är förstorade lika mycket', 'De är exakt lika stora', 'De har samma omkrets', 'De har samma area', 'Likformiga figurer har samma form: samma vinklar, och alla sidor är förstorade eller förminskade med samma skalfaktor.'],
  ['En meterstav (1 m) ger 1,5 m skugga. Samtidigt ger en flaggstång 12 m skugga. Hur hög är flaggstången?', '8 m', '18 m', '11,5 m', '10 m', 'Skuggan är 12 / 1,5 = 8 gånger längre, så stången är 8 · 1 m = 8 m.'],
  ['Alla sidor i en figur fördubblas. Vad händer med arean?', 'Den blir 4 gånger så stor', 'Den fördubblas', 'Den blir 8 gånger så stor', 'Den ändras inte', 'Arean förstoras med skalfaktorn i kvadrat: 2² = 4.'],
  ['Två trianglar är kongruenta. Vad betyder det?', 'De har samma form och samma storlek', 'De har samma form men olika storlek', 'De har samma area men olika form', 'De är båda rätvinkliga', 'Kongruenta figurer kan läggas exakt på varandra. Likformiga har bara samma form.'],
  ['Du går 300 m österut och sedan 400 m norrut. Hur långt är det fågelvägen tillbaka?', '500 m', '700 m', '350 m', '600 m', '300² + 400² = 90 000 + 160 000 = 250 000, och √250 000 = 500.'],
  ['Hur vet man att a² + b² = c² gäller för alla rätvinkliga trianglar, inte bara 3-4-5?', 'Det finns bevis, till exempel med fyra likadana trianglar i en kvadrat', 'Man har mätt väldigt många trianglar', 'Det gäller bara för heltal', 'Det är en regel som någon har bestämt', 'Att mäta exempel räcker inte. Ett bevis – som det med fyra trianglar i Kvadraterna – fungerar för alla a och b.'],
  ['Kateterna är 1 och 1. Hur lång är hypotenusan?', '√2 ≈ 1,4', '2', '1', '√1 = 1', '1² + 1² = 2, så c = √2 ≈ 1,41. Det är diagonalen i en kvadrat med sidan 1.'],
  ['En rektangel är 8 cm bred och 6 cm hög. Hur lång är diagonalen?', '10 cm', '14 cm', '7 cm', '48 cm', 'Diagonalen delar rektangeln i två rätvinkliga trianglar: 8² + 6² = 100, √100 = 10.'],
  ['En ritning i skala 1:50 visar ett rum som är 8 cm brett. Hur brett är rummet?', '4 m', '40 cm', '8 m', '50 cm', '8 cm · 50 = 400 cm = 4 m.'],
  ['En modell av en båt är i skala 1:20 och 30 cm lång. Hur lång är båten?', '6 m', '60 cm', '20 m', '50 cm', '30 cm · 20 = 600 cm = 6 m.'],
  ['Kateterna är 5 och 5. Vilket är rimligast för hypotenusan?', 'Ungefär 7,1', 'Exakt 10', 'Exakt 5', 'Ungefär 3,5', 'Hypotenusan är längre än varje katet men kortare än summan: √50 ≈ 7,1.'],
];
function startQuiz() {
  const qs = shuffle(BANK).slice(0, 8);
  round('quiz', qs.length, (i, report) => {
    const [q, ...rest] = qs[i]; const answers = rest.slice(0, 4); const why = rest[4];
    $('quiz-q').innerHTML = q;
    choices($('quiz-choices'), answers,
      (first) => { feedback($('quiz-fb'), true, `✔ Rätt! ${why}`); report(first); },
      () => feedback($('quiz-fb'), false, `✘ Inte riktigt. Så här: ${why} Välj igen.`));
  });
}
