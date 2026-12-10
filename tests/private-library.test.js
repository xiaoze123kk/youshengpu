import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareLocalLibrary} from '../scripts/private-library.mjs';
const pack=(id,title)=>JSON.stringify({schema:'youshengpu.source.yopu',version:1,source:{provider:'yopu',id,url:`https://yopu.co/view/${id}`},metadata:{title},content:{format:'yopu-internal',encoding:'base64',data:'AQID'}});
async function fixture(run){const dir=await mkdtemp(join(tmpdir(),'private-library-'));try{await run({root:join(dir,'source'),output:join(dir,'output')});}finally{await rm(dir,{recursive:true,force:true});}}
test('正式构建默认不读取私有源，清掉上次显式验证留下的文件',()=>fixture(async paths=>{
 await mkdir(paths.output);await writeFile(join(paths.output,'old.yopu.json'),'private');await writeFile(paths.root,'unreadable-not-directory');
 assert.deepEqual(await prepareLocalLibrary({...paths,enabled:false}),[]);assert.deepEqual(await readdir(paths.output),['index.json']);assert.equal(await readFile(join(paths.output,'index.json'),'utf8'),'[]');
}));
test('显式私有验证才复制合法同ID文件并稳定排序',()=>fixture(async paths=>{
 await mkdir(paths.root);await writeFile(join(paths.root,'BBBBBBBB.yopu.json'),pack('BBBBBBBB','B'));await writeFile(join(paths.root,'AAAAAAAA.yopu.json'),pack('AAAAAAAA','A'));await writeFile(join(paths.root,'notes.txt'),'ignored');
 assert.deepEqual(await prepareLocalLibrary({...paths,enabled:true}),[{id:'AAAAAAAA',title:'A'},{id:'BBBBBBBB',title:'B'}]);assert.equal(await readFile(join(paths.output,'AAAAAAAA.yopu.json'),'utf8'),pack('AAAAAAAA','A'));
}));
test('显式验证源不存在时生成空索引',()=>fixture(async paths=>assert.deepEqual(await prepareLocalLibrary({...paths,enabled:true}),[])));
test('源读取错误、坏数据和文件ID不符不能静默入包',()=>fixture(async paths=>{
 await writeFile(paths.root,'file');await assert.rejects(prepareLocalLibrary({...paths,enabled:true}));await rm(paths.root);await mkdir(paths.root);
 await writeFile(join(paths.root,'AAAAAAAA.yopu.json'),'bad');await assert.rejects(prepareLocalLibrary({...paths,enabled:true}),/JSON/);
 await writeFile(join(paths.root,'AAAAAAAA.yopu.json'),pack('BBBBBBBB','B'));await assert.rejects(prepareLocalLibrary({...paths,enabled:true}),/身份不一致/);
}));
test('生成目录出现子目录时拒绝递归删除',()=>fixture(async paths=>{
 await mkdir(join(paths.output,'unexpected'),{recursive:true});await assert.rejects(prepareLocalLibrary({...paths,enabled:false}),/非生成文件/);
}));
