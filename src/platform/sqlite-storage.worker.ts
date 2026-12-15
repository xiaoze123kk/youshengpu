import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import {CooperativeSqlite} from './cooperative-sqlite';

const ready=(async()=>{
 const sqlite=await sqlite3InitModule();
 if(!sqlite.installOpfsSAHPoolVfs)throw new Error('此浏览器不支持 SQLite 本地文件存储，请使用新版 Chrome 或 Edge');
 if(!navigator.locks)throw new Error('此浏览器不支持曲库并发保护，请使用新版 Chrome 或 Edge');
 return new CooperativeSqlite(async()=>{
  // A failed initialization must preserve the existing files, and a later retry may recover.
  const options={name:'youshengpu-sqlite',initialCapacity:6,preserveOnInitFailure:true,forceReinitIfPreviouslyFailed:true};
  const pool=await sqlite.installOpfsSAHPoolVfs(options);
  return {resume:async()=>{await pool.unpauseVfs();},pause:()=>{pool.pauseVfs();},open:()=>{
   const db=new pool.OpfsSAHPoolDb('/youshengpu.sqlite3');
   return {query:(sql:string,bind:Array<string|Uint8Array>=[])=>db.exec({sql,bind,rowMode:'object',returnValue:'resultRows'}) as Record<string,unknown>[],close:()=>db.close()};
  }};
 },work=>navigator.locks.request('youshengpu-sqlite-vfs',work));
})();
// Attach a rejection handler immediately; each request still receives the initialization error.
void ready.catch(()=>{});
let tail:Promise<unknown>=Promise.resolve();
self.onmessage=({data})=>{
 tail=tail.then(async()=>{
  try{
   const database=await ready;
   const result=await database.run(store=>{
   const methods={listDirectories:(path:string)=>store.listDirectories(path),readBytes:(path:string)=>store.readBytes(path),writeBytes:(path:string,bytes:Uint8Array)=>store.writeBytes(path,bytes),createDirectory:(path:string)=>store.createDirectory(path),commitDirectory:(from:string,to:string)=>store.commitDirectory(from,to),removeDirectory:(path:string)=>store.removeDirectory(path),readLibraryState:()=>store.readLibraryState(),writeLibraryState:(bytes:Uint8Array)=>store.writeLibraryState(bytes),removeScore:(id:string)=>store.removeDirectory(`scores/${id}`)};
   const method=methods[data.method as keyof typeof methods];
   if(!method)throw new Error('不支持的存储操作');
   return (method as (...args:unknown[])=>unknown)(...data.args);
   });
   self.postMessage({id:data.id,result});
  }catch(error){self.postMessage({id:data.id,error:error instanceof Error?error.message:String(error)});}
 });
};
self.postMessage({ready:true});
