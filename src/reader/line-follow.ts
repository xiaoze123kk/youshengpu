export interface LinePosition {performanceIndex:number;barIndex:number;systemIndex:number;}
/** Only engine positions decide musical continuity. Animations never advance music. */
export function lineMotion(previous:LinePosition|null,current:LinePosition):'none'|'smooth'|'instant' {
 if(!previous)return 'instant';
 if(current.performanceIndex===previous.performanceIndex)return current.systemIndex===previous.systemIndex?'none':'instant';
 if(current.performanceIndex!==previous.performanceIndex+1||current.barIndex!==previous.barIndex+1)return 'instant';
 return current.systemIndex===previous.systemIndex?'none':'smooth';
}
export function lineScrollTarget(top:number,bottom:number,beatTop:number,beatBottom:number,height:number,maxScroll:number):number {
 const desired=bottom-top>height?Math.max(beatTop-height*.2,beatBottom-height):Math.max(top-height*.2,bottom-height);
 return Math.min(maxScroll,Math.max(0,desired));
}
export function moveReaderLine(node:HTMLElement,target:number,instant:boolean,changed:(top:number)=>void):()=>void {
 let cancelled=false,frame=0,start:number|null=null;const from=node.scrollTop;
 const write=(top:number)=>{node.scrollTop=top;changed(node.scrollTop);};
 const tick=(time:number)=>{
  if(cancelled)return;
  start??=time;const progress=Math.min(1,(time-start)/180);write(from+(target-from)*(1-(1-progress)**3));
  if(progress<1)frame=requestAnimationFrame(tick);
 };
 if(instant)write(target);else frame=requestAnimationFrame(tick);
 return()=>{cancelled=true;cancelAnimationFrame(frame);};
}
