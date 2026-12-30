import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectProseBoundaries } from './check-prose-boundaries.mjs';

const line = (id, english, japanese, name = 'A') => ({
  id, english, japanese, speaker: { name },
});
const chapter = (...utterances) => ({ utterances });

test('finds a continuation across chapters', () => {
  const result = inspectProseBoundaries([
    chapter(line('ch1-line-1', 'The reason for the', 'その理由は')),
    chapter(line('ch2-line-1', 'change is clear.', '明らかです。')),
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].nextId, 'ch2-line-1');
  assert.equal(result[0].reasons.length, 3);
});

test('accepts complete sentences and standalone stage directions', () => {
  assert.deepEqual(inspectProseBoundaries([chapter(
    line('1', 'Why?', 'なぜですか？'),
    line('2', '[Music]', '［音楽］'),
    line('3', 'Because it matters.', '重要だからです。'),
  )]), []);
});

test('allows a marked interruption at a speaker change', () => {
  assert.deepEqual(inspectProseBoundaries([chapter(
    line('1', 'But I thought—', 'でも私は——', 'A'),
    line('2', 'No, wait.', 'いいえ、待ってください。', 'B'),
  )]), []);
});

test('flags a hard line break without changing the original text', () => {
  const input = [chapter(line('1', 'A sentence\ncontinues.', '文が続きます。'))];
  const original = structuredClone(input);
  assert.ok(inspectProseBoundaries(input)[0].reasons.includes('本文に改行がある'));
  assert.deepEqual(input, original);
});
