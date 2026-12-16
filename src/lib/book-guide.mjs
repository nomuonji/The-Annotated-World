const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const validUrl=v=>typeof v==='string'&&/^https:\/\/[^\s<>"']+$/.test(v);
const unique=a=>new Set(a).size===a.length;
export function projectBookGuide(dossier,blob,{peopleIds=[],themeIds=[]}={}){
 if(!dossier||!['published','accepted'].includes(dossier.status)||!nonempty(dossier.slug))throw Error('Published dossier required');
 const pick=(rows,ids,fields)=>ids.map(id=>{
  const row=rows.find(x=>x.id===id);
  if(!row)throw Error('Unknown selected dossier ID: '+id);
  return Object.fromEntries(fields.map(k=>[k,row[k]]));
 });
 const guide={workId:dossier.slug,dossierBlob:blob,question:dossier.question,thesis:dossier.thesis,
  people:pick(dossier.concepts,peopleIds,['id','name','label','refs']),
  themes:pick(dossier.sections,themeIds,['id','heading','body','refs']),
  chapters:dossier.chapterCoverage.map((x,i)=>({id:'ch'+(i+1),title:x.title,note:x.note,refs:x.refs})),
  sources:dossier.sources.map(({id,title,url})=>({id,title,url}))};
 verifyBookGuide(guide,{workId:dossier.slug,dossierBlob:blob,sourceChapterCount:guide.chapters.length});
 return guide;
}
export function verifyBookGuide(g,b){
 if(!g||g.workId!==b.workId||g.dossierBlob!==b.dossierBlob||!/^[a-f0-9]{40}$/.test(g.dossierBlob||''))throw Error('book guide identity/blob mismatch');
 if(!nonempty(g.question)||!nonempty(g.thesis))throw Error('book guide missing overview');
 for(const k of ['people','themes','chapters','sources'])if(!Array.isArray(g[k])||!unique(g[k].map(x=>x.id)))throw Error('book guide missing or duplicate '+k);
 if(g.chapters.length!==(b.mode==='summary-only'?b.summarySectionCount:b.sourceChapterCount)||g.chapters.some((x,i)=>x.id!=='ch'+(i+1)))throw Error('book guide chapter outline mismatch');
 if(g.sources.some(x=>!nonempty(x.id)||!nonempty(x.title)||!validUrl(x.url)))throw Error('book guide source invalid');
 const ids=new Set(g.sources.map(x=>x.id));
 for(const [rows,fields] of [[g.people,['name','label']],[g.themes,['heading','body']],[g.chapters,['title','note']]]){
  for(const row of rows)if(!nonempty(row.id)||fields.some(k=>!nonempty(row[k]))||!Array.isArray(row.refs)||!row.refs.length||row.refs.some(ref=>!ids.has(ref)))throw Error('book guide unresolved reference: '+row.id);
 }
}
