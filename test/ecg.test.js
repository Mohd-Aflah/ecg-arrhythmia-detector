import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Model, findBeats, parse, prepare, read, resample } from '../src/ecg.js';
const file = (p) => fs.readFileSync(new URL('../' + p, import.meta.url)),
  info = JSON.parse(file('model/model.json')),
  raw = file('model/weights.bin'),
  weights = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)),
  model = new Model(info, weights);
const strip = (r) => {
  const b = file(`samples/${r}.bin`);
  return Float64Array.from({ length: b.length / 2 }, (_, i) => b.readInt16LE(i * 2) / 1000);
};
test('browser model gives the same scores as PyTorch', () => {
  let n = 0;
  for (const s of info.samples)
    prepare(strip(s.record), s.peaks).forEach((b, i) => {
      const got = model.score(b);
      s.expected[i].forEach((v, k) =>
        assert.ok(Math.abs(v - got[k]) < 2e-3, `${s.record} beat ${i}: ${got} is not ${s.expected[i]}`),
      );
      n++;
    });
  assert.ok(n > 150);
});
test('finds the beats the doctors marked', () => {
  let hit = 0,
    all = 0,
    extra = 0;
  for (const s of info.samples) {
    const f = findBeats(strip(s.record));
    const ok = s.peaks.filter((p) => f.some((q) => Math.abs(p - q) <= 54)).length;
    hit += ok;
    all += s.peaks.length;
    extra += f.length - ok;
  }
  assert.ok(hit / all > 0.98, `${hit} of ${all}`);
  assert.ok(extra <= 5, `${extra} extra`);
});
test('a flat line and noise-free silence have no beats', () => {
  assert.equal(findBeats(new Float64Array(3600)).length, 0);
  assert.deepEqual(read(model, new Float64Array(3600)), []);
});
test('one single beat does not crash', () => {
  const x = new Float64Array(1800);
  for (let i = -8; i <= 8; i++) x[900 + i] = 1 - Math.abs(i) / 8;
  const r = read(model, x);
  assert.equal(r.length, 1);
  assert.ok(r[0].scores.every(Number.isFinite));
});
test('other sampling rates find the same beats', () => {
  const x = strip(103),
    half = x.filter((_, i) => i % 2 === 0),
    a = findBeats(x),
    b = findBeats(resample(half, 180));
  assert.equal(a.length, b.length);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 12));
});
test('files are read, and bad ones explained', () => {
  const t = 'time,mV\n' + Array.from({ length: 300 }, (_, i) => `${i / 360},${i / 100}`).join('\n');
  const v = parse(t);
  assert.equal(v.length, 300);
  assert.equal(v[100], 1);
  assert.throws(() => parse('hello\nworld'), /one voltage per line/);
});
test('wrong weights are rejected, and results add up', () => {
  assert.throws(() => new Model(info, weights.slice(1)));
  const { patients, found, right_when_marked: right } = info.browser;
  const all = Object.values(patients);
  assert.equal(all.length, 21);
  for (let k = 0; k < 3; k++) {
    const sum = (pick) => all.reduce((a, p) => a + pick(p), 0);
    const hits = sum((p) => p.confusion[k][k]);
    const real = sum((p) => p.confusion[k][0] + p.confusion[k][1] + p.confusion[k][2] + p.missed[k]);
    assert.ok(Math.abs(found[k] - hits / real) < 1e-9);
    assert.ok(right[k] <= hits / sum((p) => p.confusion[0][k] + p.confusion[1][k] + p.confusion[2][k]) + 1e-9);
  }
});
