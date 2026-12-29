// Finds heartbeats in a recording and sorts them into three groups. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
const median = (a) => {
  const s = Float64Array.from(a).sort(),
    n = s.length;
  return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0;
};
/** Any sampling rate to 360 a second, by straight lines between points. */
export function resample(x, rate) {
  if (rate === 360) return Float64Array.from(x);
  const n = Math.floor(((x.length - 1) * 360) / rate) + 1;
  return Float64Array.from({ length: n }, (_, i) => {
    const p = (i * rate) / 360,
      k = Math.floor(p);
    return x[k] + ((x[k + 1] ?? x[k]) - x[k]) * (p - k);
  });
}
/** Beat positions, from how fast the line moves. x: signal at 360 a second. */
export function findBeats(x) {
  const n = x.length,
    half = Math.floor(n / 2),
    y = new Float64Array(half);
  for (let i = 0; i < half; i++) y[i] = (x[2 * i] + x[2 * i + 1]) / 2;
  const e = new Float64Array(half),
    W = 18;
  let s = 0;
  for (let i = 3; i < half - 3; i++) {
    const d = y[i + 2] + y[i + 1] - y[i - 1] - y[i - 2];
    e[i] = d * d;
  }
  const m = new Float64Array(half);
  for (let i = 0; i < half; i++) {
    s += e[i] - (i >= W ? e[i - W] : 0);
    m[Math.max(0, i - W / 2)] = Math.sqrt(Math.max(0, s) / W);
  }
  const peaks = [];
  for (let i = 1; i < half - 1; i++)
    if (m[i] > m[i - 1] && m[i] >= m[i + 1]) {
      const l = peaks.at(-1);
      if (l !== undefined && i - l < 45) {
        if (m[i] > m[l]) peaks[peaks.length - 1] = i;
      } else peaks.push(i);
    }
  const block = 180,
    tops = [];
  for (let i = 0; i < half; i += block) {
    let t = 0;
    for (let j = i; j < Math.min(half, i + block); j++) t = Math.max(t, m[j]);
    tops.push(t);
  }
  const level = (i) => {
    const b = Math.floor(i / block);
    return median(tops.slice(Math.max(0, b - 4), b + 5));
  };
  const w = 54,
    c = new Float64Array(half + 1);
  for (let i = 0; i < half; i++) c[i + 1] = c[i] + y[i];
  const base = (i) => {
    const lo = Math.max(0, i - w),
      hi = Math.min(half, i + w + 1);
    return (c[hi] - c[lo]) / (hi - lo);
  };
  const out = [];
  for (const p of peaks) {
    if (m[p] < 0.38 * level(p) || m[p] < 0.012) continue;
    let best = p,
      v = -1;
    for (let i = Math.max(0, p - 14); i <= Math.min(half - 1, p + 14); i++) {
      const a = Math.abs(y[i] - base(i));
      if (a > v) {
        v = a;
        best = i;
      }
    }
    const at = best * 2,
      l = out.at(-1);
    if (l === undefined || at - l > 72) out.push(at);
  }
  return out;
}
const NEAR = 10;
const WIDE = 32;
const POINTS = 128;

/** The line at 180 values a second, with slow drift taken out. */
function levelled(x) {
  const y = Float64Array.from({ length: Math.floor(x.length / 2) }, (_, i) => (x[2 * i] + x[2 * i + 1]) / 2);
  const total = new Float64Array(y.length + 1);
  y.forEach((v, i) => (total[i + 1] = total[i] + v));
  return y.map((v, i) => {
    const low = Math.max(0, i - 54);
    const high = Math.min(y.length, i + 55);
    return v - (total[high] - total[low]) / (high - low);
  });
}

/** Two curves of 128 points for each beat: the beat, and how it differs from the average of its neighbours. */
function curves(line, where) {
  const shapes = where.map((at) => Float64Array.from({ length: POINTS }, (_, i) => line[at - 50 + i] ?? 0));
  const size = Math.max(median(shapes.map((shape) => Math.max(...shape) - Math.min(...shape))), 0.05);
  for (const shape of shapes) shape.forEach((v, i) => (shape[i] = v / size));
  return shapes.map((shape, k) => {
    const near = shapes.slice(Math.max(0, k - WIDE), k + WIDE + 1);
    const both = new Float64Array(2 * POINTS);
    both.set(shape);
    shape.forEach((v, i) => (both[POINTS + i] = v - near.reduce((sum, other) => sum + other[i], 0) / near.length));
    return both;
  });
}

