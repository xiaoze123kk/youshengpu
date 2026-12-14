import type {BatchImportItem,FileGateway,ImportPhase,ImportState,ScoreCapabilities,ScoreDocument,SelectedFile,SourceGateway} from '../core/contracts';
import type {ScoreRepository} from '../storage/score-repository';
import {ImportRegistry,yopuImportAdapter,type ImportInput} from './import-registry';

export interface PreparedImport<P> {prepared:P;title:string;barCount:number;capabilities:ScoreCapabilities;}
export interface ImportHooks<P,S> {
  /** Parse only; this must not replace the current authoritative player or score. */
  prepare(bytes:Uint8Array,name:string,metadata:Record<string,unknown>|undefined,signal:AbortSignal):Promise<PreparedImport<P>>;
  snapshot():S|null;
  activate(prepared:P,sessionId:string,signal:AbortSignal,onPhase:(phase:'rendering'|'preparingAudio')=>void):Promise<void>;
  /** Restore the prior score and musical position, paused. */
  restore(snapshot:S,signal:AbortSignal):Promise<void>;
  cancel():void;
}
export interface ImportDependencies<P,S> {
  repository:Pick<ScoreRepository,'save'|'read'|'markUnavailable'>;
  files:FileGateway;
  sources:SourceGateway;
  hooks:ImportHooks<P,S>;
  publish:(state:ImportState)=>void;
  token?:()=>string;
  registry?:ImportRegistry;
}
interface Operation {id:number;controller:AbortController;sourceToken?:string;sourceId?:string;saved?:ScoreDocument;duplicate?:boolean;activating:boolean;batch?:BatchImportItem[];}
const failure=(error:unknown)=>error instanceof Error?error.message:'打开曲谱失败';
const maxSize=20*1024*1024;

/** Coordinates durable import and one authoritative player. Late work cannot replace a newer session. */
export class ImportCoordinator<P,S> {
  private revision=0;
  private current:Operation|null=null;
  private disposed=false;
  private activationTail:Promise<unknown>=Promise.resolve();
  readonly registry:ImportRegistry;
  constructor(private dependencies:ImportDependencies<P,S>){this.registry=dependencies.registry??new ImportRegistry(undefined,[yopuImportAdapter(dependencies.sources)]);}

