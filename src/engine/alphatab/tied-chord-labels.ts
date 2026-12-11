import type {rendering} from '@coderline/alphatab';
import type {ChordNoteLabel} from './chord-labels';
const ns='http://www.w3.org/2000/svg';
/** alphaTab leaves intra-bar tie destinations blank. Show their chord X as a
 * pale continuation, using native note bounds without changing ties or MIDI. */
export function restoreTiedChordLabels(root:HTMLElement,lookup:rendering.BoundsLookup,labels:Map<number,ChordNoteLabel>,x:number,y:number,width:number,height:number):void {
 const notes=lookup.staffSystems.flatMap(s=>s.bars).flatMap(m=>m.bars).flatMap(b=>b.beats).flatMap(b=>b.notes??[]);
 for(const bounds of notes){
  const note=bounds.note,label=labels.get(note.id);if(!note.isTieDestination||label?.symbol!=='X')continue;
  const box=bounds.noteHeadBounds;
  if(box.x<x||box.x>x+width||box.y<y||box.y>y+height)continue;
  let group=root.querySelector<SVGGElement>(`g.b${note.beat.id}`);
  if(!group){const svg=root.querySelector('svg');if(!svg)continue;group=document.createElementNS(ns,'g');group.setAttribute('class','b'+note.beat.id);svg.append(group);}
  const existing=group.querySelector<SVGTextElement>(`text[data-note-id="${note.id}"]`);
  if(existing){existing.classList.add('chord-tone-tied');existing.setAttribute('opacity','.38');continue;}
  const size=box.h||notes.find(other=>other.note.beat.voice.bar===note.beat.voice.bar&&other.noteHeadBounds.h>0)?.noteHeadBounds.h;if(!size)continue;
  const cx=box.x+box.w/2-x,cy=box.y+box.h/2-y;
  const blank=document.createElementNS(ns,'rect');blank.setAttribute('x',String(cx-size*.45));blank.setAttribute('y',String(cy-size*.5));blank.setAttribute('width',String(size*.9));blank.setAttribute('height',String(size+6*size/14));blank.setAttribute('fill','#fff');blank.setAttribute('class','tied-chord-gap');
  const text=document.createElementNS(ns,'text');text.textContent='X';text.setAttribute('x',String(cx));text.setAttribute('y',String(cy));text.setAttribute('text-anchor','middle');text.setAttribute('opacity','.38');text.setAttribute('class','chord-tone chord-tone-tied');text.setAttribute('data-note-id',String(note.id));text.setAttribute('data-original-fret',String(note.fret));text.setAttribute('data-tab-symbol','X');text.setAttribute('style',`font:${size}px Arial, sans-serif;dominant-baseline:middle;stroke:none`);
  group.append(blank,text);
 }
}

/** Native rhythm stems are painted after beat groups, so a white rectangle
 * inside the note group cannot hide them. Shorten the actual stem geometry. */
export function separateTiedStems(root:HTMLElement,scale:number):void {
 for(const text of root.querySelectorAll<SVGTextElement>('text.chord-tone-tied')){
  const box=text.getBBox(),bottom=box.y+box.height,cutoff=bottom+Math.max(4,5*scale);
  for(const stem of text.closest('svg')!.querySelectorAll<SVGRectElement>(':scope > rect')){
   const x=Number(stem.getAttribute('x')),top=Number(stem.getAttribute('y')),width=Number(stem.getAttribute('width')),height=Number(stem.getAttribute('height')),end=top+height;
   if(width>2*scale||height<box.height||x<box.x||x>box.x+box.width||top<box.y||top>=cutoff||end<=cutoff)continue;
   stem.setAttribute('y',String(cutoff));stem.setAttribute('height',String(end-cutoff));stem.setAttribute('data-tied-stem',text.getAttribute('data-note-id')!);
  }
 }
}
