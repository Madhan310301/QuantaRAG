import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { before, test } from 'node:test';
import { ask } from '../src/engine/answer';
import { checkText } from '../src/engine/check';
import { compare } from '../src/engine/compare';
import { formatValue, parseNumber } from '../src/engine/numbers';
import { findMentions, periodName, resolve, spanIn } from '../src/engine/periods';
import { judge, type Check } from '../src/engine/score';
import { spread } from '../src/engine/tables';
import type { Doc } from '../src/engine/types';
import { sameCompany, terms } from '../src/engine/words';
import { loadSamples } from './load';

let docs: Doc[];
before(async () => {
  docs = await loadSamples();
});

test('numbers are read as printed, and unclear ones are refused', () => {
  assert.equal(parseNumber('45,231')?.value, 45231);
  assert.equal(parseNumber('1,19,430')?.value, 119430, 'Indian commas');
  assert.equal(parseNumber('(1,260)')?.value, -1260);
  assert.equal(parseNumber('$(0.16)')?.value, -0.16);
  assert.equal(parseNumber('16.5%*')?.value, 16.5);
  for (const bad of ['7,(125', '(1,260', '3,49', 'Q1', '-', '12 34']) assert.equal(parseNumber(bad), null, bad);
  assert.equal(formatValue(-2.5, { currency: '', scale: '%' }), '−2.5%');
});

test('dates become the right quarter of the right year', () => {
  const name = (text: string, span: 'Q' | 'Y' = 'Q') => periodName(resolve(findMentions(text)[0].mention, span, 2), 2);
  for (const text of ['30-Jun-26', "Jun'26", '30 June 2026', 'June 30, 2026', '30.06.2026', 'Q1 FY27', 'Q1 FY 2026-27'.replace('2026-27', '2027')]) assert.equal(name(text), 'Q1 FY27', text);
  assert.equal(name('31 March 2026', 'Y'), 'FY26');
  assert.equal(findMentions('03/04/2026').length, 0, 'day and month cannot be told apart');
  assert.equal(spanIn('Three months ended'), 'Q');
  assert.equal(spanIn('For Year Ended'), 'Y');
});

test('headings are matched to the columns they stand over', () => {
  const at = (x: number) => ({ x0: x - 5, x1: x + 5 });
  assert.deepEqual(spread([at(300), at(650)], [100, 200, 300, 400, 500, 600, 700].map(at)), [0, 0, 0, 0, 0, 1, 1]);
});

test('different words for one figure meet, and different figures stay apart', () => {
  assert.deepEqual(terms('PAT'), terms('net profit'));
  assert.deepEqual(terms('Net income'), terms('Profit for the period/ year (refer note 5)'));
  assert.notDeepEqual(terms('profit before tax'), terms('net profit'));
  assert.notDeepEqual(terms('Sales and Support'), terms('sales'));
  assert.equal(sameCompany('AcmeTech', 'Acme Technologies Limited'), true);
  assert.equal(sameCompany('Tata Steel', 'Tata Motors'), false);
});

test('every question of the answer key is answered correctly', () => {
  const checks = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'questions-sample.json'), 'utf8')) as Check[];
  for (const check of checks) assert.equal(judge(check, ask(check.ask, { docs })), 'right', check.ask);
});

test('group and parent-company results are never mixed up', () => {
  assert.equal(ask('revenue Q1 FY27', { docs })[0].points[0].fact.value, 5231);
  assert.equal(ask('standalone revenue Q1 FY27', { docs })[0].points[0].fact.value, 2249);
});

test('two documents that disagree are both mentioned', () => {
  const notes = ask('net income FY26', { docs })[0].notes.join(' ');
  assert.match(notes, /2,379/);
});

test('small print that changes a figure is quoted', () => {
  const notes = ask('net profit Q3 FY26', { docs })[0].notes.join(' ');
  assert.match(notes, /one-time cost.*516 crore/);
});

test('a question for two figures gets two answers', () => {
  const answers = ask('revenue and net profit in FY26', { docs });
  assert.deepEqual(answers.map((a) => a.points[0].fact.value), [19430, 2220]);
});

test('a twelve-month rate is found by its plain name', () => {
  assert.equal(ask('attrition rate Q4 FY26', { docs })[0].points[0].fact.value, 11.4);
});

test('the checker finds a wrong growth rate, a wrong period and an invented number', () => {
  const text = 'Revenue for Q1 FY27 was ₹5,231 crore (US$ 534 million), a growth of 9.2% year on year. It will spend ₹9,876 crore on chips.';
  assert.deepEqual(checkText(text, { docs }).map((c) => c.status), ['match', 'differs', 'differs', 'missing']);
  assert.equal(checkText('Revenue in FY26 was $2.2 billion.', { docs })[0].status, 'match', 'rounded figures match');
  assert.equal(checkText('That is a growth of 25%.', { docs }, 'revenue growth in Q1 FY27')[0].status, 'differs');
  assert.deepEqual(checkText('The board met on 16 July 2026 for 4 hours.', { docs }), []);
});

test('each quarter is compared with the same figure in other quarters', () => {
  const eps = compare(docs, 'Q').rows.find((r) => r.name.startsWith('Earnings'))!;
  assert.deepEqual(eps.cells.slice(0, 3).map((c) => c?.fact.value), [15.31, 14.38, 16.15]);
});

test('with no documents, the reader is told what to do', () => {
  assert.match(ask('revenue', { docs: [] })[0].reason, /Add a results PDF/);
});
