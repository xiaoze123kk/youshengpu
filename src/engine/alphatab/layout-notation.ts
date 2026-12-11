import type {model,rendering} from '@coderline/alphatab';
import type {LayoutSnapshot} from '../../core/contracts';
import {buildChordNoteLabels} from './chord-labels';
import {restyleArpeggios} from './arpeggio-notation';
import {restyleTupletSlurs} from './tuplet-slurs';
import {restoreTiedChordLabels,separateTiedStems} from './tied-chord-labels';
import {restyleChordDiagrams} from './chord-diagrams';
import {lyricFontSize} from './reader-typography';
import {restyleNumberedNotation} from './numbered-notation';

/** Annotate engine-owned SVG using SVG-local matrices, independent of the page's screen origin. */
export function annotateLayout(layout:LayoutSnapshot,score:model.Score,trackIndex:number,lookup:rendering.BoundsLookup,measurement:HTMLElement,scale=1):LayoutSnapshot{
  const byBeat=new Map<string,ReturnType<typeof buildChordNoteLabels>>();
  const melodyBeats=new Set(score.tracks[trackIndex].staves.filter(s=>s.showNumbered).flatMap(s=>s.bars).flatMap(b=>b.voices).flatMap(v=>v.beats).map(b=>`b${b.id}`));
  const lyrics=new Set(score.tracks[trackIndex].staves.flatMap(staff=>staff.bars).flatMap(bar=>bar.voices).flatMap(voice=>voice.beats).flatMap(beat=>beat.lyrics??[]));
  const chordLabels=buildChordNoteLabels(score,trackIndex);
  for(const label of chordLabels.values()){
    const key=`b${label.note.beat.id}`;let labels=byBeat.get(key);if(!labels){labels=new Map();byBeat.set(key,labels);}labels.set(label.note.id,label);
  }
  let headerLeft:number|undefined;
  for(const fragment of layout.fragments){
    measurement.innerHTML=fragment.svg;
    const tuning=[...measurement.querySelectorAll('text')].find(text=>text.textContent?.includes('Standard Tuning'));
    if(tuning){headerLeft=fragment.bounds.x+Number(tuning.getAttribute('x'));break;}
  }
  const firstSystem=layout.systems[0];
  const fragments=layout.fragments.map(fragment=>{
    measurement.innerHTML=fragment.svg;
    // Align first-system annotations with the tuning header; later tempo changes stay at their beats.
    if(headerLeft!==undefined&&firstSystem&&fragment.bounds.y<=firstSystem.top&&fragment.bounds.y+fragment.bounds.height>firstSystem.top){
      const left=headerLeft-fragment.bounds.x;
      const capo=[...measurement.querySelectorAll('text')].find(text=>text.textContent?.startsWith('Capo. fret'));
      if(capo)capo.setAttribute('x',String(left));
      const tempo=[...measurement.querySelectorAll('text')].find(text=>/^\s*=\s*\d+/.test(text.textContent??''));
      const symbol=tempo?.previousElementSibling;
      if(tempo&&symbol?.classList.contains('at')){
        const matrix=(symbol as SVGGElement).transform.baseVal.consolidate()?.matrix;
        if(matrix){const delta=left-matrix.e-(symbol as SVGGElement).getBBox().x;symbol.setAttribute('transform','translate('+delta+' 0) '+(symbol.getAttribute('transform')??''));tempo.setAttribute('x',String(Number(tempo.getAttribute('x'))+delta));}
      }
    }
    restyleChordDiagrams(measurement,scale);
    // alphaTab 1.9's hanging baseline lets Chinese fallback glyphs rise above
    // the reserved lyric band and leak into the preceding page. Align their
    // actual top with the band's top, preserving other engine annotations.
    for(const text of measurement.querySelectorAll<SVGTextElement>('text')){
      const referenceFont=text.style.fontFamily.includes('SimSun');
      const lyricFont=referenceFont||text.style.fontFamily==='Arial, sans-serif'||text.style.fontFamily==='Georgia, serif';
      if(lyrics.has(text.textContent!)&&text.parentElement?.tagName.toLowerCase()==='svg'&&lyricFont&&Math.abs(parseFloat(text.style.fontSize)-(referenceFont?lyricFontSize:12)*scale)<.01){
        text.style.setProperty('dominant-baseline','text-before-edge');text.style.fontStyle='normal';
      }
    }
    for(const group of measurement.querySelectorAll<SVGGElement>('g[class]')){
      if([...group.classList].some(name=>melodyBeats.has(name)))group.classList.add('yopu-melody');
      const key=[...group.classList].find(name=>/^b\d+$/.test(name));const labels=key?byBeat.get(key):undefined;if(!labels)continue;
      const beat=labels.values().next().value!.note.beat;
      for(const text of group.querySelectorAll<SVGTextElement>('text')){
        if(!/^\(?\d+(?:\.\d+)?\)?$/.test(text.textContent||''))continue;
        const box=text.getBBox(),matrix=text.getCTM();if(!matrix||!box.width||!box.height)continue;
        const center=new DOMPoint(box.x+box.width/2,box.y+box.height/2).matrixTransform(matrix);
        const note=lookup.getNoteAtPos(beat,fragment.bounds.x+center.x,fragment.bounds.y+center.y),label=note?labels.get(note.id):undefined;
        if(!label)continue;text.dataset.tabSymbol=label.symbol;text.dataset.noteId=String(note!.id);text.dataset.originalFret=String(note!.fret);
        if(label.symbol===''){text.textContent='';text.classList.add('strummed-chord-tone');}
        else if(label.symbol==='X'){text.textContent=note!.isGhost?'(X)':'X';text.classList.add('chord-tone');}
      }
    }
    restoreTiedChordLabels(measurement,lookup,chordLabels,fragment.bounds.x,fragment.bounds.y,fragment.bounds.width,fragment.bounds.height);
    restyleArpeggios(measurement,lookup,fragment.bounds.x,fragment.bounds.y,scale);
    separateTiedStems(measurement,scale);
    restyleTupletSlurs(measurement,lookup,scale);
    restyleNumberedNotation(measurement,scale);
    return {...fragment,svg:measurement.innerHTML};
  });
  measurement.replaceChildren();return {...layout,fragments};
}
