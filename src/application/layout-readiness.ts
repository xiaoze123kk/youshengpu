import type {LayoutSnapshot} from '../core/contracts';

interface PendingLayout {
  sessionId:string;
  signal:AbortSignal;
  resolve:()=>void;
  reject:(error:Error)=>void;
  abort:()=>void;
}
const cancelled=()=>new Error('正式曲谱排版等待已取消');
const disposed=()=>new Error('正式曲谱排版等待已释放');

/** The scheduler selects the latest layout; this gate excludes hidden rev0 and other sessions. */
export class LayoutReadiness {
  private pending:PendingLayout|null=null;
  private disposed=false;

  begin(sessionId:string,signal:AbortSignal):Promise<void>{
    if(this.disposed)return Promise.reject(disposed());
    this.cancel();
    if(signal.aborted)return Promise.reject(cancelled());
    return new Promise((resolve,reject)=>{
      const pending:PendingLayout={sessionId,signal,resolve,reject,abort:()=>this.finish(pending,cancelled())};
      this.pending=pending;signal.addEventListener('abort',pending.abort,{once:true});
    });
  }
  accept(snapshot:Pick<LayoutSnapshot,'sessionId'|'revision'>):void{
    const pending=this.pending;
    if(!pending||snapshot.sessionId!==pending.sessionId||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<=0)return;
    this.finish(pending);
  }
  fail(sessionId:string,error:unknown):void{
    const pending=this.pending;if(!pending||pending.sessionId!==sessionId)return;
    this.finish(pending,error instanceof Error?error:new Error(typeof error==='string'?error:'曲谱正式排版失败'));
  }
  cancel():void{if(this.pending)this.finish(this.pending,cancelled());}
  dispose():void{this.disposed=true;if(this.pending)this.finish(this.pending,disposed());}

  private finish(pending:PendingLayout,error?:Error):void{
    if(this.pending!==pending)return;
    this.pending=null;pending.signal.removeEventListener('abort',pending.abort);
    if(error)pending.reject(error);else pending.resolve();
  }
}
