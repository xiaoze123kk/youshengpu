import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {importer,exporter} from '@coderline/alphatab';

const output=process.argv[2]||'D:/有声谱/artifacts/b2-reader/samples';
await mkdir(output,{recursive:true});
// Original deterministic melody: no external tune or source sample is duplicated.
const bars=Array.from({length:201},(_,i)=>Array.from({length:8},(_,n)=>`${[0,2,3,5,7][(i+n)%5]}.${1+(i+n)%6}.8`).join(' '));
const original=importer.ScoreLoader.loadAlphaTex(String.raw`\title "B2 original synthetic 201 bars" \artist "Project validation fixture" \tempo 100 \instrument 25 . `+bars.join(' | '));
assert.equal(original.masterBars.length,201);
const generated=path.join(output,'original-synthetic-201.gp');
await writeFile(generated,new exporter.Gp7Exporter().export(original));
// Private source packages stay local. Parse actual note data, not metadata's advertised total.
const {readYopuPackage}=await import('../src/sources/yopu/package.ts');
const {readYopuScore}=await import('../src/sources/yopu/score.ts');
const source='D:/有声谱/artifacts/private-samples';
const real=[];
for(const name of (await readdir(source)).filter(name=>/^[A-Za-z0-9]{8}\.yopu\.json$/.test(name))){
 const pack=readYopuPackage(await readFile(path.join(source,name)));
 real.push({path:path.join(source,name),bars:readYopuScore(pack.bytes).masterBars.length,kind:'existing private real source'});
}
real.sort((a,b)=>b.bars-a.bars);
assert(real.length>0,'Existing real source samples are required');
const manifest={generated:{path:generated,bars:201,kind:'original synthetic validation score; not a real external long score'},realLongest:real[0],realSampleCount:real.length};
await writeFile(path.join(output,'manifest.json'),JSON.stringify(manifest,null,2));
console.log(JSON.stringify(manifest));
