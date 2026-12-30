// A caption may contain a sentence or speaker boundary. Keep its full text
// and timestamps while assigning each part to the appropriate paragraph.
export const cueText = cue => cue.text.slice(cue.from ?? 0, cue.to ?? cue.text.length);

export function sourceCueCoverageError(cues, expected) {
  let index = 0, offset = 0, original;
  const word = /[A-Za-z0-9'’]/u;
  for (const cue of cues) {
    if (!cue || typeof cue.text !== 'string' || cue.index !== index)
      return 'source cues must appear in order without gaps';
    const from = cue.from ?? 0, to = cue.to ?? cue.text.length;
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) ||
        from !== offset || to <= from || to > cue.text.length ||
        (from > 0 && word.test(cue.text[from - 1]) && word.test(cue.text[from])) ||
        (to < cue.text.length && word.test(cue.text[to - 1]) && word.test(cue.text[to])))
      return 'source cue ranges must cover whole words without gaps or overlaps';
    if (!offset) original = cue;
    else if (cue.text !== original.text || cue.start !== original.start || cue.end !== original.end)
      return 'split source cue must retain its original text and timestamps';
    offset = to;
    if (offset === cue.text.length) {
      index++;
      offset = 0;
    }
  }
  return index === expected && offset === 0 ? null : 'source cue coverage is incomplete';
}
