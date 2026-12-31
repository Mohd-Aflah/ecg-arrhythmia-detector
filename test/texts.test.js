// The figures in README.md and docs/PAPER.md, checked against the recorded results.
// Copyright (c) 2026 Mohammed Aflah. MIT Licence.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const text = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'),
  { browser: b } = JSON.parse(text('model/model.json')),
  previous = JSON.parse(text('training/previous.json')),
  comparison = JSON.parse(text('training/comparison.json')),
  readme = text('README.md'),
  paper = text('docs/PAPER.md'),
  sum = (list) => list.reduce((a, v) => a + v, 0),
  percent = (v) => +(v * 100).toFixed(1),
  three = (v) => +v.toFixed(3),
  /** The numbers of the table rows that start with a cell, one list for each row. */
  rows = (from, first) =>
    from
      .split(/\r?\n/)
      .filter((l) => l.startsWith(`| ${first} |`))
      .map((l) =>
        l
          .slice(first.length + 3)
          .match(/[-+]?\d[\d,]*(\.\d+)?/g)
          .map((v) => +v.replaceAll(',', '')),
      ),
  /** The numbers that a sentence holds, found by a pattern with one group for each number. */
  said = (from, pattern) => {
    const found = from.match(pattern);
    assert.ok(found, `not found: ${pattern}`);
    return found.slice(1).map((v) => +v.replaceAll(',', ''));
  },
  /** The share of each kind that was found and the share that was right when marked, as training/evaluate.mjs counts them. */
  rates = (people) => {
    const cell = (row, column) => sum(people.map((p) => p.confusion[row][column])),
      kinds = [0, 1, 2];
    return {
      found: kinds.map((k) => cell(k, k) / (sum(kinds.map((c) => cell(k, c))) + sum(people.map((p) => p.missed[k])))),
      right_when_marked: kinds.map((k) => cell(k, k) / sum(kinds.map((r) => cell(r, k)))),
    };
  },
  records = Object.keys(b.patients),
  pick = (source, list) => list.map((record) => source[record]),
  without232 = records.filter((record) => record !== '232'),
  total = (k) => sum(Object.values(b.patients).map((p) => sum(p.confusion[k]) + p.missed[k])),
  f1 = (v) => v.found.map((found, k) => three((2 * found * v.right_when_marked[k]) / (found + v.right_when_marked[k]))),
  sorted = (v) => percent(sum(v.found.map((found, k) => found * total(k))) / sum([0, 1, 2].map(total))),
  same = (got, want) => {
    assert.equal(got.length, want.length);
    got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-12, `${got} is not ${want}`));
  };
