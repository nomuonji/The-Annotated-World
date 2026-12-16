import test from 'node:test';
import assert from 'node:assert/strict';
import {assessBook,fingerprint,policy} from './verify-book-quality.mjs';
// Synthetic fixture tests the gate, NOT the quality of a real work.
const fixture=()=>{
 const english="The narrator returns to a town that he remembers from childhood. His memories are selective, and the people who still live there describe events differently. The contrast between recollection and testimony raises a question about the reliability of personal memory. The final scene leaves that question open instead of resolving the disagreement.";
 const files={'document.json':'a','english-summary.json':'b'};
 const document={bookSource:{dossierBlob:'fixture'},bookGuide:{sources:[{id:'source'}]}};
 const chapters=[{id:'ch1',utterances:[{textKind:'editorial-summary',english}]}];
 const axes=Object.fromEntries(Object.entries(policy.axes).map(([k,v])=>[k,{score:v.max,rationale:'Synthetic evidence for exercising the editorial review schema only.',evidence:[{chapterId:'ch1',excerpt:'The narrator returns',observation:'Evidence location in synthetic fixture.',sourceIds:['source']}]}]));
 const review={policy:policy.version,fingerprint:fingerprint(files),dossierBlob:'fixture',reviewedAt:'2026-12-17',reviewer:'fixture',method:'self-review',blockingIssues:[],limitations:['Synthetic test only.'],axes};
 return {id:'fixture',document,chapters,files,review};
};
const small={...policy,minimumWords:45,legacyRework:{}};
test('new work below 600 words is blocked even with perfect self score',()=>{
 const f=fixture();const r=assessBook(f);assert.equal(r.status,'blocked');assert.ok(r.errors.some(x=>x.includes('minimum 600')));
});
test('unchanged old content is rework-required, never pass; edits cannot inherit exception',()=>{
 const f=fixture();const p={...policy,legacyRework:{fixture:{...f.files}}};
 assert.equal(assessBook({...f,review:null},p).status,'rework-required');
 f.files['english-summary.json']='edited';assert.equal(assessBook(f,p).status,'blocked');
});
test('review is tied to exact content, source and each minimum score',()=>{
 const f=fixture();assert.equal(assessBook(f,small).status,'pass');
 for(const change of [x=>x.files['document.json']='changed',x=>x.review.dossierBlob='wrong',x=>x.review.axes.english.score=19,x=>x.review.axes.understanding.evidence[0].excerpt='invented text',x=>x.review.axes.accuracyRights.evidence[0].sourceIds=['unknown'],x=>x.review.blockingIssues=['unresolved error'],x=>x.review.axes.understanding.rationale='good']){
  const bad=structuredClone(f);change(bad);assert.equal(assessBook(bad,small).status,'blocked');
 }
});
test('word floor excludes quotations and duplicate paragraphs cannot satisfy quality',()=>{
 const f=fixture();f.chapters[0].utterances.push({textKind:'source-excerpt',english:'quoted '.repeat(900)});assert.equal(assessBook(f).status,'blocked');
 f.chapters[0].utterances.push(structuredClone(f.chapters[0].utterances[0]));assert.ok(assessBook(f,small).errors.includes('duplicate summary paragraphs'));
});
test('total threshold and paragraph length cannot be bypassed by valid per-axis minimums',()=>{
 const f=fixture();for(const [k,v] of Object.entries(policy.axes))f.review.axes[k].score=v.min;assert.ok(assessBook(f,small).errors.some(x=>x.includes('editorial score')));
 f.chapters[0].utterances[0].english+=' extended'.repeat(150);assert.ok(assessBook(f,small).errors.some(x=>x.includes('split long English')));
});
