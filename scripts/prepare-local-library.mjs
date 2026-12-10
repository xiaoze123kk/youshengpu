import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {readYopuPackage} from '../src/sources/yopu/package.ts';

// Private, local testing assets only. No credentials or public site JavaScript are copied.
// Explicitly publish an empty index when the source directory is absent, never stale entries.
const root='artifacts/private-samples',output='public/local-library';
await mkdir(output,{recursive:true});
const names=await readdir(root).catch(e=>{if(e.code==='ENOENT')return [];throw e;});
const index=[];
for(const name of names.filter(n=>/^[A-Za-z0-9]{8}\.yopu\.json$/.test(n))){
 const bytes=await readFile(`${root}/${name}`),pack=readYopuPackage(bytes);
 if(name!==`${pack.id}.yopu.json`)throw new Error(`曲谱包身份不一致：${name}`);
 await writeFile(`${output}/${name}`,bytes);index.push({id:pack.id,title:pack.title});
}
index.sort((a,b)=>a.title.localeCompare(b.title,'zh-CN'));
await writeFile(`${output}/index.json`,JSON.stringify(index));
console.log(`已准备 ${index.length} 首本机私有曲谱供离线验证；public/local-library 不入库，不用于公开分发。`);
