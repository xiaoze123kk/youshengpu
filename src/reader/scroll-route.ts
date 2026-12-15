import type {PerformanceStep,SystemGeometry} from '../core/contracts';

/** Break before these bars. The engine alone decides which endings are visited. */
export function routeBreaks(order:readonly PerformanceStep[]):number[]{
 const breaks=new Set<number>();
 for(let i=1;i<order.length;i++)if(order[i].barIndex!==order[i-1].barIndex+1){breaks.add(order[i-1].barIndex+1);breaks.add(order[i].barIndex);}
 const last=order.at(-1);if(last&&order.some(step=>step.barIndex>last.barIndex))breaks.add(last.barIndex+1);
 return [...breaks].sort((a,b)=>a-b);
}
export function splitRouteSystems(systems:readonly SystemGeometry[],order:readonly PerformanceStep[]):number[]{
 const breaks=new Set(routeBreaks(order)),counts:number[]=[];
 for(const row of systems){let count=0;for(const bar of row.barIndices){if(count&&breaks.has(bar)){counts.push(count);count=0;}count++;}if(count)counts.push(count);}
 return counts;
}
export interface RowVisit {start:number;end:number;systemIndex:number;}
export interface ScrollVisit extends RowVisit {top:number;bottom:number;left:number;column:number;}
export interface ScrollRoutePosition {visit:number;top:number;finished:boolean;}
export function buildRowVisits(order:readonly PerformanceStep[],systems:readonly SystemGeometry[]):RowVisit[]{
 if(!order.length)throw new Error('此曲谱没有可用的跟谱路线，请选择自由滚动');
 const rows=new Map(systems.flatMap(row=>row.barIndices.map(bar=>[bar,row] as const))),visits:RowVisit[]=[];
 for(let i=0;i<order.length;i++){
  const row=rows.get(order[i].barIndex);if(!row)throw new Error('无法找到跟谱位置，请重新排版或选择自由滚动');
  const previous=visits.at(-1),jump=i>0&&order[i].barIndex!==order[i-1].barIndex+1;
  if(jump&&(row.barIndices[0]!==order[i].barIndex||rows.get(order[i-1].barIndex)!.barIndices.at(-1)!==order[i-1].barIndex))throw new Error('跳转位置尚未正确分行，请重新排版或选择自由滚动');
  if(previous&&previous.systemIndex===row.index&&!jump)previous.end=i;
  else visits.push({start:i,end:i,systemIndex:row.index});
 }
 return visits;
}
/** Pixels describe reading motion, never musical time. All transitions consume route entries. */
export function advanceRoute(visits:readonly ScrollVisit[],position:ScrollRoutePosition,distance:number):ScrollRoutePosition{
 if(position.finished)return position;
 if(!visits[position.visit])return {...position,finished:true};
 let visit=position.visit,top=position.top+Math.max(0,distance);
 while(top>=visits[visit].bottom-24){
  const row=visits[visit],next=visits[visit+1];
  if(!next)return {visit,top:Math.max(0,row.top-24),finished:true};
  const overflow=top-(row.bottom-24);
  if(next.systemIndex!==row.systemIndex+1||next.column!==row.column)top=Math.max(0,next.top-24)+overflow;
  visit++;
 }
 return {visit,top,finished:false};
}
