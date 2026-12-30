import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const plain = value => String(value ?? '').replace(/<[^>]*>/g, '').trim();
const englishEnd = /[.!?…](?:["'”’»\])}]*)$/u;
const japaneseEnd = /[。！？!?…](?:[」』）】"'”’]*)$/u;
const stageDirection = /^\[[^\]]+\]$|^［[^］]+］$/u;

// These are review hints. Only a reader can distinguish an interruption from
// an arbitrary cut in the source captions.
export function inspectProseBoundaries(chapters) {
  const units = chapters.flatMap(chapter => chapter.utterances ?? []);
  const findings = [];
  for (let i = 0; i < units.length; i++) {
    const unit = units[i];
    const next = units[i + 1];
    const en = plain(unit.english);
    const ja = plain(unit.japanese);
    const reasons = [];
    if (/[\r\n]/u.test(String(unit.english ?? '')) || /[\r\n]/u.test(String(unit.japanese ?? '')))
      reasons.push('本文に改行がある');
    const speakerChange = next && unit.speaker?.name !== next.speaker?.name;
    const interruptedEnglish = /[—–]$/u.test(en) && speakerChange;
    const interruptedJapanese = /[—―]$/u.test(ja) && speakerChange;
    if (!stageDirection.test(en) && !englishEnd.test(en) && !interruptedEnglish)
      reasons.push('英文の末尾に文末の句読点がない');
    if (!stageDirection.test(ja) && !japaneseEnd.test(ja) && !/[」』）】]$/u.test(ja) && !interruptedJapanese)
      reasons.push('和訳の末尾に文末の句読点がない');
    if (next && unit.speaker?.name === next.speaker?.name && /^[a-z]/u.test(plain(next.english)))
      reasons.push('同じ話者の次の段落が小文字で始まる');
    if (reasons.length) findings.push({ id: unit.id, nextId: next?.id, reasons });
  }
  return findings;
}

async function main() {
  const args = process.argv.slice(2);
  const strict = args.includes('--strict');
  const verbose = args.includes('--verbose');
  const slug = args.find(arg => !arg.startsWith('--'));
  const root = resolve('src/content/documents');
  const dirs = (await readdir(root, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && (!slug || entry.name === slug));
  if (!dirs.length) throw Error('対象資料が見つかりません: ' + (slug ?? root));
  let count = 0;
  for (const dir of dirs) {
    const base = join(root, dir.name);
    const document = JSON.parse(await readFile(join(base, 'document.json'), 'utf8'));
    if (document.format === '洋書') continue;
    const chapters = await Promise.all(document.chapterOrder.map(async id =>
      JSON.parse(await readFile(join(base, 'chapters', id + '.json'), 'utf8'))));
    const findings = inspectProseBoundaries(chapters);
    if (!findings.length) continue;
    count += findings.length;
    console.log(dir.name + ': 要確認 ' + findings.length + '箇所');
    if (slug || verbose) for (const finding of findings)
      console.log('  ' + finding.id + (finding.nextId ? ' → ' + finding.nextId : '') + '  ' + finding.reasons.join(' / '));
  }
  console.log('境界の要確認 ' + count + '箇所。字幕・話者・対訳を照合して判断してください。');
  if (strict && count) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await main();
