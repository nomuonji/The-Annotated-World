import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {load} from 'cheerio';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const URL='https://www.gutenberg.org/cache/epub/64317/pg64317-images.html';
const roman=['I','II','III','IV','V','VI','VII','VIII','IX'];
// Only collapse typographic whitespace. Never ignore words, punctuation,
// case, spelling or paragraph boundaries to make a comparison pass.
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
export function compareChapter(source,local,{complete=false}={}){
 const expected=source.paragraphs,actual=local.utterances.map(u=>normalize(u.english));
 const mismatch=[];
 for(let i=0;i<Math.min(expected.length,actual.length);i++){
  if(expected[i]!==actual[i]){
   let at=0;while(at<Math.min(expected[i].length,actual[i].length)&&expected[i][at]===actual[i][at])at++;
   mismatch.push({paragraph:i+1,offset:at,expected:expected[i].slice(Math.max(0,at-25),at+75),actual:actual[i].slice(Math.max(0,at-25),at+75)});
  }
 }
 const sourceBreaks=source.breaks.filter(n=>n<=actual.length);
 const actualBreaks=local.utterances.flatMap((u,i)=>u.breakBefore?[i+1]:[]);
 return {chapter:source.id,sourceCount:expected.length,localCount:actual.length,complete,sourceDigest:digest(JSON.stringify(expected)),localDigest:digest(JSON.stringify(actual)),mismatchCount:mismatch.length,mismatches:mismatch.slice(0,15),sourceBreaks,actualBreaks,passed:mismatch.length===0&&actual.length<=expected.length&&(!complete||actual.length===expected.length)&&JSON.stringify(sourceBreaks)===JSON.stringify(actualBreaks)};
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
  const complete=doc.provenance.coverage==='full'||id==='ch1';
  results.push(compareChapter(source,local,{complete}));
 }
 const report={source:URL,sourceHtmlSha256:digest(html),checkedAt:new Date().toISOString(),chapterCounts:chapters.map(c=>({id:c.id,paragraphs:c.paragraphs.length})),results};
 await mkdir('world-audit',{recursive:true});
 await writeFile('world-audit/book-source-collation.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));
 if(!results.every(r=>r.passed))process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.message);process.exitCode=2;});
