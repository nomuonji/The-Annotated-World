import test from 'node:test';
import assert from 'node:assert/strict';
import { cueText, sourceCueCoverageError } from '../src/lib/source-cue-ranges.mjs';

const first = { index: 0, start: 0, end: 10, text: 'Hello there. Goodbye.' };
const second = { index: 1, start: 10, end: 12, text: 'Thanks.' };

test('accepts both existing captions and complete split captions', () => {
  assert.equal(sourceCueCoverageError([first, second], 2), null);
  const parts = [{ ...first, to: 13 }, { ...first, from: 13 }, second];
  assert.equal(sourceCueCoverageError(parts, 2), null);
  assert.equal(parts.slice(0, 2).map(cueText).join(''), first.text);
});

test('rejects gaps, overlap, reordered or altered captions', () => {
  for (const cues of [
    [{ ...first, to: 13 }, { ...first, from: 14 }, second],
    [{ ...first, to: 13 }, { ...first, from: 12 }, second],
    [second, first],
    [{ ...first, to: 13 }, { ...first, from: 13, end: 11 }, second],
    [{ ...first, to: 13 }, { ...first, from: 13, text: 'Hello there. Goodnight.' }, second],
    [first],
    [{ ...first, to: 3 }, { ...first, from: 3 }, second],
  ]) assert.ok(sourceCueCoverageError(cues, 2));
});
