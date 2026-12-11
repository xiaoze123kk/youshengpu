import type {model,rendering} from '@coderline/alphatab';
const ns='http://www.w3.org/2000/svg';
/** Join a source tuplet's consecutive tapped notes to its final release note.
 * Replace only the engine's self-tap arcs. All model links and MIDI stay intact. */
export function restyleTupletSlurs(root:HTMLElement,lookup:rendering.BoundsLookup,scale:number):void {
 const bounds=lookup.staffSystems.flatMap(s=>s.bars).flatMap(m=>m.bars).flatMap(b=>b.beats).flatMap(b=>b.notes??[]);
 const seen=new Set<model.TupletGroup>();
 for(const {note} of bounds){
  const tuplet=note.beat.tupletGroup;if(!tuplet||seen.has(tuplet)||!note.isLeftHandTapped)continue;seen.add(tuplet);
  const notes=tuplet.beats.map(b=>b.notes.find(n=>n.string===note.string));
  if(notes.length!==3||notes.some(n=>!n?.isVisible)||!notes[0]!.isLeftHandTapped||!notes[1]!.isLeftHandTapped||notes[2]!.isLeftHandTapped)continue;
  const texts=notes.map(n=>root.querySelector<SVGTextElement>(`g.b${n!.beat.id} text[data-note-id="${n!.id}"]`));if(texts.some(t=>!t))continue;
  const groups=texts.map(t=>t!.parentElement!);
  for(const group of groups.slice(0,2))for(const path of group.querySelectorAll(':scope > path')){
   const values=path.getAttribute('d')?.match(/-?\d+(?:\.\d+)?/g)?.map(Number),text=group.querySelector('text[data-note-id]')!;
   if(values?.length===14&&Math.abs(values[6]-Number(text.getAttribute('x')))<scale&&Math.abs(values[6]-values[0]-19.8*scale)<scale)path.remove();
  }
  const first=texts[0]!,last=texts[2]!,size=parseFloat(first.style.fontSize),x1=Number(first.getAttribute('x'))+size*.33,x2=Number(last.getAttribute('x'))+size*.33,y=Math.min(...texts.map(t=>Number(t!.getAttribute('y'))))-size*.8;
  const path=document.createElementNS(ns,'path'),h=8*scale,w=x2-x1;
  path.setAttribute('d',`M${x1},${y} C${x1+w*.25},${y-h} ${x2-w*.25},${y-h} ${x2},${y}`);path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width',String(.75*scale));path.setAttribute('class','tuplet-legato');groups[0].append(path);
 }
}
