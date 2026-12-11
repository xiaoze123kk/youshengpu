/** Visual reading motion only: never advances the player or infers music time. */
export function startReaderAutoScroll(viewport:HTMLElement,speed:()=>number,onStop:()=>void):()=>void {
 let frame=0,stopped=false,previous:number|null=null,target=viewport.scrollTop;
 const doc=viewport.ownerDocument;
 function dispose(){
  stopped=true;cancelAnimationFrame(frame);
  for(const event of ['wheel','touchstart','pointerdown'])viewport.removeEventListener(event,stop);
  viewport.removeEventListener('keydown',onKey);doc.removeEventListener('visibilitychange',onVisibility);
 }
 function stop(){if(stopped)return;dispose();onStop();}
 function onKey(event:KeyboardEvent){if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key))stop();}
 function onVisibility(){if(doc.hidden)stop();}
 function tick(time:number){
  if(stopped)return;
  const elapsed=previous===null?0:Math.min(100,Math.max(0,time-previous));previous=time;
  const requested=speed(),pixelsPerSecond=Number.isFinite(requested)?Math.min(80,Math.max(5,requested)):15;
  const bottom=Math.max(0,viewport.scrollHeight-viewport.clientHeight);
  target=Math.min(bottom,target+pixelsPerSecond*elapsed/1000);viewport.scrollTop=target;
  if(target>=bottom){stop();return;}
  frame=requestAnimationFrame(tick);
 }
 for(const event of ['wheel','touchstart','pointerdown'])viewport.addEventListener(event,stop,{passive:true});
 viewport.addEventListener('keydown',onKey);doc.addEventListener('visibilitychange',onVisibility);
 if(doc.hidden)stop();else frame=requestAnimationFrame(tick);
 return dispose;
}
