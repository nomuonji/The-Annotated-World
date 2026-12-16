import {readFile} from 'node:fs/promises';
import {projectBookGuide} from '../src/lib/book-guide.mjs';
const [path,blob,people='',themes='']=process.argv.slice(2);
if(!path||!blob)throw Error('Usage: node scripts/project-book-guide.mjs dossier.json blob-sha people-id,... section-id,...');
const guide=projectBookGuide(JSON.parse(await readFile(path,'utf8')),blob,{peopleIds:people.split(',').filter(Boolean),themeIds:themes.split(',').filter(Boolean)});
console.log(JSON.stringify(guide,null,2));
