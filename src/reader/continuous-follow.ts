import type {PerformanceStep} from '../core/contracts';
/** Bound one visit to a row using the engine's expanded order, including partial visits. */
export function performedLineSpan(order:readonly PerformanceStep[],performanceIndex:number,barIndices:readonly number[]):{startTick:number;endTick:number;nextBarIndex:number|null}|null {
 const current=order[performanceIndex];if(!current||!barIndices.includes(current.barIndex))return null;
 let first=performanceIndex,last=performanceIndex;
 while(first>0&&barIndices.includes(order[first-1].barIndex)&&order[first-1].barIndex+1===order[first].barIndex)first--;
 while(last+1<order.length&&barIndices.includes(order[last+1].barIndex)&&order[last].barIndex+1===order[last+1].barIndex)last++;
 const startTick=order[first].startTick,endTick=order[last].endTick;
 return endTick>startTick?{startTick,endTick,nextBarIndex:order[last+1]?.barIndex??null}:null;
}
/** Scroll only to a position already reported by the engine; never predict musical time. */
export function continuousScrollTarget(top:number,bottom:number,nextTop:number|null,progress:number,beatTop:number,beatBottom:number,height:number,maxScroll:number):number {
 const end=nextTop!==null&&nextTop>top?nextTop:bottom;
 const desired=top+(end-top)*Math.min(1,Math.max(0,progress))-height/3;
 const visible=Math.max(beatBottom-height+12,Math.min(beatTop-12,desired));
 return Math.min(maxScroll,Math.max(0,visible));
}
