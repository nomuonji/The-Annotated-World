import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {load} from 'cheerio';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const URL='https://www.gutenberg.org/cache/epub/64317/pg64317-images.html';
const roman=['I','II','III','IV','V','VI','VII','VIII','IX'];
// Only collapse typographic whitespace. Never ignore words, punctuation,
// case, spelling or source paragraph boundaries to make a comparison pass.
export const normalize=s=>s.normalize('NFC').replace(/[\s\u200a\u202f]+/gu,' ').trim();
const digest=s=>createHash('sha256').update(s).digest('hex');

export function extractGatsby(html){
 const $=load(html);
 const chapters=[];
 let current=null,pendingBreak=false;
 for(const el of $('h2,p,hr').toArray()){
  const node=$(el),tag=el.name;
  const value=normalize(node.text());
  if(tag==='h2'){
   if(roman.includes(value)){
    if(value!==roman[chapters.length])throw Error('Unexpected chapter heading: '+value);
    current={id:'ch'+(chapters.length+1),paragraphs:[],breaks:[]};
    chapters.push(current);pendingBreak=false;
   }else{current=null;pendingBreak=false;}
   continue;
  }
  if(!current)continue;
  if(tag==='hr'||/^(?:\*\s*){3,}$/.test(value)){pendingBreak=true;continue;}
  if(!value)continue;
  // A chapter may contain a verse block. Fail closed rather than omit text.
  if(node.find('br').length){const clone=node.clone();clone.find('br').replaceWith(' ');current.paragraphs.push(normalize(clone.text()));}
  else current.paragraphs.push(value);
  if(pendingBreak){current.breaks.push(current.paragraphs.length);pendingBreak=false;}
 }
 if(chapters.length!==9||chapters.some(c=>!c.paragraphs.length))throw Error('Could not identify all nine source chapters');
 return chapters;
}
// Reader units may subdivide long original paragraphs for bilingual study.
// Compare exact continuous text, while requiring original scene-break offsets.
// Paragraph boundaries are independently mapped, not mistaken for reader units.
function offsets(parts){
 let pos=0;
 return parts.map((part,i)=>{const start=pos;pos+=part.length+(i===parts.length-1?0:1);return start;});
}
function differenceWindows(expected,actual){
 const a=expected.split(' '),b=actual.split(' '),out=[];
 let i=0,j=0;
 while(i<a.length&&j<b.length){
  if(a[i]===b[j]){i++;j++;continue;}
  // Find the nearest matching eight-token window to resynchronize diagnostics.
  // This never relaxes the exact equality required for a passing comparison.
  let best=null;
  for(let da=0;da<=40;da++)for(let db=0;db<=40;db++){
   if(da+db===0||i+da+8>a.length||j+db+8>b.length)continue;
   if(best&&da+db>=best.da+best.db)continue;
   if(a.slice(i+da,i+da+8).every((word,k)=>word===b[j+db+k]))best={da,db};
  }
  const da=best?.da??Math.min(8,a.length-i),db=best?.db??Math.min(8,b.length-j);
  out.push({sourceToken:i+1,readerToken:j+1,before:a.slice(Math.max(0,i-6),i).join(' '),expected:a.slice(i,i+da).join(' '),actual:b.slice(j,j+db).join(' '),after:a.slice(i+da,i+da+8).join(' ')});
  i+=da;j+=db;
  if(out.length>=40)break;
 }
 if(out.length<40&&(i<a.length||j<b.length))out.push({sourceToken:i+1,readerToken:j+1,before:a.slice(Math.max(0,i-6),i).join(' '),expected:a.slice(i,i+40).join(' '),actual:b.slice(j,j+40).join(' '),remainingSource:a.length-i,remainingReader:b.length-j});
 return out;
}
export function compareChapter(source,local,{complete=false}={}){
 const expected=source.paragraphs.map(normalize),actual=local.utterances.map(u=>normalize(u.english));
 const sourceText=expected.join(' '),localText=actual.join(' ');
 const sourceOffsets=offsets(expected),localOffsets=offsets(actual);
 const textMatches=actual.every(Boolean)&&(complete?sourceText===localText:(sourceText===localText||sourceText.startsWith(localText+' ')));
 const comparedSource=complete?sourceText:sourceText.slice(0,localText.length);
 const sourceBreakOffsets=source.breaks.map(n=>sourceOffsets[n-1]).filter(n=>n<localText.length);
 const actualBreakOffsets=local.utterances.flatMap((u,i)=>u.breakBefore?[localOffsets[i]]:[]);
 const breaksMatch=JSON.stringify(sourceBreakOffsets)===JSON.stringify(actualBreakOffsets);
 // Exact source boundaries must be preserved as reader-unit boundaries.
 // Extra reader subdivisions are permitted, but original boundaries cannot disappear.
 const localStarts=new Set(localOffsets);
 const missingParagraphBoundaries=sourceOffsets.filter(n=>n<localText.length&&!localStarts.has(n));
 const mismatch=textMatches?[]:differenceWindows(comparedSource,localText);
 return {chapter:source.id,sourceCount:expected.length,localCount:actual.length,complete,
  sourceDigest:digest(sourceText),localDigest:digest(localText),textMatches,breaksMatch,
  mismatchCount:mismatch.length,mismatches:mismatch,sourceBreakOffsets,actualBreakOffsets,
  missingParagraphBoundaryCount:missingParagraphBoundaries.length,missingParagraphBoundaries:missingParagraphBoundaries.slice(0,30),
  passed:textMatches&&breaksMatch&&missingParagraphBoundaries.length===0};
}
export function compareSelectedExcerpts(source,local){
 const sourceText=source.paragraphs.map(normalize).join(' ');
 let cursor=0;
 const excerpts=local.utterances.map(u=>{
  const passage=normalize(u.english),index=passage?sourceText.indexOf(passage,cursor):-1;
  if(index>=0)cursor=index+passage.length;
  return {id:u.id,sourceOffset:index,passed:index>=0};
 });
 return {chapter:source.id,mode:'summary-excerpts',sourceCount:source.paragraphs.length,localCount:excerpts.length,excerpts,passed:excerpts.length>0&&excerpts.every(x=>x.passed)};
}
async function main(){
 const root='src/content/documents/fitzgerald-great-gatsby';
 const doc=JSON.parse(await readFile(root+'/document.json','utf8'));
 const input=process.argv[2];
 let html;
 if(input)html=await readFile(input,'utf8');
 else {
  const response=await fetch(URL,{signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('Source acquisition failed: HTTP '+response.status);
  html=await response.text();
 }
 const chapters=extractGatsby(html);
 const results=[];
 for(const id of doc.chapterOrder){
  const local=JSON.parse(await readFile(root+'/chapters/'+id+'.json','utf8'));
  const source=chapters.find(c=>c.id===id);
  if(!source)throw Error('Unknown local chapter '+id);
  const complete=doc.provenance.coverage==='full'||(doc.bookSource.completedChapterIds??['ch1']).includes(id);
  results.push(doc.bookSource.mode==='summary-excerpts'?compareSelectedExcerpts(source,local):compareChapter(source,local,{complete}));
 }
 const report={source:URL,sourceHtmlSha256:digest(html),checkedAt:new Date().toISOString(),chapterCounts:chapters.map(c=>({id:c.id,paragraphs:c.paragraphs.length})),results};
 await mkdir('world-audit',{recursive:true});
 await writeFile('world-audit/book-source-collation.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));
 if(!results.every(r=>r.passed))process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=2;});
