export interface OpeningState<T> {loading:boolean;result?:T;error?:string;}

/** Late file reads and cancelled dialogs cannot replace the active score session. */
export class ScoreOpening<Input,Result> {
  private revision=0;
  private controller:AbortController|null=null;
  private disposed=false;
  constructor(private apply:(input:Input)=>Result,private publish:(state:OpeningState<Result>)=>void){}
  async open(read:(signal:AbortSignal)=>Promise<Input|null>):Promise<void>{
    if(this.disposed)return;
    const revision=++this.revision;this.controller?.abort();const controller=new AbortController();this.controller=controller;
    this.publish({loading:true});
    try{
      const input=await read(controller.signal);
      if(this.disposed||revision!==this.revision)return;
      this.publish(input===null?{loading:false}:{loading:false,result:this.apply(input)});
    }catch(error){
      if(this.disposed||revision!==this.revision)return;
      this.publish({loading:false,error:error instanceof Error?error.message:'打开曲谱失败'});
    }
  }
  dispose(){this.disposed=true;this.revision++;this.controller?.abort();}
}
