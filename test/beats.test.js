// Beat finding and timing on made-up recordings, where the right answer is known.
// Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Model, findBeats, prepare, read, resample } from '../src/ecg.js';
const file = (p) => fs.readFileSync(new URL('../' + p, import.meta.url)),
  raw = file('model/weights.bin'),
  model = new Model(
    JSON.parse(file('model/model.json')),
    new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)),
  );
/** A flat line with one pointed wave at each position. rate is the number of values a second. */
function waves(length, at, height = 1, rate = 360) {
  const x = new Float64Array(length),
    w = Math.round((8 * rate) / 360);
  for (const a of at)
    for (let i = -w; i <= w; i++) if (x[a + i] !== undefined) x[a + i] += height * (1 - Math.abs(i) / w);
  return x;
}
const every = (gap, first, end) => Array.from({ length: Math.ceil((end - first) / gap) }, (_, i) => first + i * gap);
test('a steady rhythm is found beat by beat, at 60, 120 and 200 beats a minute', () => {
  for (const gap of [360, 180, 108]) {
    const at = every(gap, 200, 10800),
      found = findBeats(waves(10800, at));
    assert.equal(found.length, at.length, `gap ${gap}`);
    found.forEach((p, i) => assert.ok(Math.abs(p - at[i]) <= 2, `gap ${gap}, beat ${i} at ${p}`));
  }
});
test('beats are found when they are small, point downwards or ride on a drifting line', () => {
  const at = every(300, 150, 10800),
    drift = waves(10800, at).map((v, i) => v + 5 + 2 * Math.sin(i / 700));
  for (const [name, x] of [
    ['small', waves(10800, at, 0.1)],
    ['downwards', waves(10800, at, -1)],
    ['drifting', drift],
  ]) {
    const found = findBeats(x);
    assert.equal(found.length, at.length, name);
    found.forEach((p, i) => assert.ok(Math.abs(p - at[i]) <= 2, `${name}, beat ${i} at ${p}`));
  }
});
test('a recording too short to hold a beat gives no beats and no error', () => {
  for (const length of [0, 1, 2, 7, 100]) {
    assert.deepEqual(findBeats(new Float64Array(length).fill(0.3)), [], `${length} values`);
    assert.deepEqual(read(model, new Float64Array(length)), [], `${length} values`);
  }
});
test('beat marks at the first and last values of a recording are still scored', () => {
  const beats = read(model, waves(3600, [0, 1800, 3599]), [0, 1800, 3599]);
  assert.deepEqual(
    beats.map((b) => b.at),
    [0, 1800, 3599],
  );
  for (const b of beats) {
    assert.ok(Math.abs(b.scores.reduce((sum, v) => sum + v, 0) - 1) < 1e-9);
    assert.equal(b.kind, b.scores.indexOf(Math.max(...b.scores)));
  }
});
test('resampling keeps a straight line straight and the recording as long in seconds', () => {
  assert.deepEqual([...resample([0, 2, 4, 6], 180)], [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...resample([0, 1, 2, 3, 4, 5, 6], 720)], [0, 2, 4, 6]);
  assert.equal(resample(new Float64Array(2500), 250).length, 3599);
  assert.equal(resample(new Float64Array(5000), 500).length, 3600);
  const same = [1, 2, 3];
  assert.deepEqual([...resample(same, 360)], same);
  assert.deepEqual([...resample([3], 250)], [3]);
  assert.equal(resample([], 250).length, 0);
});
test('beats keep their time in seconds when a recording comes at 250 or 500 values a second', () => {
  for (const rate of [250, 500]) {
    const at = every(rate, rate / 2, 10 * rate), // one beat a second, from half a second in
      found = findBeats(resample(waves(10 * rate, at, 1, rate), rate));
    assert.equal(found.length, 10, `${rate} a second`);
    found.forEach((p, i) =>
      assert.ok(Math.abs(p / 360 - (i + 0.5)) < 0.01, `${rate} a second, beat ${i} at ${p / 360} s`),
    );
  }
});
test('a steady rhythm gives timing numbers of zero, with the gap counted in seconds', () => {
  for (const [gap, seconds] of [
    [360, 1],
    [180, 0.5],
    [720, 2],
  ]) {
    const at = every(gap, 200, 20 * gap),
      numbers = prepare(waves(20 * gap, at), at).map((b) => b.timing);
    assert.equal(numbers.length, at.length);
    for (const t of [numbers[0], numbers[7], numbers.at(-1)]) assert.equal(t.length, 7);
    // The first beat has no gap before it, so its gap in seconds is left at the neutral value.
    assert.deepEqual(numbers[0], [0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(numbers[7], [0, 0, 0, 0, seconds - 1, 0, 0], `gap ${gap}`);
  }
});
test('an early beat shows in its own timing numbers and in those of the next beat', () => {
  const at = every(360, 200, 7200);
  at[8] -= 108; // 0.3 seconds early
  const numbers = prepare(waves(7200, at), at).map((b) => b.timing),
    close = (got, want) => want.forEach((v, i) => assert.ok(Math.abs(got[i] - v) < 1e-9, `${got} is not ${want}`));
  close(numbers[8], [-0.3, 0.3, 0.7 / 1.3 - 1, -0.3, -0.3, 0, 0]);
  close(numbers[9], [0.3, 0, 0.3, 0.3, 0.3, -0.3, 0]);
  close(numbers[10], [0, 0, 0, 0, 0, 0.3, 0]);
});
test('timing numbers never leave the range from -1 to 2', () => {
  const at = [...every(360, 200, 3600), 9000, 9002, ...every(360, 9400, 12000)], // a long pause, then two marks together
    numbers = prepare(waves(12000, at), at).flatMap((b) => b.timing);
  assert.ok(numbers.every((v) => v >= -1 && v <= 2));
  // The pause of 15 seconds is cut off at 2. The two marks together almost reach -1.
  assert.equal(Math.max(...numbers), 2);
  assert.ok(Math.min(...numbers) < -0.99);
});
test('the first curve holds the beat at point 50, and the second curve shows only what differs from its neighbours', () => {
  const at = every(360, 200, 7200),
    x = waves(7200, at);
  for (let i = -8; i <= 8; i++) x[at[10] + i] *= 2; // one beat twice as high
  const curves = prepare(x, at).map((b) => b.shape),
    top = (curve) => curve.indexOf(Math.max(...curve)),
    height = (curve) => Math.max(...curve) - Math.min(...curve);
  for (const k of [3, 10]) {
    assert.equal(curves[k].length, 256);
    assert.equal(top(curves[k].subarray(0, 128)), 50);
  }
  // Curves are divided by the usual beat height of the recording, so an ordinary beat is 1 high.
  assert.ok(Math.abs(height(curves[3].subarray(0, 128)) - 1) < 0.01);
  assert.ok(Math.abs(height(curves[10].subarray(0, 128)) - 2) < 0.02);
  assert.ok(height(curves[3].subarray(128)) < 0.1);
  assert.ok(height(curves[10].subarray(128)) > 0.9);
  assert.equal(top(curves[10].subarray(128)), 50);
});