  importFile():Promise<void>{
    return this.run(async operation=>{
      const file=await this.dependencies.files.selectScore();this.check(operation);
      if(!file)return null;
      return this.readFile(file,operation);
    },true);
  }
  importYopu(link:string):Promise<void>{
    return this.importSource('yopu',link);
  }
  importSource(sourceId:string,link:string):Promise<void>{
    return this.run(async operation=>{
      operation.sourceId=sourceId;
      operation.sourceToken=`import-${operation.id}-${(this.dependencies.token??(()=>crypto.randomUUID()))()}`;
      const file=await this.registry.source(sourceId,link,operation.sourceToken,operation.controller.signal);this.check(operation);
      return this.registry.file(file.bytes,file.name,operation.controller.signal);
    },true);
  }
  async importFiles(files:SelectedFile[]):Promise<void>{
    if(this.disposed||!files.length)return;
    if(files.length===1)return this.run(operation=>this.readFile(files[0],operation),true);
    if(this.current)this.abort(this.current);
    const operation:Operation={id:++this.revision,controller:new AbortController(),activating:false,batch:files.map(file=>({name:file.displayName,status:'pending'}))};this.current=operation;
    const cancelPending=()=>{for(const item of operation.batch!)if(!['saved','failed'].includes(item.status))item.status='cancelled';};
    try{
      for(const [index,file] of files.entries()){
        this.check(operation);const item=operation.batch![index];item.status='reading';this.emit(operation,'reading');
        try{
          const input=await this.readFile(file,operation);this.check(operation);item.status='validating';this.emit(operation,'validating');
          const result=await this.prepare(input,operation);item.status='saving';this.emit(operation,'saving');
          const saved=await this.dependencies.repository.save(input,{title:result.title,capabilities:result.capabilities},operation.controller.signal);
          item.status='saved';item.document=saved.document;item.duplicate=saved.duplicate;this.check(operation);
        }catch(error){this.check(operation);item.status='failed';item.error=failure(error);}
        this.emit(operation,'saving');
      }
      this.emit(operation,'ready');
    }catch{cancelPending();this.emit(operation,'cancelled');}
  }
  private async readFile(file:SelectedFile,operation:Operation):Promise<ImportInput>{
    if(!file.displayName.trim())throw new Error('无法读取所选文件名，请重新选择文件');
    if(file.size!==null&&(!Number.isSafeInteger(file.size)||file.size<0))throw new Error('所选文件大小信息无效');
    if(file.size!==null&&file.size>maxSize)throw new Error('文件超过 20 MB');
    const bytes=await this.dependencies.files.readBytes(file,operation.controller.signal);this.check(operation);
    return this.registry.file(bytes,file.displayName,operation.controller.signal);
  }
  private async prepare(input:ImportInput,operation:Operation){
    const result=await this.dependencies.hooks.prepare(input.bytes,input.name,input.metadata,operation.controller.signal);this.check(operation);
    if(!result.capabilities.canRender||!result.capabilities.canPlay)throw new Error('曲谱缺少完整音符时序，暂不支持按谱播放');
    input.validate?.(result.barCount);return result;
  }
  openSaved(id:string):Promise<void>{
    return this.run(async operation=>{
      const saved=await this.dependencies.repository.read(id);this.check(operation);operation.saved=saved.document;
      try{return await this.registry.file(saved.bytes,saved.document.originalName,operation.controller.signal,saved.document.format);}
      catch(error){await this.dependencies.repository.markUnavailable(id,`曲谱解析失败：${failure(error)}`);throw error;}
    },false);
  }
  cancel():void{
    if(!this.current||this.disposed)return;
    this.abort(this.current);this.emit(this.current,'cancelled',this.current.saved?'曲谱已保存，已取消打开':undefined);
  }
  dispose():void{
    if(this.disposed)return;this.disposed=true;if(this.current)this.abort(this.current);this.current=null;
  }
  /** After cancel, wait for already queued activation/restoration before closing the player. */
  async whenIdle():Promise<void>{await this.activationTail;}
  private abort(operation:Operation){
    operation.controller.abort();
    for(const item of operation.batch??[])if(!['saved','failed'].includes(item.status))item.status='cancelled';
    if(operation.activating)this.dependencies.hooks.cancel();
    if(operation.sourceToken)void this.registry.cancel(operation.sourceId!,operation.sourceToken).catch(()=>{});
  }
  private check(operation:Operation){
    if(this.disposed||this.current!==operation||operation.controller.signal.aborted)throw new Error('导入已取消');
  }
  private emit(operation:Operation,phase:ImportPhase,error?:string){
    if(this.disposed||this.current!==operation)return;
    this.dependencies.publish({operationId:operation.id,phase,...(error?{error}:{}),...(operation.saved?{document:operation.saved}:{}),...(operation.duplicate?{duplicate:true}:{}),...(operation.batch?{batch:operation.batch.map(item=>({...item}))}:{})});
  }
  private async run(read:(operation:Operation)=>Promise<ImportInput|null>,save:boolean):Promise<void>{
    if(this.disposed)return;
    if(this.current)this.abort(this.current);
    const operation:Operation={id:++this.revision,controller:new AbortController(),activating:false};this.current=operation;
    this.emit(operation,'reading');
    try{
      const input=await read(operation);this.check(operation);
      if(!input){this.emit(operation,'cancelled');return;}
      this.emit(operation,'validating');
      let result:PreparedImport<P>;
      try{
        result=await this.prepare(input,operation);
      }catch(error){
        if(!save&&operation.saved&&this.current===operation&&!operation.controller.signal.aborted)
          await this.dependencies.repository.markUnavailable(operation.saved.id,`曲谱解析失败：${failure(error)}`);
        throw error;
      }
      if(save){
        this.emit(operation,'saving');
        const saved=await this.dependencies.repository.save(input,{title:result.title,capabilities:result.capabilities},operation.controller.signal);
        operation.saved=saved.document;operation.duplicate=saved.duplicate;this.check(operation);
        if(saved.duplicate){this.emit(operation,'ready');return;}
      }
      const activate=async()=>{
        this.check(operation);
        const snapshot=this.dependencies.hooks.snapshot();operation.activating=true;
        try{
          this.emit(operation,'rendering');
          await this.dependencies.hooks.activate(result.prepared,`${operation.saved!.id}-${operation.id}`,operation.controller.signal,phase=>{
            if(operation.activating&&!operation.controller.signal.aborted)this.emit(operation,phase);
          });
          this.check(operation);this.emit(operation,'ready');
        }catch(error){
          if(!this.disposed&&snapshot!==null){
            try{await this.dependencies.hooks.restore(snapshot,new AbortController().signal);}
            catch(restoreError){throw new Error(`${failure(error)}；恢复原曲谱失败：${failure(restoreError)}`);}
          }
          throw error;
        }finally{operation.activating=false;}
      };
      // Cancelled activations must finish restoring before the next score can take the player.
      const activation=this.activationTail.then(activate,activate);this.activationTail=activation.catch(()=>{});await activation;
    }catch(error){
      const cancelled=operation.controller.signal.aborted;
      const message=operation.saved?`曲谱已保存，${cancelled?'已取消打开':`打开失败：${failure(error)}`}`:cancelled?undefined:failure(error);
      this.emit(operation,cancelled?'cancelled':'failed',message);
    }
  }
}
