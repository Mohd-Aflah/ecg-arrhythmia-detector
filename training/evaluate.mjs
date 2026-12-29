// Scores the whole browser pipeline, beat finding included, on the 21 test recordings. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
// node training/evaluate.mjs path/to/mitdb [train]   ("train" checks beat finding on the training patients instead)
import fs from 'node:fs';
import { Model, findBeats, read } from '../src/ecg.js';
const dir = process.argv[2],
  root = new URL('../model/', import.meta.url),
  info = JSON.parse(fs.readFileSync(new URL('model.json', root))),
  raw = fs.readFileSync(new URL('weights.bin', root)),
  model = process.argv[3]
    ? null
    : new Model(info, new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)));
const CODE = { 1: 0, 2: 0, 3: 0, 34: 0, 11: 0, 4: 1, 7: 1, 8: 1, 9: 1, 5: 2, 6: 2, 10: 2, 12: -1, 13: -1, 38: -1 };
export function load(rec) {
  const h = fs
      .readFileSync(`${dir}/${rec}.hea`, 'utf8')
      .split('\n')
      .slice(1, 3)
      .map((l) => l.trim().split(/\s+/)),
    k = h.findIndex((l) => l.at(-1) === 'MLII'),
    b = fs.readFileSync(`${dir}/${rec}.dat`),
    n = Math.floor(b.length / 3),
    x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let v = k ? b[3 * i + 2] | ((b[3 * i + 1] >> 4) << 8) : b[3 * i] | ((b[3 * i + 1] & 15) << 8);
    if (v > 2047) v -= 4096;
    x[i] = (v - +h[k][4]) / parseFloat(h[k][2]);
  }
  const a = fs.readFileSync(`${dir}/${rec}.atr`),
    beats = [];
  let t = 0;
  for (let i = 0; i + 1 < a.length;) {
    const w = a.readUInt16LE(i),
      c = w >> 10,
      s = w & 1023;
    i += 2;
    if (!w) break;
    if (c === 59) {
      t += (a.readUInt16LE(i) * 65536 + a.readUInt16LE(i + 2)) | 0;
      i += 4;
    } else if (c === 63) i += s + (s % 2);
    else if (c < 50) {
      t += s;
      if (c in CODE) beats.push([t, CODE[c]]);
    }
  }
  return { x, beats };
}
let real = 0,
  hit = 0,
  extra = 0;
const m = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ],
  missed = [0, 0, 0];
for (const rec of process.argv[3] ? info.patients.train : info.patients.test) {
  const { x, beats } = load(rec),
    found = model ? read(model, x) : findBeats(x).map((at) => ({ at }));
  let i = 0,
    ok = 0;
  for (const [t, y] of beats) {
    while (i < found.length && found[i].at < t - 54) {
      i++;
      extra++;
    }
    if (i < found.length && found[i].at <= t + 54) {
      ok++;
      if (model && y >= 0) m[y][found[i].kind]++;
      i++;
    } else if (y >= 0) missed[y]++;
  }
  extra += found.length - i;
  real += beats.length;
  hit += ok;
  if (process.argv[3]) console.log(rec, beats.length, 'missed', beats.length - ok);
}
const out = {
  beats: real,
  beats_found: hit / real,
  false_beats: extra / (hit + extra),
  confusion: m,
  missed,
  found: m.map((r, i) => r[i] / (r.reduce((a, v) => a + v, 0) + missed[i])),
  right_when_flagged: [0, 1, 2].map((j) => m[j][j] / m.reduce((a, r) => a + r[j], 0)),
};
console.log(JSON.stringify(out));
if (model) {
  info.browser = out;
  fs.writeFileSync(new URL('model.json', root), JSON.stringify(info));
}
