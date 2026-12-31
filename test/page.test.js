// Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const text = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('the page has every element that the script looks up by name', () => {
  const page = text('index.html'),
    asked = [...new Set([...text('src/main.js').matchAll(/\$\('([^']+)'\)/g)].map((m) => m[1]))];
  assert.ok(asked.length > 10);
  for (const id of asked) assert.equal(page.split(`id="${id}"`).length, 2, `id "${id}" should be in index.html once`);
});
test('every example recording has its name on the page and its file in samples', () => {
  const { samples } = JSON.parse(text('model/model.json')),
    names = text('src/main.js').match(/NOTE = \{([^}]+)\}/)[1];
  assert.equal(samples.length, 5);
  for (const { record, peaks, labels, expected } of samples) {
    assert.match(names, new RegExp(`\\b${record}: '`), `record ${record} has no name`);
    assert.equal(fs.statSync(new URL(`../samples/${record}.bin`, import.meta.url)).size, 2 * 30 * 360);
    assert.ok(peaks.length === labels.length && peaks.length === expected.length, `record ${record}`);
  }
});
