import type {rendering} from '@coderline/alphatab';
import type {LayoutSnapshot,RenderFragment,LayoutRect} from '../../core/contracts';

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
    const beats=lookup.staffSystems.flatMap(system=>system.bars.flatMap(master=>master.bars.flatMap(bar=>bar.beats.flatMap(bounds=>{
      const visual=bounds.visualBounds,line=master.lineAlignedBounds,notes=bounds.notes??[];
      const x=Math.max(visual.x,line.x),right=Math.min(visual.x+visual.w,line.x+line.w);
      const y=Math.max(visual.y,Math.min(line.y,...notes.map(note=>note.noteHeadBounds.y)));
      const bottom=Math.min(visual.y+visual.h,Math.max(line.y+line.h,...notes.map(note=>note.noteHeadBounds.y+note.noteHeadBounds.h)));
      if(bottom<=y)return [];
      let cursorBounds:LayoutRect|undefined;
      if(right<=x){
        const real=bounds.realBounds,cursorX=Math.max(real.x,line.x),cursorRight=Math.min(real.x+real.w,line.x+line.w);
        if(visual.w!==0||cursorRight<=cursorX)return [];
        cursorBounds={x:cursorX,y,width:cursorRight-cursorX,height:bottom-y};
      }
      const beat=bounds.beat;
      const barSource=master.realBounds.w>0&&master.realBounds.h>0?master.realBounds:master.visualBounds;
      const barBounds:LayoutRect={x:barSource.x,y:barSource.y,width:barSource.w,height:barSource.h};
      const startX=Math.max(line.x,Math.min(line.x+line.w,Number.isFinite(bounds.onNotesX)?bounds.onNotesX:x));
      const playbackBounds={startX,endX:Math.max(startX,Math.min(line.x+line.w,bounds.realBounds.x+bounds.realBounds.w))};
      return [{id:String(beat.id),trackIndex:beat.voice.bar.staff.track.index,staffIndex:beat.voice.bar.staff.index,...(beat.voice.bar.staff.showNumbered?{notation:'numbered' as const}:{}),barIndex:beat.voice.bar.index,voiceIndex:beat.voice.index,beatIndex:beat.index,bounds:{x,y,width:Math.max(0,right-x),height:bottom-y},barBounds,playbackBounds,...(cursorBounds?{cursorBounds}:{})}];
    }))));
    this.published=true;
    this.publish({...this.request,width:Math.max(...parts.map(p=>p.totalWidth)),height:Math.max(...parts.map(p=>p.totalHeight)),systems,beats,fragments:[...this.fragments.values()].sort((a,b)=>a.bounds.y-b.bounds.y||a.bounds.x-b.bounds.x)});
  }
  dispose(){this.cancel();this.renderer.preRender.off(this.reset);this.renderer.partialLayoutFinished.off(this.onLayout);this.renderer.partialRenderFinished.off(this.onFragment);this.renderer.postRenderFinished.off(this.onFinished);}
}
