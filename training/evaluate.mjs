// Scores the whole browser version, beat finding included, on the test patients. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
// node training/evaluate.mjs            scores the model and compares it with training/previous.json
// node training/evaluate.mjs previous   writes training/previous.json, before the model is replaced
import fs from 'node:fs';
import { Model, read } from '../src/ecg.js';

const here = (path) => new URL(path, import.meta.url);
const TEST = [100, 103, 105, 111, 113, 117, 121, 123, 200, 210, 212, 213, 214, 219, 221, 222, 228, 231, 232, 233, 234];
const CODE = { 1: 0, 2: 0, 3: 0, 34: 0, 11: 0, 4: 1, 7: 1, 8: 1, 9: 1, 5: 2, 6: 2, 10: 2, 12: -1, 13: -1, 38: -1 };
const NEAR = 54; // 0.15 seconds: how far a found beat may be from the doctors' mark
const DRAWS = 10_000;

/** The signal in millivolts and the doctors' marks as [position, group]. */
function load(record) {
  const file = (kind) => fs.readFileSync(here(`data/mitdb/${record}.${kind}`));
  const leads = file('hea')
    .toString()
    .split('\n')
    .slice(1, 3)
    .map((line) => line.trim().split(/\s+/));
  const lead = leads.findIndex((fields) => fields.at(-1) === 'MLII');
  const bytes = file('dat');
  const signal = Float64Array.from({ length: Math.floor(bytes.length / 3) }, (_, i) => {
    const [a, b, c] = bytes.subarray(3 * i, 3 * i + 3);
    const value = lead ? c | ((b >> 4) << 8) : a | ((b & 15) << 8);
    return ((value > 2047 ? value - 4096 : value) - Number(leads[lead][4])) / parseFloat(leads[lead][2]);
  });
  return { signal, marks: marksFrom(file('atr')) };
}

function marksFrom(bytes) {
  const marks = [];
  let at = 0;
  for (let i = 0; i + 1 < bytes.length;) {
    const word = bytes.readUInt16LE(i);
    const code = word >> 10;
    const step = word & 1023;
    i += 2;
    if (!word) break;
    if (code === 59) {
      at += (bytes.readUInt16LE(i) * 65536 + bytes.readUInt16LE(i + 2)) | 0;
      i += 4;
    } else if (code === 63) i += step + (step % 2);
    else if (code < 50) {
      at += step;
      if (code in CODE) marks.push([at, CODE[code]]);
    }
  }
  return marks;
}

/** One patient: real group by marked group, with beats that were missed and beats that do not exist. */
function scorePatient(model, record) {
  const { signal, marks } = load(record);
  const found = read(model, signal);
  const out = {
    beats: marks.length,
    confusion: [0, 1, 2].map(() => [0, 0, 0]),
    missed: [0, 0, 0],
    unfound: 0,
    false_beats: 0,
  };
  let i = 0;
  for (const [at, group] of marks) {
    for (; i < found.length && found[i].at < at - NEAR; i++) out.false_beats++;
    if (i < found.length && found[i].at <= at + NEAR) {
      if (group >= 0) out.confusion[group][found[i].kind]++;
      i++;
    } else {
      out.unfound++;
      if (group >= 0) out.missed[group]++;
    }
  }
  out.false_beats += found.length - i;
  return out;
}

const sum = (list) => list.reduce((a, b) => a + b, 0);

/** The share of each group that was found, and the share that was right when marked, over some patients. */
function rates(patients) {
  const cell = (row, column) => sum(patients.map((p) => p.confusion[row][column]));
  const groups = [0, 1, 2];
  return {
    found: groups.map((g) => cell(g, g) / (sum(groups.map((c) => cell(g, c))) + sum(patients.map((p) => p.missed[g])))),
    right_when_marked: groups.map((g) => cell(g, g) / sum(groups.map((r) => cell(r, g)))),
  };
}

/** A small repeatable random source (mulberry32), so the ranges come out the same every time. */
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 95% ranges from drawing patients again, not beats, because beats of one person are alike. */
function ranges(measure) {
  const roll = dice(7);
  const draws = Array.from({ length: DRAWS }, () => measure(TEST.map(() => TEST[Math.floor(roll() * TEST.length)])));
  return [0, 1, 2].map((group) => {
    const values = draws
      .map((draw) => draw[group])
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    return [0.025, 0.975].map((share) => values[Math.round(share * (values.length - 1))]);
  });
}

const infoFile = here('../model/model.json');
const info = JSON.parse(fs.readFileSync(infoFile));
const raw = fs.readFileSync(here('../model/weights.bin'));
const model = new Model(info, new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)));
const patients = Object.fromEntries(TEST.map((record) => [record, scorePatient(model, record)]));
const previousFile = here('previous.json');

if (process.argv[2] === 'previous') {
  fs.writeFileSync(previousFile, JSON.stringify(patients) + '\n');
} else {
  const previous = JSON.parse(fs.readFileSync(previousFile));
  const pick = (source, records) => records.map((record) => source[record]);
  const change = (records, measure) => {
    const [now, before] = [patients, previous].map((source) => rates(pick(source, records))[measure]);
    return now.map((value, group) => value - before[group]);
  };
  const all = Object.values(patients);
  const beats = sum(all.map((p) => p.beats));
  const seen = beats - sum(all.map((p) => p.unfound));
  const without232 = TEST.filter((record) => record !== 232);
  const falseBeats = sum(all.map((p) => p.false_beats));
  info.browser = {
    beats,
    beats_found: seen / beats,
    false_beats: falseBeats / (seen + falseBeats),
    ...rates(all),
    found_range: ranges((records) => rates(pick(patients, records)).found),
    right_when_marked_range: ranges((records) => rates(pick(patients, records)).right_when_marked),
    without_232: rates(pick(patients, without232)),
    previous: rates(Object.values(previous)),
    previous_without_232: rates(pick(previous, without232)),
    found_change_range: ranges((records) => change(records, 'found')),
    right_when_marked_change_range: ranges((records) => change(records, 'right_when_marked')),
    patients,
  };
  fs.writeFileSync(infoFile, JSON.stringify(info));
}
const { found, right_when_marked: right } = rates(Object.values(patients));
console.log(JSON.stringify({ found, right }));
console.log('early beats by patient', TEST.map((r) => `${r}: ${patients[r].confusion[1].join('/')}`).join(', '));
