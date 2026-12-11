import {SqliteStorage,type Query} from './sqlite-storage';
export interface SqlitePool {
 resume():Promise<void>;pause():void;open():{query:Query;close():void};
}
export type ExclusiveAccess=<T>(work:()=>Promise<T>)=>Promise<T>;
/** Keep the existing SAH-pool files, but relinquish their handles between operations. */
export class CooperativeSqlite {
 private pool:SqlitePool|undefined;
 constructor(private initialize:()=>Promise<SqlitePool>,private exclusive:ExclusiveAccess){}
 async run<T>(operation:(store:SqliteStorage)=>T):Promise<T>{
  return this.exclusive(async()=>{
   try{
    if(this.pool)await this.pool.resume();else this.pool=await this.initialize();
    let connection:ReturnType<SqlitePool['open']>|undefined;
    try{connection=this.pool.open();return operation(new SqliteStorage(connection.query));}
    finally{try{connection?.close();}finally{this.pool.pause();}}
   }catch(error){
    if(error instanceof Error&&/createSyncAccessHandle|Access Handle|NoModificationAllowedError/.test(error.message))throw new Error('曲库正在被旧标签页占用，请刷新或关闭其他有声谱页面后点击重试');
    throw error;
   }
  });
 }
}