/** Gaps between beats: against the usual gap nearby and further away, in seconds, and how steady they are. */
function timings(where) {
  const gap = where.slice(1).map((at, i) => Math.max(1, at - where[i]));
  return where.map((_, k) => {
    const near = gap.slice(Math.max(0, k - NEAR), k + NEAR);
    const usual = near.length ? median(near) : 1;
    const last = gap[k - 1] ?? usual;
    const following = gap[k] ?? usual;
    return [
      last / usual,
      following / usual,
      k > 0 && k < gap.length ? last / following : 1,
      last / (gap.length ? median(gap.slice(Math.max(0, k - WIDE), k + WIDE)) : 1),
      k > 0 ? last / 180 : 1,
      (gap[k - 2] ?? usual) / usual,
      1 + median(near.map((v) => Math.abs(v - usual))) / usual,
    ].map((v) => Math.min(3, Math.max(0, v)) - 1);
  });
}

/** What the network reads for each beat. The same sums as beats() in training/recordings.py. */
export function prepare(x, pos) {
  const where = pos.map((at) => Math.floor(at / 2));
  const timing = timings(where);
  return curves(levelled(x), where).map((shape, k) => ({ shape, timing: timing[k] }));
}

export class Model {
  constructor(info, w) {
    let o = 0;
    const take = (n) => w.subarray(o, (o += n));
    this.info = info;
    const { curves, times, width } = info;
    this.convs = [
      [curves, 12 * width, 7],
      [12 * width, 16 * width, 5],
      [16 * width, 16 * width, 5],
      [16 * width, 16 * width, 5],
    ].map(([m, n, k]) => ({ m, n, k, w: take(m * n * k), b: take(n) }));
    this.dense = [
      [POINTS * width, 12 * width],
      [12 * width + times, 24 * width],
      [24 * width, 3],
    ].map(([m, n]) => ({ m, n, w: take(m * n), b: take(n) }));
    if (o !== w.length) throw new Error('The model files do not fit together');
  }
  static async load(base) {
    const get = async (f) => {
        const r = await fetch(base + f);
        if (!r.ok) throw new Error('Could not load ' + f);
        return r;
      },
      [i, w] = await Promise.all([
        get('model.json').then((r) => r.json()),
        get('weights.bin').then((r) => r.arrayBuffer()),
      ]);
    return new Model(i, new Float32Array(w));
  }
  /** Scores for one prepared beat, adding up to 1. */
  score({ shape, timing }) {
    let x = shape,
      len = POINTS;
    for (const c of this.convs) {
      const h = c.k >> 1,
        y = new Float64Array(c.n * (len >> 1));
      for (let n = 0; n < c.n; n++) {
        let was = 0;
        for (let i = 0; i < len; i++) {
          let s = c.b[n];
          for (let m = 0; m < c.m; m++)
            for (let k = Math.max(0, h - i); k < Math.min(c.k, len + h - i); k++)
              s += c.w[(n * c.m + m) * c.k + k] * x[m * len + i + k - h];
          s = Math.max(0, s);
          if (i % 2) y[n * (len >> 1) + (i >> 1)] = Math.max(was, s);
          else was = s;
        }
      }
      x = y;
      len >>= 1;
    }
    const run = (d, v) =>
        Float64Array.from({ length: d.n }, (_, i) => {
          let s = d.b[i];
          for (let j = 0; j < d.m; j++) s += d.w[i * d.m + j] * v[j];
          return s;
        }),
      relu = (v) => v.map((a) => Math.max(0, a)),
      a = relu(run(this.dense[0], x)),
      z = run(this.dense[2], relu(run(this.dense[1], [...a, ...timing.slice(0, this.info.times).map((t) => t * 4)]))),
      top = Math.max(...z),
      e = [...z].map((v) => Math.exp(v - top)),
      sum = e.reduce((p, q) => p + q, 0);
    return e.map((v) => v / sum);
  }
}
/** Whole recording in, beats out. */
export function read(model, x, pos = findBeats(x)) {
  return prepare(x, pos).map((b, i) => {
    const scores = model.score(b),
      kind = scores.indexOf(Math.max(...scores));
    return { at: pos[i], kind, scores };
  });
}
/** Reads numbers from a text file: one value per line, or the last number on each line. */
export function parse(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const n = line
      .split(/[,;\t ]+/)
      .filter(Boolean)
      .map(Number);
    if (n.length && n.every(Number.isFinite)) out.push(n.at(-1));
  }
  if (out.length < 200)
    throw new Error('That file needs one voltage per line, with at least a few seconds of recording.');
  return out;
}
