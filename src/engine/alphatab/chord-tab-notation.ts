import type {model,rendering} from '@coderline/alphatab';
import {buildChordNoteLabels,type ChordNoteLabel} from './chord-labels';

/** SVG-only presentation adapter for alphaTab 1.9. Notes/MIDI are never rewritten.
 * Match text to the engine's note-head geometry, not string order or arbitrary numbers:
 * chord diagrams, finger numbers and lyrics must retain their original notation.
 */
export class ChordTabNotation {
  private observer:MutationObserver;
  private labels=new Map<string,Map<number,ChordNoteLabel>>();
  constructor(private host:HTMLElement,private bounds:()=>rendering.BoundsLookup|null){
    this.observer=new MutationObserver(()=>this.apply());
    this.observer.observe(host,{childList:true,subtree:true});
  }
  setScore(score:model.Score,trackIndex:number){
    this.labels.clear();
    for(const label of buildChordNoteLabels(score,trackIndex).values()){
      const key=`b${label.note.beat.id}`;
      if(!this.labels.has(key))this.labels.set(key,new Map());
      this.labels.get(key)!.set(label.note.id,label);
    }
  }
  apply(){
    const lookup=this.bounds(),surface=this.host.querySelector<HTMLElement>('.at-surface');
    if(!lookup?.isFinished||!surface)return;
    const origin=surface.getBoundingClientRect();
    for(const group of this.host.querySelectorAll<SVGGElement>('svg g[class]')){
      const key=[...group.classList].find(c=>/^b\d+$/.test(c)),labels=key?this.labels.get(key):undefined;
      if(!labels)continue;
      const beat=labels.values().next().value!.note.beat;
      for(const element of group.querySelectorAll<SVGTextElement>('text')){
        if(element.dataset.tabSymbol||!/^\(?\d+(?:\.\d+)?\)?$/.test(element.textContent||''))continue;
        const rect=element.getBoundingClientRect();if(!rect.width||!rect.height)continue;
        const note=lookup.getNoteAtPos(beat,rect.left+rect.width/2-origin.left,rect.top+rect.height/2-origin.top);
        const label=note?labels.get(note.id):undefined;if(!label)continue;
        element.dataset.tabSymbol=label.symbol;element.dataset.originalFret=String(label.note.fret);element.dataset.noteId=String(label.note.id);
        if(label.symbol===''){element.textContent='';element.classList.add('strummed-chord-tone');}
        else if(label.symbol==='X'){
          element.textContent=label.note.isGhost?'(X)':'X';
          element.classList.add('chord-tone');element.setAttribute('aria-label',`${label.chord} 和弦内音，第 ${label.note.string} 弦，原品格 ${label.note.fret}`);
        }
      }
    }
  }
  dispose(){this.observer.disconnect();this.labels.clear();}
}
