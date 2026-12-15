import type {LayoutSnapshot} from '../core/contracts';
export type ReaderMode='auto'|'single'|'double';
export interface ReaderLayoutRequest {sessionId:string;revision:number;width:number;height:number;scale:number;mode:ReaderMode;flow?:'normal'|'scroll-route';}

/** Never releases the renderer lock until its actual promise settles, even after cancel. */
export class SerialLayoutScheduler {
 private active=false;
 private pending:ReaderLayoutRequest|null=null;
 private latest:ReaderLayoutRequest|null=null;
 private generation=0;
 private disposed=false;
 private retiredSessions=new Set<string>();
 constructor(private start:(request:ReaderLayoutRequest)=>Promise<LayoutSnapshot>,private commit:(snapshot:LayoutSnapshot)=>void,private error:(error:unknown,request:ReaderLayoutRequest)=>void){}
 request(request:ReaderLayoutRequest){
  if(this.disposed||this.retiredSessions.has(request.sessionId))return;
  if(this.latest?.sessionId===request.sessionId&&request.revision<=this.latest.revision)return;
  if(this.latest&&this.latest.sessionId!==request.sessionId)this.retiredSessions.add(this.latest.sessionId);
  this.latest=request;this.pending=request;this.generation++;this.pump();
 }
 cancel(){this.generation++;this.pending=null;this.latest=null;this.retiredSessions.clear();}
 dispose(){this.disposed=true;this.cancel();}
 private pump(){
  if(this.active||!this.pending||this.disposed)return;
  const request=this.pending,generation=this.generation;this.pending=null;this.active=true;
  void this.run(request,generation);
 }
 private async run(request:ReaderLayoutRequest,generation:number){
  try{
   const result=await this.start(request);
   if(!this.disposed&&generation===this.generation&&result.sessionId===request.sessionId&&result.revision===request.revision)this.commit(result);
  }catch(error){if(!this.disposed&&generation===this.generation)this.error(error,request);}
  finally{this.active=false;this.pump();}
 }
}
