import type {rendering} from '@coderline/alphatab';
import type {LayoutSnapshot,RenderFragment} from '../../core/contracts';

/** Collects public renderer outputs. The caller serializes renders and cancels stale revisions. */
export class LayoutOutput {
  private request:{sessionId:string;revision:number}|null=null;
  private layouts=new Map<string,rendering.RenderFinishedEventArgs>();
  private fragments=new Map<string,RenderFragment>();
  private finished=false;
  private published=false;
  constructor(private renderer:rendering.IScoreRenderer,private publish:(layout:LayoutSnapshot)=>void){
    renderer.preRender.on(this.reset);renderer.partialLayoutFinished.on(this.onLayout);
    renderer.partialRenderFinished.on(this.onFragment);renderer.postRenderFinished.on(this.onFinished);
  }
  begin(sessionId:string,revision:number){this.request={sessionId,revision};this.reset();}
  cancel(){this.request=null;this.reset();}
  private reset=()=>{this.layouts.clear();this.fragments.clear();this.finished=false;this.published=false;};
  private onLayout=(part:rendering.RenderFinishedEventArgs)=>{
    if(!this.request||part.width<=0||part.height<=0)return;
    this.layouts.set(part.id,part);this.renderer.renderResult(part.id);
  };
  private onFragment=(part:rendering.RenderFinishedEventArgs)=>{
    if(!this.request||!this.layouts.has(part.id)||typeof part.renderResult!=='string')return;
    this.fragments.set(part.id,{id:part.id,bounds:{x:part.x,y:part.y,width:part.width,height:part.height},svg:part.renderResult});this.tryPublish();
  };
  private onFinished=()=>{this.finished=true;this.tryPublish();};
  private tryPublish(){
    const lookup=this.renderer.boundsLookup;
    if(!this.request||!this.finished||this.published||!lookup?.isFinished||!this.layouts.size||this.fragments.size!==this.layouts.size)return;
    const parts=[...this.layouts.values()];
    const systems=lookup.staffSystems.map(system=>({index:system.index,top:Math.min(system.realBounds.y,system.visualBounds.y),bottom:Math.max(system.realBounds.y+system.realBounds.h,system.visualBounds.y+system.visualBounds.h),barIndices:system.bars.map(bar=>bar.index)}));
    const beats=lookup.staffSystems.flatMap(system=>system.bars.flatMap(master=>master.bars.flatMap(bar=>bar.beats.map(bounds=>({id:String(bounds.beat.id),barIndex:bounds.beat.voice.bar.index,voiceIndex:bounds.beat.voice.index,beatIndex:bounds.beat.index,bounds:{x:bounds.visualBounds.x,y:bounds.visualBounds.y,width:bounds.visualBounds.w,height:bounds.visualBounds.h}})))));
    this.published=true;
    this.publish({...this.request,width:Math.max(...parts.map(p=>p.totalWidth)),height:Math.max(...parts.map(p=>p.totalHeight)),systems,beats,fragments:[...this.fragments.values()].sort((a,b)=>a.bounds.y-b.bounds.y||a.bounds.x-b.bounds.x)});
  }
  dispose(){this.cancel();this.renderer.preRender.off(this.reset);this.renderer.partialLayoutFinished.off(this.onLayout);this.renderer.partialRenderFinished.off(this.onFragment);this.renderer.postRenderFinished.off(this.onFinished);}
}
