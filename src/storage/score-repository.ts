import type {AtomicStorageGateway,ScoreCapabilities,ScoreDocument,ScoreFormat,ScoreSource} from '../core/contracts';

export interface ScoreOriginal {bytes:Uint8Array;name:string;format:ScoreFormat;source:ScoreSource;}
export interface StoredScore {document:ScoreDocument;bytes:Uint8Array;}
export interface SaveResult extends StoredScore {duplicate:boolean;}
export type LibraryEntry={id:string;status:'available';document:ScoreDocument}|{id:string;status:'unavailable';reason:string};
export interface RecoveryReport {removedStaging:string[];failedStaging:string[];}
export interface RepositoryOptions {
  parserVersion:string;
  hash?:(bytes:Uint8Array)=>Promise<string>;
  now?:()=>string;
  token?:()=>string;
}
const encoder=new TextEncoder();
const recordId=/^(gp|yp)-[a-f0-9]{64}$/;
const maxSize=20*1024*1024;
const reason=(error:unknown)=>error instanceof Error?error.message:'曲谱存储操作失败';
const aborted=(signal:AbortSignal)=>{if(signal.aborted)throw new Error('导入已取消');};
const object=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value);
const nonempty=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0;

export async function sha256(bytes:Uint8Array):Promise<string> {
  const digest=await crypto.subtle.digest('SHA-256',new Uint8Array(bytes).buffer);
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

/** Only immutable originals and versioned JSON are committed. No renderer or platform API lives here. */
export class ScoreRepository {
  private tail:Promise<unknown>=Promise.resolve();
  private recovery:Promise<RecoveryReport>|null=null;
  private readonly hash:(bytes:Uint8Array)=>Promise<string>;
  private readonly now:()=>string;
  private readonly token:()=>string;
  constructor(private storage:AtomicStorageGateway,private options:RepositoryOptions){
    this.hash=options.hash??sha256;
    this.now=options.now??(()=>new Date().toISOString());
    this.token=options.token??(()=>crypto.randomUUID());
  }
  private exclusive<T>(work:()=>Promise<T>):Promise<T>{
    const guarded=()=>this.storage.withExclusiveAccess?this.storage.withExclusiveAccess(work):work();
    const task=this.tail.then(guarded,guarded);this.tail=task.catch(()=>{});return task;
  }
  private initialized(){return this.recovery??this.recover();}
  recover():Promise<RecoveryReport>{
    const recovery=this.exclusive(()=>this.recoverUnlocked());this.recovery=recovery;
    void recovery.catch(()=>{if(this.recovery===recovery)this.recovery=null;});return recovery;
  }
  private async recoverUnlocked():Promise<RecoveryReport>{
    const report:RecoveryReport={removedStaging:[],failedStaging:[]};
    for(const token of await this.storage.listDirectories('staging')){
      if(!/^[A-Za-z0-9_-]{1,128}$/.test(token)){report.failedStaging.push(token);continue;}
      try{await this.storage.removeDirectory(`staging/${token}`);report.removedStaging.push(token);}
      catch{report.failedStaging.push(token);}
    }
    return report;
  }
  async list():Promise<LibraryEntry[]>{
    await this.initialized();return this.exclusive(async()=>{
      const entries:LibraryEntry[]=[];
      for(const id of await this.storage.listDirectories('scores')){
        try{const {document}=await this.readRecord(id);entries.push({id,status:'available',document});}
        catch(error){const message=reason(error);await this.markBad(id,message);entries.push({id,status:'unavailable',reason:message});}
      }
      return entries;
    });
  }
  async read(id:string):Promise<StoredScore>{
    await this.initialized();return this.exclusive(async()=>{
      try{return await this.readRecord(id);}
      catch(error){await this.markBad(id,reason(error));throw error;}
    });
  }
  async markUnavailable(id:string,message:string):Promise<void>{
    await this.initialized();return this.exclusive(()=>this.markBad(id,message));
  }
  async remove(id:string):Promise<void>{
    await this.initialized();return this.exclusive(async()=>{
      const remove=(this.storage as AtomicStorageGateway&{removeScore?: (id:string)=>Promise<void>}).removeScore;
      if(!remove)throw new Error('当前平台不支持删除曲谱');
      await remove.call(this.storage,id);
    });
  }
  private async markBad(id:string,message:string){
    if(!recordId.test(id))return;
    try{await this.storage.writeBytes(`scores/${id}/bad.json`,encoder.encode(JSON.stringify({schemaVersion:1,reason:message})));}
    catch{/* A repeated marker or unavailable disk cannot make a damaged record valid. */}
  }
  private parseDocument(bytes:Uint8Array,id:string):ScoreDocument{
    let doc:unknown;
    try{doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
    catch{throw new Error('曲谱版本记录损坏');}
    if(!object(doc)||doc.schemaVersion!==1||doc.id!==id||!nonempty(doc.title)||!nonempty(doc.originalName)
      ||!['guitar-pro','yopu'].includes(doc.format as string)||doc.originalRef!==`scores/${id}/original.bin`
      ||typeof doc.sha256!=='string'||!/^[a-f0-9]{64}$/.test(doc.sha256)
      ||id!==`${doc.format==='guitar-pro'?'gp':'yp'}-${doc.sha256}`||!nonempty(doc.parserVersion)
      ||typeof doc.importedAt!=='string'||!Number.isFinite(Date.parse(doc.importedAt))
      ||!object(doc.capabilities)||doc.capabilities.canRender!==true||doc.capabilities.canPlay!==true
      ||!object(doc.source)||doc.source.originalName!==doc.originalName
      ||!['local','yopu'].includes(doc.source.kind as string))throw new Error('曲谱版本记录无效或不受支持');
    if(doc.source.kind==='yopu'&&(doc.format!=='yopu'||typeof doc.source.sourceId!=='string'||!/^[A-Za-z0-9]{8}$/.test(doc.source.sourceId)
      ||doc.source.sourceUrl!==`https://yopu.co/view/${doc.source.sourceId}`))throw new Error('曲谱来源记录无效');
    if(doc.source.kind==='local'&&(doc.format!=='guitar-pro'||doc.source.sourceId!==undefined||doc.source.sourceUrl!==undefined))throw new Error('曲谱来源记录无效');
    return doc as unknown as ScoreDocument;
  }
  private async readRecord(id:string):Promise<StoredScore>{
    if(!recordId.test(id))throw new Error('曲谱标识无效');
    let marker:Uint8Array|null=null;
    try{marker=await this.storage.readBytes(`scores/${id}/bad.json`);}catch{/* No marker is the normal available state. */}
    if(marker){
      let data:unknown;
      try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(marker));}catch{throw new Error('曲谱不可用标记损坏');}
      throw new Error(object(data)&&data.schemaVersion===1&&nonempty(data.reason)?data.reason:'曲谱已标记为不可用');
    }
    const document=this.parseDocument(await this.storage.readBytes(`scores/${id}/document.json`),id);
    const bytes=await this.storage.readBytes(document.originalRef);
    if(!bytes.length||bytes.length>maxSize||await this.hash(bytes)!==document.sha256)throw new Error('曲谱原始文件校验失败');
    return {document,bytes};
  }
  private async findSourceDuplicate(source:ScoreSource,signal:AbortSignal):Promise<StoredScore|null>{
    if(source.kind!=='yopu')return null;
    for(const id of await this.storage.listDirectories('scores')){
      aborted(signal);if(!recordId.test(id)||!id.startsWith('yp-'))continue;
      try{
        // Inspect small metadata first; verify the complete original only for a matching source.
        const document=this.parseDocument(await this.storage.readBytes(`scores/${id}/document.json`),id);
        if(document.source.kind!==source.kind||document.source.sourceId!==source.sourceId)continue;
        const saved=await this.readRecord(id);aborted(signal);return saved;
      }catch{aborted(signal);/* A missing or damaged record must not prevent a valid import. */}
    }
    aborted(signal);return null;
  }
  async save(original:ScoreOriginal,details:{title:string;capabilities:ScoreCapabilities},signal:AbortSignal):Promise<SaveResult>{
    await this.initialized();return this.exclusive(async()=>{
      aborted(signal);
      if(!original.bytes.length||original.bytes.length>maxSize)throw new Error('文件为空或超过 20 MB');
      const digest=await this.hash(original.bytes);aborted(signal);
      const id=`${original.format==='guitar-pro'?'gp':'yp'}-${digest}`;
      const source:ScoreSource=original.source.kind==='local'
        ?{kind:'local',originalName:original.name}
        :{kind:'yopu',originalName:original.name,sourceId:original.source.sourceId,sourceUrl:original.source.sourceUrl};
      const document:ScoreDocument={schemaVersion:1,id,title:details.title,format:original.format,originalName:original.name,
        originalRef:`scores/${id}/original.bin`,sha256:digest,parserVersion:this.options.parserVersion,importedAt:this.now(),source,
        capabilities:{canRender:details.capabilities.canRender,canPlay:details.capabilities.canPlay}};
      const json=encoder.encode(JSON.stringify(document));this.parseDocument(json,id);
      try{const existing=await this.readRecord(id);aborted(signal);return {...existing,duplicate:true};}
      catch(error){aborted(signal);/* Missing or damaged records are never overwritten by commit. */}
      const existingSource=await this.findSourceDuplicate(source,signal);
      if(existingSource)return {...existingSource,duplicate:true};
      const token=this.token();if(!/^[A-Za-z0-9_-]{1,128}$/.test(token))throw new Error('暂存标识无效');
      const staging=`staging/${token}`;
      await this.storage.createDirectory(staging);
      try{
        aborted(signal);await this.storage.writeBytes(`${staging}/original.bin`,original.bytes);aborted(signal);
        await this.storage.writeBytes(`${staging}/document.json`,json);aborted(signal);
        const savedBytes=await this.storage.readBytes(`${staging}/original.bin`);
        if(await this.hash(savedBytes)!==digest)throw new Error('暂存原始文件校验失败');
        this.parseDocument(await this.storage.readBytes(`${staging}/document.json`),id);aborted(signal);
        try{await this.storage.commitDirectory(staging,`scores/${id}`);}
        catch(error){
          // A second app instance can win the same immutable content key. Reuse only a verified record.
          try{return {...await this.readRecord(id),duplicate:true};}catch{throw error;}
        }
        // No cancellation check after commit: callers must know that this record is already durable.
        return {document,bytes:new Uint8Array(original.bytes),duplicate:false};
      }finally{
        try{await this.storage.removeDirectory(staging);}catch{/* Retried by recovery at next launch. */}
      }
    });
  }
}
