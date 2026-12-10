import type {FileGateway,ImportPhase,ImportState,ScoreCapabilities,ScoreDocument,SourceGateway} from '../core/contracts';
import type {ScoreOriginal,ScoreRepository} from '../storage/score-repository';
import {parseYopuLink} from '../sources/yopu/link';
import {createYopuPackage,readYopuPackage} from '../sources/yopu/package';
import {validateYopuCompleteness} from '../sources/yopu/completeness';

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
}
interface ImportInput extends ScoreOriginal {metadata?:Record<string,unknown>;}
interface Operation {id:number;controller:AbortController;sourceToken?:string;saved?:ScoreDocument;activating:boolean;}
const failure=(error:unknown)=>error instanceof Error?error.message:'打开曲谱失败';
const maxSize=20*1024*1024;

/** Coordinates durable import and one authoritative player. Late work cannot replace a newer session. */
export class ImportCoordinator<P,S> {
  private revision=0;
  private current:Operation|null=null;
  private disposed=false;
  private activationTail:Promise<unknown>=Promise.resolve();
  constructor(private dependencies:ImportDependencies<P,S>){}

  importFile():Promise<void>{
    return this.run(async operation=>{
      const file=await this.dependencies.files.selectScore();this.check(operation);
      if(!file)return null;
      if(!file.displayName.trim())throw new Error('无法读取所选文件名，请重新选择文件');
      if(file.size!==null&&(!Number.isSafeInteger(file.size)||file.size<0))throw new Error('所选文件大小信息无效');
      if(file.size!==null&&file.size>maxSize)throw new Error('文件超过 20 MB');
      const bytes=await this.dependencies.files.readBytes(file,operation.controller.signal);this.check(operation);
      return this.input(bytes,file.displayName);
    },true);
  }
  importYopu(link:string):Promise<void>{
    return this.run(async operation=>{
      const {id,url}=parseYopuLink(link);
      operation.sourceToken=`import-${operation.id}-${(this.dependencies.token??(()=>crypto.randomUUID()))()}`;
      const response=await this.dependencies.sources.importScore({operationId:operation.sourceToken,sourceId:id,url},operation.controller.signal);
      this.check(operation);if(response.sourceId!==id)throw new Error('曲谱来源 ID 不一致');
      return this.input(createYopuPackage(response),`${id}.yopu.json`,'yopu');
    },true);
  }
  openSaved(id:string):Promise<void>{
    return this.run(async operation=>{
      const saved=await this.dependencies.repository.read(id);this.check(operation);operation.saved=saved.document;
      try{return this.input(saved.bytes,saved.document.originalName,saved.document.format);}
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
    if(operation.activating)this.dependencies.hooks.cancel();
    if(operation.sourceToken)void this.dependencies.sources.cancel(operation.sourceToken).catch(()=>{});
  }
  private check(operation:Operation){
    if(this.disposed||this.current!==operation||operation.controller.signal.aborted)throw new Error('导入已取消');
  }
  private emit(operation:Operation,phase:ImportPhase,error?:string){
    if(this.disposed||this.current!==operation)return;
    this.dependencies.publish({operationId:operation.id,phase,...(error?{error}:{}),...(operation.saved?{document:operation.saved}:{})});
  }
  private input(bytes:Uint8Array,name:string,format?:ScoreOriginal['format']):ImportInput{
    if(!bytes.length||bytes.length>maxSize)throw new Error('文件为空或超过 20 MB');
    if(format==='yopu'||(!format&&/\.json$/i.test(name))){
      const data=readYopuPackage(bytes);
      return {bytes,name,format:'yopu',metadata:data.metadata,source:{kind:'yopu',originalName:name,sourceId:data.id,sourceUrl:`https://yopu.co/view/${data.id}`}};
    }
    if(!/\.(gp3|gp4|gp5|gpx|gp)$/i.test(name))throw new Error('不支持此曲谱格式，请选择 Guitar Pro 或有谱么版本包');
    return {bytes,name,format:'guitar-pro',source:{kind:'local',originalName:name}};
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
        result=await this.dependencies.hooks.prepare(input.bytes,input.name,input.metadata,operation.controller.signal);this.check(operation);
        if(!result.capabilities.canRender||!result.capabilities.canPlay)throw new Error('曲谱缺少完整音符时序，暂不支持按谱播放');
        if(input.format==='yopu')validateYopuCompleteness(input.metadata!,result.barCount);
      }catch(error){
        if(!save&&operation.saved&&this.current===operation&&!operation.controller.signal.aborted)
          await this.dependencies.repository.markUnavailable(operation.saved.id,`曲谱解析失败：${failure(error)}`);
        throw error;
      }
      if(save){
        this.emit(operation,'saving');
        const saved=await this.dependencies.repository.save(input,{title:result.title,capabilities:result.capabilities},operation.controller.signal);
        operation.saved=saved.document;this.check(operation);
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
