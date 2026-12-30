import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyBookGuide} from './book-guide.mjs';
import {load} from 'cheerio';
import {cueText,sourceCueCoverageError} from './source-cue-ranges.mjs';

export const CONTENT_DIR=join(process.cwd(),'src/content/documents');
const slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const chapterId=/^[a-z][a-z0-9-]*$/;
const utteranceId=/^[a-z][a-z0-9-]*$/;
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const text=value=>typeof value==='string'&&value.trim().length>0;
const fail=(path,reason)=>{throw Error(path+': '+reason);};
const urlOk=value=>typeof value==='string'&&/^https:\/\/[^\s<>"']+$/.test(value);
const seconds=value=>{const a=value.split(':').map(Number);return a.reduce((n,v)=>n*60+v,0);};
const timePattern=/^\d{1,3}:\d{2}:\d{2}$/;
const genreSet=new Set(['philosophy','literature','film-culture','society','technology','internet']);

function renderDocument(document,chapters){
 const isExam=document.format==='大学入試原典';
 const isBook=document.format==='洋書';
 const facts=document.facts.map(f=>'<div class="meta-item"><dt>'+escape(f.label)+'</dt><dd>'+(f.url?'<a href="'+escape(f.url)+'" target="_blank" rel="noopener noreferrer">'+escape(f.value)+'</a>':escape(f.value))+'</dd></div>').join('\n');
 const guide=document.bookGuide;
 const summaryMode=['summary-excerpts','summary-only'].includes(document.bookSource?.mode);
 const englishFirst=isBook&&chapters.some(c=>c.utterances.some(u=>u.textKind==='editorial-summary'));
 const bookOutline=guide?'<div class="toc book-guide" id="book-guide"><h2>日本語の補足解説</h2><p><strong>'+escape(guide.question)+'</strong></p><p>'+escape(guide.thesis)+'</p>'+(guide.overview?'<h3>3〜5分で分かるあらすじ</h3>'+guide.overview.split('\n').map(p=>'<p>'+escape(p)+'</p>').join(''):'')+'<h3>'+escape(guide.peopleHeading||'主要人物')+'</h3><ul>'+guide.people.map(x=>'<li><strong>'+escape(x.name)+'</strong> — '+escape(x.label)+'</li>').join('')+'</ul><h3>重要な論点</h3>'+guide.themes.map(x=>'<h4>'+escape(x.heading)+'</h4><p>'+escape(x.body)+'</p>').join('')+'<h3>全章の要点</h3><ol>'+guide.chapters.map(x=>'<li>'+(summaryMode?'<a href="#'+escape(x.id)+'">'+escape(x.title)+'</a>':'<strong>'+escape(x.title)+'</strong> — '+escape(x.note))+'</li>').join('')+'</ol><p><a href="'+escape(document.bookSource.dossierUrl)+'" target="_blank" rel="noopener noreferrer">作品全体の調査・出典（Book Discovery）</a></p></div>':'';
 const toc=chapters.map((c,i)=>'<li><a href="#'+escape(c.id)+'"><span class="toc-time">'+escape(c.timeRange.match(/\d{1,3}:\d{2}:\d{2}/)?.[0]||'')+'</span>'+(i+1)+'. '+escape(c.title.replace(/^\d+[.．]\s*/,''))+'</a></li>').join('\n');
 const body=chapters.map(c=>'<section class="sec" id="'+escape(c.id)+'">'+
 '<div class="sec-header"><p class="sec-time">'+escape(c.timeRange)+'</p><h2>'+escape(c.title)+'</h2>'+(englishFirst?'':'<p class="sec-sub">'+escape(c.summary)+'</p>')+'</div>'+
 c.utterances.map(u=>'<div class="utterance" id="'+escape(u.id)+'">'+
 '<p class="speaker-line"><span class="'+escape(u.speaker.className)+'">'+escape(u.speaker.name)+'</span>'+(isBook&&u.breakBefore?' · 場面転換':isExam||isBook?'':' · '+escape(u.time))+'</p>'+
 '<p class="en" lang="en">'+(isBook||document.provenance.coverage==='full'?escape(u.english):u.english)+'</p><p class="ja" lang="ja">'+(isBook||document.provenance.coverage==='full'?escape(u.japanese):u.japanese)+'</p>'+
 (u.annotations.length?'<p class="note">'+u.annotations.map(a=>'<span class="note-entry" data-note-id="'+escape(a.id)+'" data-note-kind="'+escape(a.kind)+'"'+(a.anchor?' data-note-anchor="'+escape(a.anchor)+'"':'')+'>'+(a.phrase?'<strong>'+escape(a.phrase)+'</strong>：':'')+escape(a.explanation)+'</span>').join('')+'</p>':'')+'</div>').join('\n')+
 '</section>').join('\n');
 const sources=document.sources.items.map(s=>'<li>'+escape(s.before)+'<a href="'+escape(s.url)+'" target="_blank" rel="noopener noreferrer">'+escape(s.label)+'</a>'+escape(s.after)+'</li>').join('\n');
 return '<header class="hero"><p class="hero-meta">'+escape(document.heroMeta)+'</p><h1>'+escape(document.title)+'</h1><p class="deck">'+escape(document.description)+'</p><dl class="meta-strip">'+facts+'</dl></header>\n'+
 '<nav class="toc" aria-label="チャプター目次"><h2>'+escape(document.toc.title)+'</h2><p class="toc-lead">'+escape(document.toc.description)+'</p><ol class="toc-list">'+toc+'</ol>'+(guide?'<p><a href="#book-guide">作品全体の解説・人物・章別読解案内へ</a></p>':'')+'</nav>\n'+
 (summaryMode&&!englishFirst?bookOutline+'\n'+body:body+'\n'+bookOutline)+'\n<footer class="sources"><h2>'+escape(document.sources.title)+'</h2><ol>'+sources+'</ol></footer>';
}

// New YouTube lessons may only originate from video-specific directly acquired YouTube streams.
// Existing first document was supplied by the user before this contract and is not proof of extraction.
const suppliedLegacy='slavoj-zizek-signs-from-the-future';
function sourceYouTubeId(raw){
 try{
  const u=new URL(raw),host=u.hostname.toLowerCase();
  let value=null;
  if(host==='youtu.be')value=u.pathname.split('/')[1];
  else if(['youtube.com','www.youtube.com','m.youtube.com'].includes(host))value=u.searchParams.get('v')||u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
  return value&&/^[A-Za-z0-9_-]{11}$/.test(value)?value:null;
 }catch{return null;}
}
function verifyDirectYoutubeCapture(id,document){
 const videoId=sourceYouTubeId(document.provenance?.sourceUrl||'');
 if(!videoId){
  if(document.youtubeCapture)fail(id,'youtubeCapture present without a valid YouTube source URL');
  return;
 }
 if(id===suppliedLegacy)return;
 const proof=document.youtubeCapture;
 // RapidAPI is a timestamped caption candidate, NOT independently authenticated
 // against the original video's own subtitle track. Full candidate coverage is
 // allowed only when every raw cue is preserved and all translations are present.
 if(proof?.provider==='rapidapi'&&proof?.transport==='rapidapi-caption-proxy'){
  if(proof.videoId!==videoId||proof.method!=='existing-caption-candidate'
    ||proof.language!=='en'||proof.originVerified!==false
    ||!text(proof.tool)||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(proof.capturedAt||'')
    ||!Number.isFinite(Date.parse(proof.capturedAt))
    ||!/^[0-9a-f]{64}$/.test(proof.sha256||''))
   fail(id,'RapidAPI source must be honestly labeled as an unverified candidate with real evidence');
  if(document.provenance.transcript!=='unverified'||document.provenance.rights!=='unverified')
   fail(id,'RapidAPI candidate origin and republication rights must remain unverified');
  if(document.provenance.coverage==='full'){
   if(!Number.isSafeInteger(proof.sourceCueCount)||proof.sourceCueCount<1
     ||(videoId==='4YSXNotY8QU'&&proof.sourceCueCount!==1533)
     ||document.provenance.translation!=='unverified')
    fail(id,'full candidate publication requires the exact source cue count and unreviewed translation status');
  }else if(document.provenance.coverage!=='excerpt')fail(id,'unsupported RapidAPI coverage');
  return;
 }
 if(!proof||proof.provider!=='youtube'||proof.videoId!==videoId)fail(id,'a new YouTube lesson requires documented source capture; third-party transcript mirrors are forbidden');
 if(!['youtube-captions','youtube-auto-captions','youtube-audio-asr'].includes(proof.method))fail(id,'capture method must be direct YouTube captions or audio-derived ASR');
 if(!text(proof.language)||!text(proof.tool)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(proof.capturedAt||'')||!Number.isFinite(Date.parse(proof.capturedAt)))fail(id,'capture language, tool and UTC timestamp required');
 if(!/^[0-9a-f]{64}$/.test(proof.sha256||''))fail(id,'capture must have actual SHA-256 digest of the YouTube-derived source file');
 if(!['youtube-direct','savetube-media-proxy'].includes(proof.transport))fail(id,'YouTube capture transport required: direct or SaveTube source-media proxy; third-party transcripts prohibited');
 if(proof.transport==='savetube-media-proxy'){
  if(proof.method!=='youtube-audio-asr')fail(id,'SaveTube may transport source media only; no third-party-prepared captions or transcript accepted');
  if(!/^[0-9a-f]{64}$/.test(proof.mediaSha256||''))fail(id,'SaveTube media transport requires an independently measured original-media SHA-256');
 }
}

export function verifyBookSource(id,document,chapters){
 const b=document.bookSource;
 if(document.format!=='洋書'){if(b)fail(id,'bookSource requires book format');return;}
 const summaryOnly=b?.mode==='summary-only';
 if(!b||document.provenance.transcript!=='not-applicable'||(summaryOnly?document.provenance.rights!=='original'||document.provenance.coverage!=='summary':!['public-domain','licensed'].includes(document.provenance.rights)||!['excerpt','full'].includes(document.provenance.coverage)))
  fail(id,'book source requires confirmed rights and explicit coverage');
 if(!text(b.edition)||!text(b.workId)||!text(b.checkedAt)||!text(b.rightsBasis)||!Array.isArray(b.rightsUrls)||!b.rightsUrls.length||b.rightsUrls.some(u=>!urlOk(u))||!urlOk(b.dossierUrl)||!text(b.dossierBlob)||!text(b.scope)||!text(b.territory))
  fail(id,'book edition, rights evidence, territory, dossier and scope required');
 if(document.youtubeCapture||document.facts.some(f=>f.label==='元動画'))fail(id,'printed source must not masquerade as video');
 if(!Number.isSafeInteger(b.sourceParagraphCount)||b.sourceParagraphCount<(summaryOnly?0:1)||!Number.isSafeInteger(b.sourceChapterCount)||b.sourceChapterCount<1||!/^[0-9a-f]{64}$/.test(b.sourceSha256||''))fail(id,'book source count and digest required');
 if(document.bookGuide)verifyBookGuide(document.bookGuide,b);
 if(summaryOnly){
  if(!text(document.bookGuide?.overview)||!Number.isSafeInteger(b.summarySectionCount)||b.summarySectionCount<1||b.sourceParagraphCount!==0||b.completedChapterIds?.length)fail(id,'summary-only requires editorial overview and zero original excerpts');
  if(document.chapterOrder.length!==b.summarySectionCount)fail(id,'summary-only section coverage mismatch');
  if(chapters&&(chapters.length!==b.summarySectionCount||chapters.some(c=>!text(c.summary)||!Array.isArray(c.utterances)||c.utterances.length!==0)))fail(id,'summary-only must not contain original excerpts');
 }
 if(b.mode==='summary-excerpts'){
  if(document.provenance.coverage!=='excerpt'||!text(document.bookGuide?.overview))fail(id,'summary book chapter coverage must be excerpt with overview');
  if(b.completedChapterIds?.length)fail(id,'summary mode cannot claim continuous chapters');
  if(chapters&&(chapters.length!==b.sourceChapterCount||chapters.some(c=>!text(c.summary)||c.utterances.length<1||c.utterances.length>3||c.utterances.some(u=>!text(u.sourceLocator)||u.english.split(/\s+/).length>60))))fail(id,'summary book chapter coverage or excerpt budget invalid');
 }
 if(!chapters)return;
 const units=chapters.flatMap(c=>c.utterances);
 if(units.length!==b.sourceParagraphCount||units.some((u,i)=>u.sourceParagraph!==i+1))fail(id,'book paragraphs omitted, duplicated or reordered');
 if(document.provenance.coverage==='full'&&chapters.length!==b.sourceChapterCount)fail(id,'full book chapter coverage incomplete');
 const digest=createHash('sha256').update(JSON.stringify(units.map(u=>u.english))).digest('hex');
 if(digest!==b.sourceSha256)fail(id,'book source paragraph text changed');
}
function verifyDocument(id,document){
 if(!document||typeof document!=='object')fail(id,'document.json is not an object');
 for(const k of ['title','heroMeta','description'])if(!text(document[k]))fail(id,'missing '+k);
 if(!Array.isArray(document.chapterOrder)||!document.chapterOrder.length||new Set(document.chapterOrder).size!==document.chapterOrder.length)fail(id,'chapterOrder missing or duplicate');
 if(!Array.isArray(document.facts)||!document.facts.length)fail(id,'missing metadata facts');
 for(const f of document.facts)if(!text(f.label)||!text(f.value)||(f.url&&!urlOk(f.url)))fail(id,'invalid metadata fact');
 if(!document.toc||!text(document.toc.title)||!text(document.toc.description))fail(id,'invalid toc');
 if(!document.sources||!text(document.sources.title)||!Array.isArray(document.sources.items)||!document.sources.items.length)fail(id,'invalid sources');
 for(const item of document.sources.items)if(typeof item.before!=='string'||typeof item.after!=='string'||!text(item.label)||!urlOk(item.url))fail(id,'invalid source item');
 if(!genreSet.has(document.genre)||!text(document.format))fail(id,'genre and format are mandatory');
 if(!document.provenance||!urlOk(document.provenance.sourceUrl)||!text(document.provenance.basis))fail(id,'provenance required');
 if(!['full','excerpt','summary','unverified'].includes(document.provenance.coverage)||
  !['verified','unverified','not-applicable'].includes(document.provenance.transcript)||
  !['verified','unverified'].includes(document.provenance.translation)||
  !['original','licensed','public-domain','unverified'].includes(document.provenance.rights))fail(id,'invalid provenance status');
 if(!Array.isArray(document.people)||!Array.isArray(document.topics))fail(id,'people and topics must be arrays');
 // Content publication is controlled by presence in the repository, never an editorial status flag.
 verifyDirectYoutubeCapture(id,document);
 verifyBookSource(id,document);
 for(const key of ['status','draft','published','retired','chapterMetadata'])if(Object.hasOwn(document,key))fail(id,'unsupported legacy field '+key);
}
function verifyChapter(id,chapter,seen,full=false,isBook=false,summaryOnly=false){
 const at=id+'/'+chapter?.id;
 if(!chapter||!chapterId.test(chapter.id))fail(id,'chapter id invalid');
 for(const field of ['title','timeRange','summary'])if(!text(chapter[field]))fail(at,'missing '+field);
 if(!Array.isArray(chapter.genres)||!chapter.genres.length||chapter.genres.some(g=>!genreSet.has(g)))fail(at,'invalid genres');
 if(!Array.isArray(chapter.topics)||!chapter.topics.length||chapter.topics.some(t=>!slug.test(t.id)||!text(t.name)))fail(at,'missing/invalid topics');
 if(!Array.isArray(chapter.utterances)||(!summaryOnly&&!chapter.utterances.length))fail(at,'missing utterances');
 let last=-1;const noteIds=new Set();
 for(const u of chapter.utterances){
  if(!utteranceId.test(u.id)||!u.id.startsWith(chapter.id+'-')||seen.has(u.id))fail(at,'duplicate/invalid fixed utterance id '+u.id);
  seen.add(u.id);
  if(!u.speaker||!text(u.speaker.name)||!text(u.speaker.className))fail(u.id,'speaker required');
  if(isBook){if(u.time!==undefined)fail(u.id,'book paragraphs must not have artificial timestamps');}
  else{if(!timePattern.test(u.time)||seconds(u.time)<last)fail(u.id,'missing or nonmonotonic timestamp');last=seconds(u.time);}
  if(!text(u.english)||!text(u.japanese))fail(u.id,'source English and Japanese are required');
  if(!Array.isArray(u.annotations)||(!full&&!u.annotations.length))fail(u.id,'missing notes');
  if(full){
   if(!Array.isArray(u.sourceCues)||!u.sourceCues.length)fail(u.id,'full transcript passage must retain its original cues');
   if(u.sourceCues.some(c=>!Number.isSafeInteger(c.index)||c.index<0||!text(c.text)||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.end<=c.start))fail(u.id,'malformed source cue');
   const original=load('<p>'+u.sourceCues.map(cueText).join(' ')+'</p>')('p').text().replace(/\s+/g,' ').trim();
   const displayed=u.english.replace(/\s+/g,' ').trim();
   const lex=s=>(s.toLocaleLowerCase().replace(/[’‘]/g,"'").match(/[a-z0-9]+/g)||[]).join(' ');
   if(lex(original)!==lex(displayed))fail(u.id,'NO OMISSION: source words were removed, added or reordered by punctuation editing');
   if(u.englishRaw&&u.englishRaw.replace(/\s+/g,' ').trim()!==original)fail(u.id,'original raw English must stay traceable');
   if(u.japanese.length<Math.max(4,Math.floor(u.english.length*0.30)))
    fail(u.id,'NO OMISSION: Japanese translation suspiciously short for the English source');
  }
  const sourceEnglish=(isBook?u.english:load('<p>'+u.english+'</p>')('p').text()).toLocaleLowerCase();
  for(const a of u.annotations){
   if(!text(a.id)||!a.id.startsWith(u.id+'-note-')||noteIds.has(a.id)||typeof a.phrase!=='string'||!text(a.explanation)||!['language','context'].includes(a.kind))fail(u.id,'invalid note id, phrase, kind or explanation');
   noteIds.add(a.id);
   if(a.anchor!==undefined&&(!text(a.anchor)||!sourceEnglish.includes(a.anchor.toLocaleLowerCase())))
    fail(a.id,'annotation anchor must match source English exactly');
   // The reader requires a four-character literal range. Very short replies
   // must carry an explicit source anchor (e.g. the complete quoted reply).
   if(isBook&&(a.anchor??a.phrase).trim().length<4)fail(a.id,'short annotation needs an explicit literal source anchor of at least four characters');
   // The imported first article includes historic pattern-based labels. New articles quote exact English.
   if(id!=='slavoj-zizek-signs-from-the-future'&&(!a.phrase||!sourceEnglish.includes(a.phrase.toLocaleLowerCase())))fail(a.id,'annotation must match source English');
  }
 }
}
// Authored summaries are a separate layer, never counted as source quotations.
export function attachEnglishBookSummary(id,document,chapters,summary){
 const failSummary=reason=>fail(id,'English book summary: '+reason);
 if(summary?.kind!=='original-english-summary'||!Array.isArray(summary.sections))failSummary('missing original English summary');
 if(summary.sections.length!==chapters.length||summary.sections.some((section,i)=>section.chapterId!==chapters[i].id))failSummary('one ordered English summary per chapter is required');
 const seen=new Set();
 return chapters.map((chapter,i)=>{
  const section=summary.sections[i];
  if(section.sourceParagraph!==undefined||section.sourceLocator!==undefined)failSummary('editorial English must not be attributed to the original');
  if(section.paragraphs!==undefined&&(!Array.isArray(section.paragraphs)||!section.paragraphs.length||section.english!==undefined||section.japanese!==undefined||section.annotations!==undefined))failSummary('use either a single summary or an ordered paragraph array');
  const paragraphs=section.paragraphs??[section];
  const units=paragraphs.map((p,j)=>{
   const uid=chapter.id+'-summary-'+(j+1);
   if(!text(p.english)||p.english.split(/\s+/).length<25||/[\u3040-\u30ff\u3400-\u9fff]/u.test(p.english)||!text(p.japanese)||!/[\u3040-\u30ff\u3400-\u9fff]/u.test(p.japanese))failSummary('English prose and Japanese translation required for '+uid);
   if(!Array.isArray(p.annotations)||p.annotations.filter(a=>a.kind==='language').length<2||!p.annotations.some(a=>a.kind==='context')||p.annotations.some(a=>!text(a.explanation)||!/[\u3040-\u30ff\u3400-\u9fff]/u.test(a.explanation)))failSummary('Japanese inline notes required for '+uid);
   if(p.sourceParagraph!==undefined||p.sourceLocator!==undefined)failSummary('editorial English must not be attributed to the original');
   return {id:uid,textKind:'editorial-summary',speaker:{name:'English summary / 編集部による英文要約',className:'speaker-author'},english:p.english,japanese:p.japanese,annotations:p.annotations.map((a,k)=>({id:uid+'-note-'+(k+1),phrase:a.phrase,kind:a.kind,explanation:a.explanation}))};
  });
  const combined={...chapter,utterances:[...units,...chapter.utterances.map(u=>({...u,textKind:'source-excerpt'}))]};
  verifyChapter(id,combined,seen,false,true,false);
  return combined;
 });
}
export async function loadStructuredDocuments(){
 const all=await readdir(CONTENT_DIR,{withFileTypes:true});
 const loose=all.filter(e=>e.isFile()&&/\.(?:html|meta\.json|annotations\.json)$/.test(e.name));
 if(loose.length)fail(CONTENT_DIR,'legacy files in active content directory: '+loose.map(e=>e.name).join(', '));
 const ids=all.filter(e=>e.isDirectory()).map(e=>e.name).sort();
 if(!ids.length)fail(CONTENT_DIR,'no document directories');
 return Promise.all(ids.map(async id=>{
  if(!slug.test(id))fail(id,'invalid document slug');
  const base=join(CONTENT_DIR,id);
  const document=JSON.parse(await readFile(join(base,'document.json'),'utf8'));
  verifyDocument(id,document);
  const existing=(await readdir(join(base,'chapters'))).filter(p=>p.endsWith('.json')).sort();
  const expected=document.chapterOrder.map(s=>s+'.json').sort();
  if(JSON.stringify(existing)!==JSON.stringify(expected))fail(id,'chapter files and chapterOrder mismatch');
  const seen=new Set();
  const chapters=[];
  for(const anchor of document.chapterOrder){
   if(!chapterId.test(anchor))fail(id,'invalid chapter id '+anchor);
   const chapter=JSON.parse(await readFile(join(base,'chapters',anchor+'.json'),'utf8'));
   if(chapter.id!==anchor)fail(id,'chapter filename and id mismatch: '+anchor);
   verifyChapter(id,chapter,seen,document.provenance.coverage==='full'&&document.format!=='洋書',document.format==='洋書',document.bookSource?.mode==='summary-only');
   chapters.push(chapter);
  }
  verifyBookSource(id,document,chapters);
  if(document.provenance.coverage==='full'&&document.format!=='洋書'){
   const cues=chapters.flatMap(c=>c.utterances.flatMap(u=>u.sourceCues));
   const expected=document.youtubeCapture?.sourceCueCount;
   const coverageError=sourceCueCoverageError(cues,expected);
   if(coverageError)fail(id,'NO OMISSION: '+coverageError);
   if(cues[0].start>10||(id==='slavoj-zizek-how-to-become-free'&&cues.at(-1).end<5710))
    fail(id,'NO OMISSION: full candidate start/end time coverage incomplete');
  }
  const readingChapters=document.format==='洋書'?attachEnglishBookSummary(id,document,chapters,JSON.parse(await readFile(join(base,'english-summary.json'),'utf8'))):chapters;
  const bodyHtml=renderDocument(document,readingChapters);
  return {id,document,chapters:readingChapters,bodyHtml};
 }));
}

