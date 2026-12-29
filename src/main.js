// ECG Arrhythmia Detector. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import { Model, read, resample, parse } from './ecg.js';
const $ = (id) => document.getElementById(id),
  el = (t, ...k) => {
    const e = document.createElement(t);
    e.append(...k);
    return e;
  },
  pct = (v) => (v * 100).toFixed(v > 0.995 || v < 0.1 ? 1 : 0) + '%',
  COLOR = ['#10382d', '#9a4a00', '#b0124f'],
  NAME = ['Normal', 'Early beat, from above the ventricles', 'Beat from the ventricles'],
  SHORT = ['normal', 'early', 'ventricular'],
  NOTE = {
    100: 'Mostly normal',
    200: 'Many ventricular beats',
    232: 'Many early beats',
    221: 'Uneven rhythm',
    103: 'Normal',
  };
let model,
  now = null,
  chosen = 0;
function shape(g, kind, x, y, r) {
  g.beginPath();
  if (kind === 0) g.arc(x, y, r * 0.6, 0, 7);
  else if (kind === 1) {
    g.moveTo(x, y - r);
    g.lineTo(x + r, y + r * 0.8);
    g.lineTo(x - r, y + r * 0.8);
  } else g.rect(x - r * 0.85, y - r * 0.85, r * 1.7, r * 1.7);
  g.closePath();
  g.fill();
}
/** Real ECG paper: a small square is 0.04 seconds and 0.1 millivolts, a large one is five of each. */
function draw() {
  if (!now) return;
  const c = $('strip'),
    W = Math.max(900, $('paper').clientWidth),
    dpr = Math.min(2, devicePixelRatio),
    per = W / 10,
    mm = per / 25,
    rows = Math.ceil(now.x.length / 3600),
    parts = Array.from({ length: rows }, (_, r) => {
      const p = now.x.subarray(r * 3600, (r + 1) * 3600);
      return { p, mid: Float64Array.from(p).sort()[p.length >> 1] };
    }),
    up = Math.min(5, Math.max(1.2, ...parts.map(({ p, mid }) => p.reduce((a, v) => Math.max(a, v - mid), 0)))),
    down = Math.min(5, Math.max(0.6, ...parts.map(({ p, mid }) => p.reduce((a, v) => Math.max(a, mid - v), 0)))),
    H = mm * Math.ceil(up * 10 + down * 10 + 7);
  c.width = W * dpr;
  c.height = H * rows * dpr;
  c.style.height = H * rows + 'px';
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  g.fillStyle = '#f4fcf7';
  g.fillRect(0, 0, W, H * rows);
  g.lineWidth = 1;
  for (const [every, col] of [
    [1, '#d3ecdf'],
    [5, '#a3d4ba'],
  ]) {
    g.strokeStyle = col;
    g.beginPath();
    for (let x = 0; x <= W; x += mm * every) {
      g.moveTo(x, 0);
      g.lineTo(x, H * rows);
    }
    for (let y = 0; y <= H * rows; y += mm * every) {
      g.moveTo(0, y);
      g.lineTo(W, y);
    }
    g.stroke();
  }
  for (let r = 0; r < rows; r++) {
    const { p: part, mid } = parts[r],
      Y = (v) => H * r + mm * (5 + up * 10) - Math.max(-down, Math.min(up, v - mid)) * mm * 10;
    g.strokeStyle = '#10382d';
    g.lineWidth = 1.7;
    g.lineJoin = 'round';
    g.beginPath();
    part.forEach((v, i) => g[i ? 'lineTo' : 'moveTo']((i / 360) * per, Y(v)));
    g.stroke();
    g.fillStyle = '#10382d';
    g.font = '14px "Segoe UI", Arial';
    g.fillText(`${r * 10} s`, 6, H * r + H - 8);
  }
  now.beats.forEach((b, i) => {
    const r = Math.floor(b.at / 3600),
      x = ((b.at % 3600) / 360) * per,
      y = H * r + mm * 2.2;
    b.px = x;
    b.py = H * r;
    if (i === chosen) {
      g.fillStyle = '#ffd95a80';
      g.fillRect(x - per * 0.28, H * r, per * 0.6, H);
    }
    g.fillStyle = COLOR[b.kind];
    shape(g, b.kind, x, y, 7);
  });
  now.H = H;
}
function pick(i) {
  chosen = i;
  const b = now.beats[i];
  if (!b) {
    $('beat').replaceChildren();
    return;
  }
  $('beat').replaceChildren(
    el('h3', `Beat ${i + 1}, at ${(b.at / 360).toFixed(1)} seconds`),
    ...b.scores.map((s, k) => {
      const f = el('b'),
        r = el('div', el('span', NAME[k].split(',')[0]), el('i', f), el('span', Math.round(s * 100) + '%'));
      f.style.width = s * 100 + '%';
      r.className = 'row';
      return r;
    }),
    el(
      'p',
      b.truth === undefined
        ? 'Press any beat, or use the left and right arrow keys.'
        : `The doctors marked this beat ${SHORT[b.truth] ?? 'as something else'}.`,
    ),
  );
  draw();
}
function show(x, truth) {
  const beats = read(model, x);
  if (truth)
    for (const b of beats) {
      const k = truth.peaks.findIndex((p) => Math.abs(p - b.at) <= 54);
      if (k >= 0) b.truth = truth.labels[k];
    }
  now = { x, beats };
  const odd = [1, 2].map((k) => beats.filter((b) => b.kind === k).length),
    span = beats.length > 1 ? (beats.at(-1).at - beats[0].at) / 360 : 0,
    rate = span ? Math.round(((beats.length - 1) / span) * 60) : 0;
  $('verdict').textContent = !beats.length
    ? 'No heartbeats found'
    : odd[0] + odd[1]
      ? `${odd[0] + odd[1]} of ${beats.length} beats look unusual`
      : `All ${beats.length} beats look normal`;
  const known = beats.filter((b) => b.truth >= 0),
    wrong = known.filter((b) => b.truth !== b.kind).length;
  $('truth').textContent = beats.length
    ? `About ${rate} beats a minute. ${odd[0]} early, ${odd[1]} ventricular. ${truth ? (wrong ? `Compared with the doctors' marks, ${wrong} of ${known.length} are wrong.` : `This matches all ${known.length} of the doctors' marks.`) : 'This is not a diagnosis.'}`
    : 'Check that the file holds a heart recording in millivolts.';
  pick(
    Math.max(
      0,
      beats.findIndex((b) => b.kind),
    ),
  );
}
$('strip').onclick = (e) => {
  if (!now) return;
  const r = $('strip').getBoundingClientRect(),
    x = e.clientX - r.left,
    row = Math.floor((e.clientY - r.top) / now.H);
  let best = -1,
    d = 60;
  now.beats.forEach((b, i) => {
    if (Math.round(b.py / now.H) === row && Math.abs(b.px - x) < d) {
      d = Math.abs(b.px - x);
      best = i;
    }
  });
  if (best >= 0) pick(best);
};
addEventListener('keydown', (e) => {
  if (!now || e.target.tagName === 'INPUT') return;
  const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (s && now.beats[chosen + s]) {
    e.preventDefault();
    pick(chosen + s);
  }
});
let wait;
addEventListener('resize', () => {
  clearTimeout(wait);
  wait = setTimeout(draw, 80);
});
const press = (b) => {
  for (const x of $('pick').children) x.setAttribute('aria-pressed', x === b);
};
$('file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f || !model) return;
  try {
    const rate = +$('rate').value;
    if (!(rate >= 100 && rate <= 2000)) throw new Error('Values per second must be between 100 and 2000.');
    const v = parse(await f.text()),
      x = resample(v, rate).subarray(0, 21600);
    press(null);
    show(x);
    $('msg').textContent = v.length / rate > 60 ? 'Showing the first minute.' : '';
    scrollTo({ top: 0 });
  } catch (x) {
    $('msg').textContent = x.message;
  }
};
NAME.forEach((n, k) => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 16 16');
  s.innerHTML = [`<circle cx="8" cy="8" r="5"/>`, `<path d="M8 1l7 13H1z"/>`, `<path d="M2 2h12v12H2z"/>`][k];
  s.style.fill = COLOR[k];
  $('key').append(el('li', s, n));
});
/** Beats of one kind in all test recordings, whether the page located them or not. */
const total = (t, k) =>
  Object.values(t.patients).reduce((sum, p) => sum + p.confusion[k].reduce((a, v) => a + v, 0) + p.missed[k], 0);
