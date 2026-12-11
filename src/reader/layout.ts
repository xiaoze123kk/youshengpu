import type {LayoutSnapshot,ReaderPage,FollowMode} from '../core/contracts';
import type {ReaderMode} from './layout-scheduler';
import {findPage,type Point} from './pagination';
export interface ReaderDimensions {columns:1|2;width:number;height:number;notice:string|null;}
export interface ReaderHit {sessionId:string;revision:number;beatId:string;barIndex:number;voiceIndex:number;beatIndex:number;point:Point;}
export function measureReaderLayout(width:number,height:number,mode:ReaderMode,scale:number):ReaderDimensions|null{
 if(!Number.isFinite(width)||!Number.isFinite(height)||!Number.isFinite(scale)||scale<=0)throw new Error('无效的阅读尺寸');
 if(width<=0||height<=0)return null;
 const availableWidth=Math.max(1,width-32),columns=mode!=='single'&&availableWidth>=880*scale+20?2:1;
 const paperWidth=Math.floor((availableWidth-(columns===2?20:0))/columns),minimumWidth=Math.ceil(440*scale);
 return {columns,width:Math.max(minimumWidth,paperWidth),height:Math.max(1,Math.floor(height-32)),notice:paperWidth<minimumWidth?'窗口较窄，可在谱面内横向滚动':mode==='double'&&columns===1?'窗口较窄，当前显示单页':null};
}
/** Half-open rectangles, with no nearest-beat fallback or touch-target enlargement. */
export function hitTestPage(snapshot:LayoutSnapshot,page:ReaderPage,point:Point,beatId?:string):ReaderHit|null{
 if(point.x<0||point.x>=snapshot.width||point.y<page.top||point.y>=page.bottom)return null;
 const beat=snapshot.beats.find(beat=>(beatId===undefined||beat.id===beatId)&&page.barIndices.includes(beat.barIndex)&&beat.bounds.width>0&&beat.bounds.height>0&&point.x>=beat.bounds.x&&point.x<beat.bounds.x+beat.bounds.width&&point.y>=beat.bounds.y&&point.y<beat.bounds.y+beat.bounds.height);
 return beat?{sessionId:snapshot.sessionId,revision:snapshot.revision,beatId:beat.id,barIndex:beat.barIndex,voiceIndex:beat.voiceIndex,beatIndex:beat.beatIndex,point}:null;
}
export function reconcileReaderPage(pages:readonly ReaderPage[],columns:1|2,mode:FollowMode,positionBar:number|null,anchorBar:number|null):number{
 const bar=mode==='following'?positionBar:anchorBar,index=bar===null?null:findPage(pages,bar);
 return index===null?0:Math.floor(index/columns)*columns;
}
