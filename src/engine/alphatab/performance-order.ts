interface PerformedBar {start:number;end:number;masterBar:{index:number};}
/** Musical bar numbers may repeat; locate their occurrence from the authoritative playback tick. */
export function locatePerformance(order:readonly PerformedBar[],tick:number):{barIndex:number;occurrenceIndex:number} {
 if(!order.length)return {barIndex:0,occurrenceIndex:0};
 const found=order.findIndex(entry=>tick>=entry.start&&tick<entry.end);
 const index=found>=0?found:tick<order[0].start?0:order.length-1,barIndex=order[index].masterBar.index;
 return {barIndex,occurrenceIndex:order.slice(0,index).filter(entry=>entry.masterBar.index===barIndex).length};
}
