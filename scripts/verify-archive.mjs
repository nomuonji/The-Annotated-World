import {loadStructuredDocuments} from '../src/lib/document-source.mjs';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { load } from 'cheerio';
const sources=await loadStructuredDocuments();
const home=load(await readFile('dist/library/index.html','utf8'));
assert.equal(home('.document-entry').length,sources.length,'Library should list every source exactly once');
const historicChecksums={
 ch1:'e51610598383d472',ch2:'97e6016b90247d9c',ch3:'f8d72525e5963534',
 ch4:'25c85fa8ea04685a',ch5:'14ebe13fcb4eb92c',ch6:'fc5a6a46d2d887f0',
 ch7:'9b3771e22704928e',ch8:'ae8aa506af00e7a3',ch9:'85ebbe384a70db0e',
 ch10:'63a2d15c14668bb8',ch11:'4a4f624a2d72503f'
};
const fingerprint=s=>{let h=0xcbf29ce484222325n;for(let i=0;i<s.length;i++){h^=BigInt(s.charCodeAt(i));h=(h*0x100000001b3n)&0xffffffffffffffffn;}return h.toString(16).padStart(16,'0');};
for(const {id,document,chapters,bodyHtml} of sources){
 const source=load('<main class="page">'+bodyHtml+'</main>');
 const page=load(await readFile('dist/read/'+id+'/index.html','utf8'));
 assert.equal(home('.document-entry h3 a').filter((_,e)=>home(e).attr('href')==='/read/'+id+'/').length,1);
 for(const selector of ['.hero h1','.hero-meta','.deck','.meta-strip','.toc-list li','section.sec h2','.speaker-line','.utterance .en','.utterance .ja','.utterance .note','.sources']){
  const extract=($)=>$(selector).toArray().map(e=>{
   const copy=$(e).clone();
   if(selector==='.utterance .en')copy.find('.in-situ-annotation,.inline-note-ref').remove();
   return copy.text().trim();
  });
  assert.deepEqual(extract(page),extract(source),id+': '+selector);
 }
 const inline=($)=>$('.en strong.key,.note strong,.en em').toArray().map(e=>{
  const copy=$(e).clone();copy.find('.in-situ-annotation,.inline-note-ref').remove();return copy.text();
 });
 assert.deepEqual(inline(page),inline(source),id+': inline emphasis lost');
 // Every editorial explanation must attach to a highlighted, literal English
 // source span. No note may be dropped, duplicated or silently dumped at the
 // end because a dictionary headword differs from the spoken transcript.
 for(const ch of chapters)for(const u of ch.utterances){
  const block=page('#'+u.id);
  const sourceText=source('#'+u.id+' .en').text();
  for(const note of u.annotations){
   const gloss=block.find('.en .in-situ-annotation[data-editorial-gloss="'+note.id+'"]');
   assert.equal(gloss.length,1,note.id+': missing or duplicate inline annotation');
   const targets=block.find('.en .annotation-source').filter((_,el)=>
    (page(el).attr('data-note-targets')||'').split(' ').includes(note.id));
   assert.ok(targets.length,note.id+': source English is not highlighted');
   if(note.anchor)assert.ok(sourceText.toLowerCase().includes(note.anchor.toLowerCase()),
    note.id+': explicit source anchor missing from English');
   // Legitimate explanations may discuss a physical or historical 背景.
   // Reject only extra label occurrences introduced by the rendering layer.
   const authored=(note.phrase||'')+' '+note.explanation;
   for(const label of ['語学','背景']){
    const count=value=>value.split(label).length-1;
    assert.ok(count(gloss.text())<=count(authored),
     note.id+': redundant annotation-kind text leaked into note');
   }
   const group=gloss.parent('.annotation-group');
   assert.equal(group.length,1,note.id+': note no longer follows a shared annotation group');
   const previous=group.prev();
   assert.ok(previous.hasClass('annotation-source')&&
     (previous.attr('data-note-targets')||'').split(' ').includes(note.id),
    note.id+': note is not immediately after its highlighted source phrase');
  }
 }
 if(document.format==='洋書'&&document.bookGuide){
  assert.equal(page('#book-guide').length,1,id+': guide missing');
  assert.equal(page('.toc a[href="#book-guide"]').length,1,id+': guide jump missing');
  assert.equal(page('#book-guide ol li').length,document.bookGuide.chapters.length,id+': guide chapter count');
  assert.ok(page('#book-guide').prevAll('section.sec').length===chapters.length,id+': English reading must precede supplemental Japanese guide');
  for(const c of chapters){const first=c.utterances[0];assert.equal(first.textKind,'editorial-summary');assert.equal(page('#'+first.id+' .en[lang="en"]').length,1);assert.equal(page('#'+first.id+' .ja[lang="ja"]').length,1);assert.ok(page('#'+first.id+' .in-situ-annotation').length>=2);assert.match(page('#'+first.id+' .speaker-line').text(),/編集部による英文要約/);}
  assert.equal(chapters.flatMap(c=>c.utterances).filter(u=>u.textKind==='source-excerpt').length,document.bookSource.sourceParagraphCount);
  assert.equal(page('[data-utterance-play],[data-video-seek]').length,0,id+': printed book must not expose video controls');
 }
 const expected=chapters.flatMap(c=>c.utterances.map(u=>u.id));
 assert.deepEqual(page('.utterance').toArray().map(e=>page(e).attr('id')),expected,id+': fixed IDs changed');
 if(document.format==='洋書'||document.provenance.coverage!=='full'){
  assert.equal(page('.utterance .in-situ-annotation').length>=expected.length,true,id+': not every annotated utterance has a note');
  assert.equal(page('.note.annotation-converted').length,expected.length,id+': visible duplicate note panel');
 }else{
  const cues=chapters.flatMap(ch=>ch.utterances.flatMap(u=>u.sourceCues));
  assert.equal(cues.length,document.youtubeCapture.sourceCueCount,'Full transcript source cue count differs');
  if(id==='slavoj-zizek-how-to-become-free'){
   assert.equal(cues.length,1533,'Žižek 95-minute lesson must include all 1533 cues');
  }
  assert.deepEqual(cues.map(cue=>cue.index),Array.from({length:document.youtubeCapture.sourceCueCount},(_,i)=>i),'NO OMISSION: each caption exactly once');
  assert.equal(page('.utterance').length,expected.length,'Every translated passage must be present in the reader');
  assert.equal(page('.ja').length,expected.length,'No Japanese translation may be omitted');
 }
 assert.equal(page('.en .inline-note-ref').length,0,id+': legacy footnote references remain');
 assert.equal(page('.editorial-annotation').length,0,id+': redundant audio hint remains');
 if(id==='slavoj-zizek-signs-from-the-future'){
  assert.equal(chapters.length,11);assert.equal(expected.length,61);
  for(const chapter of chapters){
   const digest=fingerprint(JSON.stringify({
    title:chapter.title,timeRange:chapter.timeRange,summary:chapter.summary,
    utterances:chapter.utterances.map(u=>[u.id,u.speaker.name,u.time,u.english,u.japanese,u.annotations.map(a=>[a.phrase,a.explanation])])
   }));
   assert.equal(digest,historicChecksums[chapter.id],chapter.id+': migrated transcript or annotation changed unexpectedly');
  }
 }
 console.log(id+': '+chapters.length+' chapters, '+expected.length+' stable utterance IDs; source content and inline notes matched');
}

