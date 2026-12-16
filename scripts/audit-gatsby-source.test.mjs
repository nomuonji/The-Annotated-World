import test from 'node:test';
import assert from 'node:assert/strict';
import {extractGatsby,compareChapter,compareSelectedExcerpts} from './audit-gatsby-source.mjs';
const headings=['I','II','III','IV','V','VI','VII','VIII','IX'];
const fixture='<h2>Table of Contents</h2><p>Not the story.</p>'+headings.map((h,i)=>'<h2>'+h+'</h2><p>First '+(i+1)+'.</p><hr><p>Second '+(i+1)+'.</p>').join('')+'<h2>License</h2><p>Not the story either.</p>';
const chapters=extractGatsby(fixture);
const source=chapters[0];
const local={utterances:[{english:'First 1.'},{english:'Second 1.',breakBefore:true}]};
test('isolates nine chapters and scene breaks from front/back matter',()=>{assert.equal(chapters.length,9);assert.deepEqual(source.paragraphs,['First 1.','Second 1.']);assert.deepEqual(source.breaks,[2]);assert.equal(compareChapter(source,local,{complete:true}).passed,true)});
test('detects omission even at the end of a completed chapter',()=>assert.equal(compareChapter(source,{utterances:local.utterances.slice(0,1)},{complete:true}).passed,false));
test('detects wording changes, swapped paragraphs and missing scene breaks',()=>{for(const utterances of [[{english:'First 2.'},local.utterances[1]],[...local.utterances].reverse(),[{english:'First 1.'},{english:'Second 1.'}]])assert.equal(compareChapter(source,{utterances},{complete:true}).passed,false)});
test('allows only honest prefix coverage and whitespace normalization',()=>{assert.equal(compareChapter(source,{utterances:[{english:'First\u00a0 1.'}]},{complete:false}).passed,true);assert.equal(compareChapter(source,{utterances:[{english:'First 1!'}]},{complete:false}).passed,false)});
test('rejects wrong or incomplete source structure',()=>assert.throws(()=>extractGatsby(fixture.replace('<h2>II</h2>','<h2>III</h2>')),/Unexpected chapter heading/));

test('permits subdivisions without dropping source paragraph boundaries',()=>{
 const source={id:'ch1',paragraphs:['One two three four.','Five six.'],breaks:[2]};
 const local={utterances:[{english:'One two'},{english:'three four.'},{english:'Five six.',breakBefore:true}]};
 assert.equal(compareChapter(source,local,{complete:true}).passed,true);
 const merged={utterances:[{english:'One two three four. Five six.'}]};
 assert.equal(compareChapter(source,merged,{complete:true}).passed,false);
});
test('does not disguise omissions, duplicate text or punctuation changes as segmentation',()=>{
 const source={id:'ch1',paragraphs:['One two three four.','Five six.'],breaks:[2]};
 for(const english of ['One three four.','One two two three four.','One two three four!']){
  const result=compareChapter(source,{utterances:[{english},{english:'Five six.',breakBefore:true}]},{complete:true});
  assert.equal(result.textMatches,false);
  assert.equal(result.passed,false);
  assert.ok(result.mismatchCount>0);
 }
});

test('selected passages allow gaps but reject changes, wrong chapters, duplicates and reversal',()=>{
 const s={id:'ch1',paragraphs:['First exact words.','Unselected text.','Last exact words.'],breaks:[]};
 const check=utterances=>compareSelectedExcerpts(s,{utterances:utterances.map(english=>({english}))}).passed;
 assert.equal(check(['First exact words.','Last exact words.']),true);
 for(const u of [['First altered words.'],['Last exact words.','First exact words.'],['First exact words.','First exact words.'],['From another chapter.'],[]])assert.equal(check(u),false);
});
