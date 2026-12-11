import type {rendering} from '@coderline/alphatab';
const ns='http://www.w3.org/2000/svg';
/** Display-only arpeggio style: a fine, spacious wave and an open arrowhead.
 * Keep native direction, beat column, note range, and the independent rhythm stem. */
export function restyleArpeggios(root:HTMLElement,lookup:rendering.BoundsLookup,_x:number,y:number,scale:number):void {
 const beats=lookup.staffSystems.flatMap(s=>s.bars).flatMap(m=>m.bars).flatMap(b=>b.beats);
 for(const bounds of beats){
  const type=bounds.beat.brushType;if(type!==3&&type!==4)continue;
  const group=root.querySelector<SVGGElement>(`g.b${bounds.beat.id}`),notes=bounds.notes??[];if(!group||!notes.length)continue;
  const arrow=[...group.querySelectorAll<SVGPathElement>(':scope > path')].find(path=>/^\s*M[-\d., e]+L[-\d., e]+L[-\d., e]+z\s*$/i.test(path.getAttribute('d')??''));if(!arrow)continue;
  const values=arrow.getAttribute('d')!.match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi)!.map(Number),x=values[0],tip=values[1],up=type===4;
  const top=up?tip:Math.min(...notes.map(n=>n.noteHeadBounds.y))-y,bottom=up?Math.max(...notes.map(n=>n.noteHeadBounds.y+n.noteHeadBounds.h))-y:tip;
  if(bottom-top<8*scale)continue;
  const start=up?top+6*scale:top,end=up?bottom:bottom-6*scale;
  let d=`M${x},${start}`,position=start,side=1;
  while(position<end){
   const next=Math.min(end,position+6*scale),step=next-position,offset=side*3.2*scale;
   d+=` C${x+offset},${position+step/3} ${x+offset},${position+step*2/3} ${x},${next}`;position=next;side=-side;
  }
  const path=(className:string,d:string)=>{const element=document.createElementNS(ns,'path');element.setAttribute('class',className);element.setAttribute('d',d);element.setAttribute('fill','none');element.setAttribute('stroke','currentColor');element.setAttribute('stroke-width',String(.7*scale));element.setAttribute('stroke-linecap','round');element.setAttribute('stroke-linejoin','round');return element;};
  const base=tip+(up?6:-6)*scale;
  arrow.remove();for(const wave of group.querySelectorAll(':scope > g[transform]'))if(wave.getAttribute('transform')!.includes('rotate'))wave.remove();
  group.append(path('arpeggio-wave',d),path('arpeggio-arrow',`M${x-2.5*scale},${base} L${x},${tip} L${x+2.5*scale},${base}`));
 }
}
