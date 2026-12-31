// Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../src/ecg.js';
const lines = (count, line) => Array.from({ length: count }, (_, i) => line(i));
test('the last number on each line is the voltage, whatever separates the numbers', () => {
  for (const [name, between] of [
    ['comma', ','],
    ['semicolon', ';'],
    ['tab', '\t'],
    ['spaces', '   '],
    ['comma and space', ', '],
  ]) {
    const values = parse(lines(250, (i) => `${i}${between}7${between}${i / 100}`).join('\n'));
    assert.equal(values.length, 250, name);
    assert.deepEqual([values[0], values[1], values[249]], [0, 0.01, 2.49], name);
  }
});
test('headings, empty lines and Windows line ends are left out without losing a value', () => {
  const text = ['time (s),lead II (mV)', '', ...lines(300, (i) => `${i / 360},${-i}`), '', 'end of recording', ''].join(
      '\r\n',
    ),
    values = parse(text);
  assert.equal(values.length, 300);
  assert.deepEqual([values[0], values[1], values[299]], [0, -1, -299]);
});
test('negative numbers, numbers with an exponent and a comma at the end of the line are read', () => {
  const values = parse(lines(200, (i) => (i % 2 ? '-1.5e-1,' : '2.5E-1')).join('\n'));
  assert.deepEqual(values.slice(0, 4), [0.25, -0.15, 0.25, -0.15]);
});
test('a file needs at least 200 values, and one with fewer is explained', () => {
  assert.equal(parse(lines(200, (i) => `${i}`).join('\n')).length, 200);
  for (const text of [
    '',
    'hello\nworld',
    lines(199, (i) => `${i}`).join('\n'),
    lines(300, (i) => `${i} mV`).join('\n'),
  ])
    assert.throws(() => parse(text), /one voltage per line/);
});
