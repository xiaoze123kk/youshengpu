import {mkdir,readdir,readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {readYopuPackage} from '../src/sources/yopu/package.ts';

/** The output is exclusively generated. Never traverse or remove a source directory. */
export async function prepareLocalLibrary({enabled,root,output}) {
  await mkdir(output,{recursive:true});
  for(const entry of await readdir(output,{withFileTypes:true})) {
    if(entry.isDirectory())throw new Error('私有验证输出含非生成文件目录，请检查后手动清理');
    await unlink(join(output,entry.name));
  }
  const index=[];
  if(enabled) {
    const names=await readdir(root).catch(error=>{if(error.code==='ENOENT')return [];throw error;});
    for(const name of names.filter(name=>/^[A-Za-z0-9]{8}\.yopu\.json$/.test(name))) {
      const bytes=await readFile(join(root,name)),pack=readYopuPackage(bytes);
      if(name!==`${pack.id}.yopu.json`)throw new Error(`曲谱包身份不一致：${name}`);
      await writeFile(join(output,name),bytes);index.push({id:pack.id,title:pack.title});
    }
    index.sort((a,b)=>a.title.localeCompare(b.title,'zh-CN'));
  }
  await writeFile(join(output,'index.json'),JSON.stringify(index));return index;
}