test('the recorded shares follow from the counts of the 21 test people, for both versions', () => {
  const all = Object.values(b.patients),
    beats = sum(all.map((p) => p.beats)),
    seen = beats - sum(all.map((p) => p.unfound)),
    extra = sum(all.map((p) => p.false_beats));
  assert.equal(records.length, 21);
  assert.deepEqual(Object.keys(previous), records);
  assert.equal(b.beats, beats);
  same([b.beats_found, b.false_beats], [seen / beats, extra / (seen + extra)]);
  for (const [stored, people] of [
    [b, all],
    [b.previous, Object.values(previous)],
    [b.without_232, pick(b.patients, without232)],
    [b.previous_without_232, pick(previous, without232)],
  ]) {
    same(stored.found, rates(people).found);
    same(stored.right_when_marked, rates(people).right_when_marked);
  }
});
test('the recorded ranges come from drawing the 21 people again 10,000 times', () => {
  // The same repeatable random source and the same order of draws as training/evaluate.mjs.
  const dice = (seed) => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    ranges = (measure) => {
      const roll = dice(7),
        draws = Array.from({ length: 10_000 }, () => measure(records.map(() => records[Math.floor(roll() * 21)])));
      return [0, 1, 2].map((k) => {
        const values = draws
          .map((draw) => draw[k])
          .filter(Number.isFinite)
          .sort((x, y) => x - y);
        return [0.025, 0.975].map((share) => values[Math.round(share * (values.length - 1))]);
      });
    },
    change = (list, measure) => {
      const [now, before] = [b.patients, previous].map((source) => rates(pick(source, list))[measure]);
      return now.map((v, k) => v - before[k]);
    };
  assert.deepEqual(
    ranges((list) => rates(pick(b.patients, list)).found),
    b.found_range,
  );
  assert.deepEqual(
    ranges((list) => rates(pick(b.patients, list)).right_when_marked),
    b.right_when_marked_range,
  );
  assert.deepEqual(
    ranges((list) => change(list, 'found')),
    b.found_change_range,
  );
  assert.deepEqual(
    ranges((list) => change(list, 'right_when_marked')),
    b.right_when_marked_change_range,
  );
});
test('the README gives the recorded results of the test', () => {
  assert.deepEqual(said(readme, /Measured on ([\d,]+) beats in (\d+) recordings/), [b.beats, records.length]);
  assert.deepEqual(said(readme, /It found ([\d.]+)% of them/), [percent(b.beats_found)]);
  ['Normal', 'Early, from above the ventricles', 'From the ventricles'].forEach((name, k) =>
    assert.deepEqual(
      rows(readme, name),
      [
        [
          total(k),
          ...[b.found[k], ...b.found_range[k], b.previous.found[k]].map(percent),
          ...[b.right_when_marked[k], ...b.right_when_marked_range[k], b.previous.right_when_marked[k]].map(percent),
        ],
      ],
      name,
    ),
  );
  assert.deepEqual(said(readme, /early beats became slightly worse, from ([\d.]+) to ([\d.]+)\./), [
    f1(b.previous)[1],
    f1(b)[1],
  ]);
  assert.deepEqual(said(readme, /sorted rightly fell too, from ([\d.]+)% to ([\d.]+)%/), [
    sorted(b.previous),
    sorted(b),
  ]);
});
test('the README and the paper say the same about record 232 as the counts do', () => {
  const early = sum(b.patients[232].confusion[1]) + b.patients[232].missed[1],
    figures = [
      percent(b.without_232.found[1]),
      percent(b.previous_without_232.found[1]),
      percent(b.without_232.right_when_marked[1]),
      percent(b.previous_without_232.right_when_marked[1]),
    ];
  assert.deepEqual(said(readme, /Record 232 holds ([\d,]+) of the ([\d,]+) early beats/), [early, total(1)]);
  assert.deepEqual(
    said(
      readme,
      /finds ([\d.]+)% of early beats \(first version ([\d.]+)%\) and ([\d.]+)% of its early marks are right \(first version ([\d.]+)%\)/,
    ),
    figures,
  );
  assert.deepEqual(
    said(paper, /Record 232 holds ([\d,]+) of the ([\d,]+) early beats, and (\d+) of them were marked normal/),
    [early, total(1), b.patients[232].confusion[1][0]],
  );
  assert.deepEqual(
    said(
      paper,
      /network finds ([\d.]+)% of the early beats, and ([\d.]+)% of its early marks are right\. For the first version the same figures are ([\d.]+)% and ([\d.]+)%/,
    ),
    [figures[0], figures[2], figures[1], figures[3]],
  );
  assert.deepEqual(said(paper, /Record 219 alone gives (\d+) normal beats marked early, and record 222 gives (\d+)/), [
    b.patients[219].confusion[0][1],
    b.patients[222].confusion[0][1],
  ]);
});
test('the result tables of the paper follow from the recorded results', () => {
  const found = rows(paper, 'Normal').map((_, i) =>
    ['Normal', 'Early', 'Ventricular'].map((name) => rows(paper, name)[i]),
  );
  assert.equal(found.length, 3);
  for (const k of [0, 1, 2]) {
    assert.deepEqual(found[0][k], [b.found[k], ...b.found_range[k], b.previous.found[k]].map(percent));
    assert.deepEqual(
      found[1][k],
      [b.right_when_marked[k], ...b.right_when_marked_range[k], b.previous.right_when_marked[k]].map(percent),
    );
    assert.deepEqual(found[2][k], [...b.found_change_range[k], ...b.right_when_marked_change_range[k]].map(percent));
  }
  assert.deepEqual(said(paper, /found ([\d.]+)% of the beats, and ([\d.]+)% of its beats do not exist/), [
    percent(b.beats_found),
    percent(b.false_beats),
  ]);
  assert.deepEqual(
    said(
      paper,
      /is ([\d.]+) for normal, ([\d.]+) for early and ([\d.]+) for ventricular beats\. The first version had ([\d.]+), ([\d.]+) and ([\d.]+)\./,
    ),
    [...f1(b), ...f1(b.previous)],
  );
  assert.deepEqual(said(paper, /sorted rightly fell from ([\d.]+)% to ([\d.]+)%/), [sorted(b.previous), sorted(b)]);
  const kinds = [0, 1, 2].map(total);
  assert.deepEqual(
    said(
      paper,
      /test holds ([\d,]+) normal beats, ([\d,]+) early beats and ([\d,]+) ventricular beats\. Another (\d+) beats/,
    ),
    [...kinds, b.beats - sum(kinds)],
  );
  assert.deepEqual(said(paper, /right for ([\d.]+)% of the sorted beats \(([\d,]+) of ([\d,]+)\)/), [
    percent(kinds[0] / sum(kinds)),
    kinds[0],
    sum(kinds),
  ]);
});
test('the tables of the five designs follow from the recorded runs', () => {
  const designs = [
    ['old_inputs', 'First version: one curve, three timing numbers', 'Old inputs'],
    ['new_inputs', 'Two curves, seven timing numbers', 'New inputs'],
    ['old_inputs_more_patients', 'First version, 62 more people', 'Old inputs, 62 more people'],
    ['new_inputs_more_patients', 'New inputs, 62 more people', 'New inputs, 62 more people'],
    [
      'wider_new_inputs_more_patients',
      'New inputs, 62 more people, larger network',
      'New inputs, 62 more people, twice as wide',
    ],
  ];
  assert.deepEqual(
    Object.keys(comparison.runs),
    designs.map(([key]) => key),
  );
  for (const [key, inReadme, inPaper] of designs) {
    const runs = comparison.runs[key],
      want = [three(comparison.average_f1[key]), ...runs.map((run) => three(run.f1))];
    assert.deepEqual(
      runs.map((run) => run.seed),
      [1, 2, 3],
    );
    same([comparison.average_f1[key]], [sum(runs.map((run) => run.f1)) / 3]);
    assert.deepEqual(rows(readme, inReadme), [want], key);
    assert.deepEqual(rows(paper, inPaper), [want], key);
  }
  const best = Object.keys(comparison.average_f1).reduce((a, k) =>
    comparison.average_f1[k] > comparison.average_f1[a] ? k : a,
  );
  assert.equal(comparison.chosen, best);
  assert.deepEqual(said(paper, /Training used ([\d,]+) beats without the second database and ([\d,]+) beats with it/), [
    comparison.runs.old_inputs[0].beats,
    comparison.runs.wider_new_inputs_more_patients[0].beats,
  ]);
});
