import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {verifyWrittenText} from '../src/lib/document-source.mjs';
const base='src/content/documents/bacon-of-studies';
const document=JSON.parse(await readFile(base+'/document.json','utf8'));
const chapters=await Promise.all(document.chapterOrder.map(async id=>JSON.parse(await readFile(base+'/chapters/'+id+'.json','utf8'))));
test('written full text independently pinned in Git object format',()=>assert.doesNotThrow(()=>verifyWrittenText('bacon',document,chapters)));
for(const kind of ['removed','reordered','changed','missing translation','youtube','fake cue'])test('reject '+kind,()=>{const d=structuredClone(document),c=structuredClone(chapters);if(kind==='removed')c[0].utterances.pop();if(kind==='reordered')c[0].utterances.reverse();if(kind==='changed')c[0].utterances[0].english+=' X';if(kind==='missing translation')c[0].utterances[0].japanese='';if(kind==='youtube')d.provenance.sourceUrl='https://www.youtube.com/watch?v=aaaaaaaaaaa';if(kind==='fake cue')c[0].utterances[0].sourceCues=[];assert.throws(()=>verifyWrittenText('bacon',d,c));});

test('displayed English matches independent edition transcription',async()=>{const original=await readFile('docs/sources/bacon-of-studies-gutenberg-56463.txt','utf8');assert.equal(chapters.flatMap(c=>c.utterances.map(u=>u.english)).join(' '),original.replace(/\s+/g,' ').trim());});
