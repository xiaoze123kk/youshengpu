import type {model,rendering} from '@coderline/alphatab';
import type {LayoutSnapshot} from '../../core/contracts';
import {buildChordNoteLabels} from './chord-labels';
import {restyleChordDiagrams} from './chord-diagrams';

/** Annotate engine-owned SVG using SVG-local matrices, independent of the page's screen origin. */
export function annotateLayout(layout:LayoutSnapshot,score:model.Score,trackIndex:number,lookup:rendering.BoundsLookup,measurement:HTMLElement):LayoutSnapshot{
  const byBeat=new Map<string,ReturnType<typeof buildChordNoteLabels>>();
  for(const label of buildChordNoteLabels(score,trackIndex).values()){
    const key=`b${label.note.beat.id}`;let labels=byBeat.get(key);if(!labels){labels=new Map();byBeat.set(key,labels);}labels.set(label.note.id,label);
  }
  const fragments=layout.fragments.map(fragment=>{
    measurement.innerHTML=fragment.svg;
    restyleChordDiagrams(measurement);
    for(const group of measurement.querySelectorAll<SVGGElement>('g[class]')){
      const key=[...group.classList].find(name=>/^b\d+$/.test(name));const labels=key?byBeat.get(key):undefined;if(!labels)continue;
      const beat=labels.values().next().value!.note.beat;
      for(const text of group.querySelectorAll<SVGTextElement>('text')){
        if(!/^\(?\d+(?:\.\d+)?\)?$/.test(text.textContent||''))continue;
        const box=text.getBBox(),matrix=text.getCTM();if(!matrix||!box.width||!box.height)continue;
        const center=new DOMPoint(box.x+box.width/2,box.y+box.height/2).matrixTransform(matrix);
        const note=lookup.getNoteAtPos(beat,fragment.bounds.x+center.x,fragment.bounds.y+center.y),label=note?labels.get(note.id):undefined;
        if(!label)continue;text.dataset.tabSymbol=label.symbol;text.dataset.noteId=String(note!.id);text.dataset.originalFret=String(note!.fret);
        if(label.symbol==='X'){text.textContent=note!.isGhost?'(X)':'X';text.classList.add('chord-tone');}
      }
    }
    return {...fragment,svg:measurement.innerHTML};
  });
  measurement.replaceChildren();return {...layout,fragments};
}
