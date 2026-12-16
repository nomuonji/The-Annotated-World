import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadStructuredDocuments} from '../src/lib/document-source.mjs';
const root=join(process.cwd(),'src/content/documents');
export const policy=JSON.parse(await readFile(new URL('../docs/book-quality/policy.json',import.meta.url),'utf8'));
const words=s=>(s.match(/[A-Za-z0-9]+(?:[’'-][A-Za-z0-9]+)*/g)||[]).length;
const nonempty=s=>typeof s==='string'&&s.trim().length>0;
const gitBlob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
export const fingerprint=files=>createHash('sha256').update(JSON.stringify(Object.entries(files).sort(([a],[b])=>a<b?-1:a>b?1:0))).digest('hex');
export function assessBook({id,document,chapters,files,review},p=policy){
 const units=chapters.flatMap(c=>c.utterances.filter(u=>u.textKind==='editorial-summary'));
 const count=units.reduce((n,u)=>n+words(u.english),0);
 const errors=[];
 if(count<p.minimumWords)errors.push('authored English '+count+' words; minimum '+p.minimumWords+' (source quotations excluded)');
 for(const c of chapters){
  const items=c.utterances.filter(u=>u.textKind==='editorial-summary');
  if(!items.length||items.reduce((n,u)=>n+words(u.english),0)<45)errors.push(c.id+': insufficient substantive English');
  if(items.some(u=>words(u.english)>150))errors.push(c.id+': split long English into readable annotated paragraphs');
 }
 const normalized=units.map(u=>u.english.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim());
 if(new Set(normalized).size!==normalized.length)errors.push('duplicate summary paragraphs');
 const digest=fingerprint(files);
 const old=p.legacyRework[id];
 const unchanged=old&&fingerprint(old)===digest;
 if(!review||review.policy!==p.version||review.fingerprint!==digest||review.dossierBlob!==document.bookSource.dossierBlob)errors.push('missing or stale content-bound editorial review');
 else{
  if(!nonempty(review.reviewedAt)||!Number.isFinite(Date.parse(review.reviewedAt))||!nonempty(review.reviewer)||!['self-review','independent-review'].includes(review.method))errors.push('invalid review provenance');
  if(!Array.isArray(review.blockingIssues)||review.blockingIssues.length!==0)errors.push('unresolved editorial blockers');
  if(!Array.isArray(review.limitations)||!review.limitations.length||review.limitations.some(x=>!nonempty(x)))errors.push('review must disclose source and review limits');
  let total=0;
  const sources=new Set(document.bookGuide?.sources?.map(s=>s.id)||[]);
  const chaptersById=new Map(chapters.map(c=>[c.id,c]));
  for(const [axis,{max,min}] of Object.entries(p.axes)){
   const a=review.axes?.[axis];
   if(!a||!Number.isInteger(a.score)||a.score<0||a.score>max){errors.push(axis+': missing or invalid score');continue;}
   total+=a.score;
   if(a.score<min)errors.push(axis+': below floor '+min);
   if(!nonempty(a.rationale)||a.rationale.trim().length<30||!Array.isArray(a.evidence)||!a.evidence.length)errors.push(axis+': concrete review evidence required');
   else for(const e of a.evidence){
    const c=chaptersById.get(e.chapterId);
    if(!c||!nonempty(e.excerpt)||!c.utterances.some(u=>u.textKind==='editorial-summary'&&u.english.includes(e.excerpt))||!nonempty(e.observation))errors.push(axis+': evidence must identify a real English passage and concrete observation');
    if((axis==='understanding'||axis==='accuracyRights')&&(!Array.isArray(e.sourceIds)||!e.sourceIds.length||e.sourceIds.some(id=>!sources.has(id))))errors.push(axis+': evidence must reference known dossier sources');
   }
  }
  if(total<p.minimumTotal)errors.push('editorial score '+total+' below '+p.minimumTotal);
 }
 return {id,words:count,fingerprint:digest,status:errors.length?(unchanged?'rework-required':'blocked'):'pass',errors};
}
async function main(){
 const docs=await loadStructuredDocuments();const results=[];
 for(const {id,document,chapters} of docs.filter(d=>d.document.format==='洋書')){
  const base=join(root,id),files={};
  for(const path of ['document.json','english-summary.json',...document.chapterOrder.map(x=>'chapters/'+x+'.json')])files[path]=gitBlob(await readFile(join(base,path)));
  let review=null;
  try{review=JSON.parse(await readFile(join(process.cwd(),'docs/book-quality/reviews',id+'.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  results.push(assessBook({id,document,chapters,files,review}));
 }
 console.log(JSON.stringify({policy:policy.version,passed:results.filter(r=>r.status==='pass').length,rework:results.filter(r=>r.status==='rework-required').length,blocked:results.filter(r=>r.status==='blocked').length,results},null,2));
 if(results.some(r=>r.status==='blocked'||(process.argv.includes('--strict')&&r.status==='rework-required')))process.exitCode=1;
}
if(process.argv[1]===fileURLToPath(import.meta.url))await main();