const index=load(await readFile('dist/index.html','utf8'));
assert.equal(index('.genre-tile').length,6);
const books=sources.filter(s=>s.document.format==='洋書');
const shelf=load(await readFile('dist/books/index.html','utf8'));
assert.equal(shelf('.document-entry').length,books.length,'Book shelf must list every book exactly once');
assert.ok(index('.aw-world-actions a[href="/books/"]').length,'Home hero must link to book shelf');
assert.ok(index('.platform-header a[href="/books/"]').length,'Global nav must link to book shelf');
assert.ok(home('a[href="/books/"]').length,'Library must link to book shelf');
for(const {id} of books){const href='/read/'+id+'/';const card=shelf('.document-entry').filter((_,e)=>shelf(e).find('h3 a[href="'+href+'"]').length>0);assert.equal(card.length,1);assert.match(card.find('.aw-reading-label').text(),/英文要約を読む/);assert.doesNotMatch(card.find('.document-facts').text(),/発話/);assert.equal(index('#video-shelf a[href="'+href+'"]').length,0);}
assert.equal(index('#book-shelf .document-entry').length,Math.min(6,books.length));
const examId='tokyo-2026-addison-pleasures-of-imagination';
const examUrl='/read/'+examId+'/';
assert.equal(index('#entrance-exam .document-entry h3 a[href="'+examUrl+'"]').length,1,'Exam source must be discoverable from home');
assert.equal(index('#video-shelf a[href="'+examUrl+'"]').length,0,'Non-video lesson must not be presented as video');
const exam=load(await readFile('dist/read/'+examId+'/index.html','utf8'));
assert.equal(exam('.utterance').length,4);
assert.equal(exam('.speaker-line').text().includes('00:00:00'),false,'No fictional timestamps on printed source');
assert.equal(exam('#original-player').length,0,'Printed source must not have a video player');
assert.equal(index('a[href^="/marginalia"],.aw-marginalia-section').length,0,'Removed editorial journal must not return');
assert.ok(!(await readdir('dist')).includes('marginalia'),'Rejected editorial journal must not be published');
const sample=load(await readFile('dist/read/slavoj-zizek-signs-from-the-future/index.html','utf8'));
assert.equal(sample('#original-player').attr('src'),'https://www.youtube-nocookie.com/embed/j7pEsBbGg5A');
assert.equal(sample('[data-video-seek]').length,11);
assert.equal(sample('[data-utterance-play]').length,61);
assert.equal(sample('[data-mode]').length,3);
assert.equal(sample('[data-reveal]').length,61);
assert.ok(sample('#mobile-pin-video').length);
assert.equal(sample('section.sec#ch1 [data-video-seek]').attr('data-video-seek'),'21');
assert.ok(sample('a[href="/topics/psychoanalysis/"]').length);
assert.ok(sample('a[href="/people/slavoj-zizek/"]').length);
const genre=load(await readFile('dist/genres/film-culture/index.html','utf8'));
assert.ok(genre('a[href="/read/slavoj-zizek-signs-from-the-future/?chapter=ch8"]').length);
const topic=load(await readFile('dist/topics/psychoanalysis/index.html','utf8'));
assert.ok(topic('a[href="/read/slavoj-zizek-signs-from-the-future/?chapter=ch2"]').length);
const person=load(await readFile('dist/people/slavoj-zizek/index.html','utf8'));
assert.ok(person('a[href="/read/slavoj-zizek-signs-from-the-future/"]').length);
// Validate all local generated navigation targets and fragments. Include the workspace destination; dynamic imported links are tested in the browser.
async function walk(dir){const fs=await readdir(dir,{withFileTypes:true});return (await Promise.all(fs.map(f=>f.isDirectory()?walk(dir+'/'+f.name):[dir+'/'+f.name]))).flat();}
const pages=(await walk('dist')).filter(p=>p.endsWith('/index.html'));
const byPath=new Map();for(const p of pages){const url='/'+p.slice(5,-'index.html'.length);byPath.set(url,load(await readFile(p,'utf8')));}
for(const [url,$] of byPath)for(const a of $('a[href]').toArray()){const href=$(a).attr('href');if(!href||(!href.startsWith('/')&&!href.startsWith('#'))||href.startsWith('//'))continue;const u=new URL(href,'https://archive.local'+url);const target=byPath.get(u.pathname);assert.ok(target,'Broken internal link '+url+' -> '+href);if(u.hash)assert.ok(target('[id]').toArray().some(e=>target(e).attr('id')===decodeURIComponent(u.hash.slice(1))),'Broken anchor '+url+' -> '+href);}
const words=byPath.get('/words/');const concepts=byPath.get('/concepts/');assert.ok(words('.word-card').length>50);assert.ok(concepts('.word-card').length>=10);
// The independent word index remains navigable even though unannotated
// bold terms are no longer dead-end clickable elements in the reader.
const firstLink=words('a.word-card').filter((_,e)=>words(e).find('strong').text().trim()==='unceded territories').first().attr('href');
assert.ok(firstLink&&byPath.has(firstLink));
assert.ok(byPath.get(firstLink)('.occurrence a[href="/read/slavoj-zizek-signs-from-the-future/#ch1-line-1"]').length);
assert.equal(sample('.en strong.key a[data-word]').length,0,'Dead-end vocabulary links remain in reader');
assert.ok(byPath.get('/concepts/surplus-enjoyment/')('.occurrence').length);assert.equal(sample('.editorial-annotation').length,0);assert.equal(sample('.note.annotation-converted').length,61);assert.equal(sample('.utterance .in-situ-annotation').length>=61,true);
console.log('Knowledge indexes: '+words('.word-card').length+' expressions, '+concepts('.word-card').length+' concepts and references');
console.log('Discovery routes, video source and internal links verified: '+pages.length+' static pages');

