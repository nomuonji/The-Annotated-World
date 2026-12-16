import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {verifyBookSource,attachEnglishBookSummary,loadStructuredDocuments} from '../src/lib/document-source.mjs';
const dir='src/content/documents/fitzgerald-great-gatsby/';
const doc=JSON.parse(await readFile(dir+'document.json','utf8'));
const chapters=await Promise.all(doc.chapterOrder.map(async id=>JSON.parse(await readFile(dir+'chapters/'+id+'.json','utf8'))));
test('book evidence, source order and actual paragraph digest',()=>verifyBookSource('gatsby',doc,chapters));
test('reject unverified publication rights',()=>assert.throws(()=>verifyBookSource('gatsby',{...doc,provenance:{...doc.provenance,rights:'unverified'}},chapters),/confirmed rights/));
test('reject deleted or reordered paragraphs',()=>{
 const c=structuredClone(chapters);c[0].utterances.pop();
 assert.throws(()=>verifyBookSource('gatsby',doc,c),/omitted|coverage/);
 const d=structuredClone(chapters);if(d[0].utterances.length>1)d[0].utterances.reverse();else d.reverse();
 assert.throws(()=>verifyBookSource('gatsby',doc,d),/reordered/);
});
test('reject modified source despite valid order',()=>{
 const c=structuredClone(chapters);c[0].utterances[0].english+=' altered';
 assert.throws(()=>verifyBookSource('gatsby',doc,c),/text changed/);
});
test('reject incomplete book falsely marked full',()=>assert.throws(()=>verifyBookSource('gatsby',{...doc,provenance:{...doc.provenance,coverage:'full'}},chapters),/chapter coverage/));
test('existing structured loader supports book and legacy documents',async()=>{
 const docs=await loadStructuredDocuments();
 const book=docs.find(d=>d.id==='fitzgerald-great-gatsby');
 assert.ok(book);
 assert.deepEqual(book.chapters.map(c=>c.id),doc.chapterOrder);
 assert.equal(book.chapters.flatMap(c=>c.utterances).filter(u=>u.textKind==='source-excerpt').length,doc.bookSource.sourceParagraphCount);
 const editorial=JSON.parse(await readFile(dir+'english-summary.json','utf8'));
 assert.equal(book.chapters.flatMap(c=>c.utterances).filter(u=>u.textKind==='editorial-summary').length,editorial.sections.reduce((n,s)=>n+(s.paragraphs?.length??1),0));
 assert.equal(book.document.bookGuide.chapters.length,9);
 assert.ok(book.bodyHtml.includes('全章の要点'));
 assert.ok(book.bodyHtml.includes('Book Discovery'));
 assert.ok(!book.bodyHtml.includes('00:00:00'));
 assert.ok(docs.some(d=>d.id==='slavoj-zizek-signs-from-the-future'));
});

test('reject mismatched or dangling MY-64 guide references',()=>{
 const d=structuredClone(doc);d.bookGuide.dossierBlob='0'.repeat(40);
 assert.throws(()=>verifyBookSource('gatsby',d,chapters),/identity\/blob/);
 const e=structuredClone(doc);e.bookGuide.people[0].refs.push('unknown-source');
 assert.throws(()=>verifyBookSource('gatsby',e,chapters),/unresolved reference/);
});

test('reject missing or reordered chapters when multiple chapters are included',()=>{
 if(chapters.length<2)return;
 assert.throws(()=>verifyBookSource('gatsby',doc,chapters.slice(0,-1)),/omitted|coverage/);
 assert.throws(()=>verifyBookSource('gatsby',doc,[...chapters].reverse()),/reordered/);
 const changed=structuredClone(chapters);changed.at(-1).utterances[0].english+=' altered';
 assert.throws(()=>verifyBookSource('gatsby',doc,changed),/text changed/);
});

test('summary excerpt contract rejects full-text claims or oversized passages',()=>{
 if(doc.bookSource.mode!=='summary-excerpts')return;
 const d=structuredClone(doc);d.bookSource.completedChapterIds=['ch1'];assert.throws(()=>verifyBookSource('gatsby',d,chapters),/continuous chapters/);
 const c=structuredClone(chapters);c[0].utterances[0].english='word '.repeat(61);assert.throws(()=>verifyBookSource('gatsby',doc,c),/excerpt budget/);
});

test('protected-work summary-only permits no source text, but rejects a single injected quote',()=>{
 const d=structuredClone(doc);d.provenance={...d.provenance,coverage:'summary',rights:'original'};
 d.bookSource={...d.bookSource,mode:'summary-only',summarySectionCount:chapters.length,sourceParagraphCount:0,sourceSha256:createHash('sha256').update('[]').digest('hex'),completedChapterIds:[]};
 const c=chapters.map(ch=>({...ch,utterances:[]}));
 verifyBookSource('summary-only',d,c);
 const bad=structuredClone(c);bad[0].utterances.push(chapters[0].utterances[0]);
 assert.throws(()=>verifyBookSource('summary-only',d,bad),/must not contain original excerpts/);
 assert.throws(()=>verifyBookSource('summary-only',{...d,provenance:{...d.provenance,rights:'unverified'}},c),/confirmed rights/);
});

test('English summary layer rejects missing chapters, non-English body, missing Japanese notes and falsely attributed prose',async()=>{
 const data=JSON.parse(await readFile(dir+'english-summary.json','utf8'));
 assert.equal(attachEnglishBookSummary('gatsby',doc,chapters,data).length,9);
 for(const change of [d=>d.sections.pop(),d=>d.sections.reverse(),d=>{const p=d.sections[0].paragraphs?.[0]??d.sections[0];p.english='日本語だけの要約'},d=>{const p=d.sections[0].paragraphs?.[0]??d.sections[0];p.annotations=[]},d=>{const p=d.sections[0].paragraphs?.[0]??d.sections[0];p.annotations=p.annotations.filter(a=>a.kind!=='context')},d=>d.sections[0].sourceLocator='Original',d=>{const p=d.sections[0].paragraphs?.[0]??d.sections[0];p.annotations[0].phrase='not present in the text'}]){
  const bad=structuredClone(data);change(bad);assert.throws(()=>attachEnglishBookSummary('gatsby',doc,chapters,bad));
 }
});

test('multiple editorial paragraphs retain separate English, translation and source excerpt',async()=>{
 const data=JSON.parse(await readFile(dir+'english-summary.json','utf8'));
 const section=data.sections[0];const first=section.paragraphs?.[0]??{english:section.english,japanese:section.japanese,annotations:section.annotations};
 data.sections[0]={chapterId:section.chapterId,paragraphs:[structuredClone(first),structuredClone(first)]};
 const c=attachEnglishBookSummary('gatsby',doc,chapters,data)[0];
 assert.equal(c.utterances[0].textKind,'editorial-summary');assert.equal(c.utterances[1].textKind,'editorial-summary');assert.notEqual(c.utterances[0].id,c.utterances[1].id);assert.equal(c.utterances[2].textKind,'source-excerpt');
});
