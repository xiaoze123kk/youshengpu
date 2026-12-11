import type {PerformanceStep} from '../../core/contracts';
interface PerformedBar {start:number;end:number;masterBar:{index:number};}
/** The engine already resolves repeats; retain its order rather than interpret notation again. */
export function buildPerformanceOrder(order:readonly PerformedBar[]):readonly PerformanceStep[] {
 const seen=new Map<number,number>();
 return order.map((entry,performanceIndex)=>{
  const barIndex=entry.masterBar.index,occurrenceIndex=seen.get(barIndex)??0;seen.set(barIndex,occurrenceIndex+1);
  return {performanceIndex,barIndex,occurrenceIndex,startTick:entry.start,endTick:entry.end};
 });
}
export function locatePerformanceStep(order:readonly PerformanceStep[],tick:number):PerformanceStep|null {
 if(!order.length)return null;
 return order.find(entry=>tick>=entry.startTick&&tick<entry.endTick)??(tick<order[0].startTick?order[0]:order[order.length-1]);
}
export function performanceBeatTick(order:readonly PerformanceStep[],barIndex:number,occurrenceIndex:number,offset:number):number|null {
 const step=order.find(entry=>entry.barIndex===barIndex&&entry.occurrenceIndex===occurrenceIndex);
 return step&&Number.isFinite(offset)&&offset>=0&&offset<step.endTick-step.startTick?step.startTick+offset:null;
}
/** Musical bar numbers may repeat; locate their occurrence from the authoritative playback tick. */
export function locatePerformance(order:readonly PerformedBar[],tick:number):{barIndex:number;occurrenceIndex:number} {
 if(!order.length)return {barIndex:0,occurrenceIndex:0};
 const found=order.findIndex(entry=>tick>=entry.start&&tick<entry.end);
 const index=found>=0?found:tick<order[0].start?0:order.length-1,barIndex=order[index].masterBar.index;
 return {barIndex,occurrenceIndex:order.slice(0,index).filter(entry=>entry.masterBar.index===barIndex).length};
}
