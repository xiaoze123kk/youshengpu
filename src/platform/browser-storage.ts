import type {LibraryStorageGateway} from '../core/contracts';

/** SQLite runs off the UI thread, without an ephemeral fallback. */
export function createBrowserStorageGateway():LibraryStorageGateway {
 let worker:Worker|undefined,sequence=0,ready:Promise<void>;
 const pending=new Map<number,{resolve(value:unknown):void;reject(error:Error):void}>();
 async function call<T>(method:string,args:unknown[]):Promise<T>{
  if(!worker){
   worker=new Worker(new URL('./sqlite-storage.worker.ts',import.meta.url),{type:'module'});
   ready=new Promise<void>((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error('SQLite 初始化超时，请刷新后重试')),20000);
    worker!.onmessage=({data})=>{if(data.ready){clearTimeout(timeout);resolve();return;}const task=pending.get(data.id);if(!task)return;pending.delete(data.id);if(data.error)task.reject(new Error(data.error));else task.resolve(data.result);};
   });
   worker.onerror=()=>{for(const task of pending.values())task.reject(new Error('SQLite 本地数据库启动失败，请使用支持本地存储的浏览器'));pending.clear();worker?.terminate();worker=undefined;};
  }
  await ready;
  const id=++sequence;
  return new Promise<T>((resolve,reject)=>{pending.set(id,{resolve:resolve as (value:unknown)=>void,reject});worker!.postMessage({id,method,args});});
 }
 return {
  withExclusiveAccess:work=>{
   if(!navigator.locks)return Promise.reject(new Error('此浏览器不支持曲库并发保护，请使用新版 Chrome 或 Edge'));
   return navigator.locks.request('youshengpu-score-repository',work);
  },
  listDirectories:path=>call('listDirectories',[path]),readBytes:path=>call('readBytes',[path]),
  writeBytes:(path,bytes)=>call('writeBytes',[path,bytes]),createDirectory:path=>call('createDirectory',[path]),
  commitDirectory:(staging,final)=>call('commitDirectory',[staging,final]),removeDirectory:path=>call('removeDirectory',[path]),
  readLibraryState:async()=>{try{return await call<Uint8Array>('readBytes',['library-state/state.json']);}catch{return null;}},
  writeLibraryState:async bytes=>{try{await call('createDirectory',['library-state']);}catch{}await call('writeBytes',['library-state/state.json',bytes]);},
  removeScore:id=>call('removeDirectory',[`scores/${id}`]),
 };
}