const catalog=JSON.parse(await readFile('dist/catalog.json','utf8'));
assert.equal(catalog.documents.length,sources.length);
const restored=catalog.documents.find(d=>d.id==='slavoj-zizek-how-to-become-free');
assert.ok(restored,'Full RapidAPI candidate transcript was not built into catalog');
assert.equal(restored.chapters.length,12,'Full source transcript must retain 12 chapters');
assert.equal(restored.provenance.coverage,'full','No omission: article must not be an excerpt');
assert.equal(restored.provenance.transcript,'unverified','Do not fabricate original YouTube track verification');
assert.equal(restored.provenance.rights,'unverified','Do not fabricate redistribution rights');
assert.ok(byPath.has('/read/slavoj-zizek-how-to-become-free/'),'Rebuilt article page missing');
assert.equal(byPath.get('/read/slavoj-zizek-how-to-become-free/')('.utterance, .line').length>0,true,'Rebuilt page contains no quotations');
const firstDoc=catalog.documents.find(d=>d.id==='slavoj-zizek-signs-from-the-future');assert.equal(firstDoc.chapters.length,11);assert.equal(firstDoc.provenance.rights,'unverified');
assert.equal(sample('.chapter-end-nav').length,0,'Normal article must not contain legacy chapter-end navigation');
assert.equal(sample('.chapter-trail').length,11,'Chapter-only trails must exist for all chapters');
assert.ok(sample('section#ch1 .chapter-trail a[href="/read/slavoj-zizek-signs-from-the-future/?chapter=ch2"]').length);
assert.ok(sample('section#ch2 .chapter-trail a[href="/read/slavoj-zizek-signs-from-the-future/?chapter=ch3"]').length,
 'Chapter mode must keep next-chapter navigation when multiple related articles exist');
assert.ok(sample('.provenance-grid').length);
assert.ok(catalog.documents.every(d=>!('bodyHtml' in d)));