try {
  model = await Model.load('model/');
  const { samples, browser: t } = model.info;
  for (const s of samples) {
    const b = el('button', NOTE[s.record]);
    b.onclick = async () => {
      try {
        const r = await fetch(`samples/${s.record}.bin`);
        if (!r.ok) throw 0;
        const x = Float64Array.from(new Int16Array(await r.arrayBuffer()), (v) => v / 1000);
        press(b);
        $('msg').textContent = '';
        show(x, s);
      } catch {
        $('verdict').textContent = 'That recording could not be loaded';
      }
    };
    $('pick').append(b);
  }
  $('pick').children[1].click();
  $('results').textContent =
    `Tested on ${t.beats.toLocaleString('en')} beats in 21 recordings that were not used in training. It located ${pct(t.beats_found)} of the beats. How well it sorts them depends a lot on the kind:`;
  $('table').replaceChildren(
    ...NAME.map((n, k) =>
      el(
        'tr',
        el('td', n),
        el('td', total(t, k).toLocaleString('en')),
        el('td', pct(t.found[k])),
        el('td', pct(t.right_when_marked[k])),
      ),
    ),
  );
  $('change').textContent =
    `Compared with the first version, this one finds more ventricular beats (${pct(t.found[2])}, up from ${pct(t.previous.found[2])}) and more early beats (${pct(t.found[1])}, up from ${pct(t.previous.found[1])}). The price is more false alarms: only ${pct(t.right_when_marked[1])} of its early marks are right, down from ${pct(t.previous.right_when_marked[1])}. Most early beats in the test come from one person, so that row could look very different with other people.`;
} catch (e) {
  $('verdict').textContent = 'The model could not be loaded';
  $('truth').textContent = 'Reload the page. If you opened the file directly, start a local web server first.';
  console.error(e);
}
