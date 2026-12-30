// ECG Arrhythmia Detector. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import { Model, read, resample, parse } from './ecg.js';
const $ = (id) => document.getElementById(id),
  el = (t, ...k) => {
    const e = document.createElement(t);
    e.append(...k);
    return e;
  },
  pct = (v) => (v * 100).toFixed(v > 0.995 || v < 0.1 ? 1 : 0) + '%',
  /** The colours of the current theme. */
  css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim(),
  COLOR = ['--ink', '--warn', '--bad'],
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
  g.fillStyle = css('--paper');
  g.fillRect(0, 0, W, H * rows);
  g.lineWidth = 1;
  for (const [every, col] of [
    [1, css('--fine')],
    [5, css('--large')],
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
    g.strokeStyle = css('--ink');
    g.lineWidth = 1.7;
    g.lineJoin = 'round';
    g.beginPath();
    part.forEach((v, i) => g[i ? 'lineTo' : 'moveTo']((i / 360) * per, Y(v)));
    g.stroke();
    g.fillStyle = css('--ink');
    g.font = '14px "Public Sans", Arial';
    g.fillText(`${r * 10} s`, 6, H * r + H - 8);
  }
  const colors = COLOR.map(css);
  now.beats.forEach((b, i) => {
    const r = Math.floor(b.at / 3600),
      x = ((b.at % 3600) / 360) * per,
      y = H * r + mm * 2.2;
    b.px = x;
    b.py = H * r;
    if (i === chosen) {
      g.fillStyle = css('--chosen');
      g.fillRect(x - per * 0.28, H * r, per * 0.6, H);
    }
    g.fillStyle = colors[b.kind];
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
      r.className = 'bar';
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
  if (!now || e.target.tagName === 'INPUT' || document.documentElement.dataset.view !== 'recording') return;
  const s = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (s && now.beats[chosen + s]) {
    e.preventDefault();
    pick(chosen + s);
  }
});
let wait;
for (const event of ['resize', 'themechange'])
  addEventListener(event, () => {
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
  s.style.fill = `var(${COLOR[k]})`;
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
  $('summary').textContent =
    `Tested on ${t.beats.toLocaleString('en')} beats in 21 recordings that were not used in training. It located ${pct(t.beats_found)} of the beats. How well it sorts them depends a lot on the kind.`;
  /** A share, its likely range, and the first version of the model on the same scale from 0 to 100%. */
  const measured = (share, [low, high], before) => {
    const line = el('i'),
      dot = el('b'),
      ring = el('u'),
      span = el('span', line, ring, dot);
    span.className = 'span';
    line.style.left = low * 100 + '%';
    line.style.width = (high - low) * 100 + '%';
    dot.style.left = share * 100 + '%';
    ring.style.left = before * 100 + '%';
    return el('td', el('strong', pct(share)), ` (${pct(low)} to ${pct(high)}), first version ${pct(before)}`, span);
  };
  const head = (text) => Object.assign(el('th', text), { scope: 'row' });
  $('table').replaceChildren(
    ...NAME.map((n, k) =>
      el(
        'tr',
        head(n),
        el('td', total(t, k).toLocaleString('en')),
        measured(t.found[k], t.found_range[k], t.previous.found[k]),
        measured(t.right_when_marked[k], t.right_when_marked_range[k], t.previous.right_when_marked[k]),
      ),
    ),
  );
  $('persons').replaceChildren(
    ...Object.entries(t.patients).map(([record, p]) =>
      el(
        'tr',
        head(record),
        ...NAME.map((_, k) => {
          const all = p.confusion[k].reduce((a, v) => a + v, 0) + p.missed[k];
          if (!all) return el('td', Object.assign(el('span', 'None'), { className: 'quiet' }));
          const fill = el('b');
          fill.style.width = (p.confusion[k][k] / all) * 100 + '%';
          return el('td', el('i', fill), `${p.confusion[k][k].toLocaleString('en')} of ${all.toLocaleString('en')}`);
        }),
      ),
    ),
  );
  /** F1 joins both shares of a kind of beat. The second number is the share of all beats that got the right name. */
  const f1 = (v, k) => ((2 * v.found[k] * v.right_when_marked[k]) / (v.found[k] + v.right_when_marked[k])).toFixed(3);
  const sorted = (v) => pct(NAME.reduce((a, _, k) => a + v.found[k] * total(t, k), 0) / NAME.reduce((a, _, k) => a + total(t, k), 0));
  $('change').textContent =
    `Compared with the first version, this one finds more ventricular beats (${pct(t.found[2])}, up from ${pct(t.previous.found[2])}) and more early beats (${pct(t.found[1])}, up from ${pct(t.previous.found[1])}). The price is more false alarms: only ${pct(t.right_when_marked[1])} of its early marks are right, down from ${pct(t.previous.right_when_marked[1])}. Both together (F1), early beats became slightly worse, from ${f1(t.previous, 1)} to ${f1(t, 1)}, and the share of all beats sorted rightly fell from ${sorted(t.previous)} to ${sorted(t)}. Most early beats in the test come from one person, so that row could look very different with other people.`;
  const DESIGN = {
    old_inputs: 'First version: one curve, three timing numbers',
    new_inputs: 'Two curves, seven timing numbers',
    old_inputs_more_patients: 'First version, 62 more people',
    new_inputs_more_patients: 'New inputs, 62 more people',
    wider_new_inputs_more_patients: 'New inputs, 62 more people, larger network (chosen)',
  };
  const { runs, average_f1 } = await (await fetch('training/comparison.json')).json();
  // The scale runs from 0.5 to 0.85, because every run lies there. The last part of the line holds the number.
  const along = (f1) => ((f1 - 0.5) / 0.35) * 85 + '%';
  $('compared').replaceChildren(
    ...Object.entries(DESIGN).map(([key, name]) => {
      const span = el('span', el('i'), ...runs[key].map((run) => Object.assign(el('b'), { title: run.f1.toFixed(3) })), el('u'));
      span.className = 'span';
      span.querySelectorAll('b').forEach((dot, i) => (dot.style.left = along(runs[key][i].f1)));
      span.querySelector('u').style.left = along(average_f1[key]);
      span.append(el('em', average_f1[key].toFixed(3)));
      return el('tr', head(name), el('td', span));
    }),
  );
} catch (e) {
  $('verdict').textContent = 'The model could not be loaded';
  $('truth').textContent = 'Reload the page. If you opened the file directly, start a local web server first.';
  console.error(e);
}
