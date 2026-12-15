/** This clock moves paper in pixels only. The callback stops at the end of its route. */
export function startRouteScroll(speed:()=>number,move:(pixels:number)=>boolean):()=>void{
 let frame=0,stopped=false,previous:number|null=null;
 const tick=(time:number)=>{
  if(stopped)return;
  const elapsed=previous===null?0:Math.min(100,Math.max(0,time-previous));previous=time;
  const requested=speed(),value=Number.isFinite(requested)?Math.min(80,Math.max(5,requested)):15;
  if(move(value*elapsed/1000)){stopped=true;return;}
  frame=requestAnimationFrame(tick);
 };
 frame=requestAnimationFrame(tick);
 return()=>{stopped=true;cancelAnimationFrame(frame);};
}
