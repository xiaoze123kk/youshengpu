import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import {SqliteStorage} from './sqlite-storage';

const ready=(async()=>{
 const sqlite=await sqlite3InitModule();
 if(!sqlite.installOpfsSAHPoolVfs)throw new Error('此浏览器不支持 SQLite 本地文件存储，请使用新版 Chrome 或 Edge');
 const pool=await sqlite.installOpfsSAHPoolVfs({name:'youshengpu-sqlite',initialCapacity:6});
 const db=new pool.OpfsSAHPoolDb('/youshengpu.sqlite3');
 return new SqliteStorage((sql,bind=[])=>db.exec({sql,bind,rowMode:'object',returnValue:'resultRows'}) as Record<string,unknown>[]);
})();
// Attach a rejection handler immediately; each request still receives the initialization error.
void ready.catch(()=>{});
let tail:Promise<unknown>=Promise.resolve();
self.onmessage=({data})=>{
 tail=tail.then(async()=>{
  try{
   const store=await ready;
   const methods={listDirectories:(path:string)=>store.listDirectories(path),readBytes:(path:string)=>store.readBytes(path),writeBytes:(path:string,bytes:Uint8Array)=>store.writeBytes(path,bytes),createDirectory:(path:string)=>store.createDirectory(path),commitDirectory:(from:string,to:string)=>store.commitDirectory(from,to),removeDirectory:(path:string)=>store.removeDirectory(path)};
   const method=methods[data.method as keyof typeof methods];
   if(!method)throw new Error('不支持的存储操作');
   const result=(method as (...args:unknown[])=>unknown)(...data.args);
   self.postMessage({id:data.id,result});
  }catch(error){self.postMessage({id:data.id,error:error instanceof Error?error.message:String(error)});}
 });
};
self.postMessage({ready:true});
