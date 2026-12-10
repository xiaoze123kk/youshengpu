import type {model} from '@coderline/alphatab';
import {getTabSymbol} from '../../core/tab-symbols';

export interface ChordNoteLabel {symbol:string;chord:string|null;note:model.Note;}
export function buildChordNoteLabels(score:model.Score,trackIndex:number):Map<number,ChordNoteLabel>{
  const labels=new Map<number,ChordNoteLabel>();
  for(const staff of score.tracks[trackIndex].staves){
    const beats=staff.bars.flatMap(b=>b.voices).flatMap(v=>v.beats).sort((a,b)=>a.absoluteDisplayStart-b.absoluteDisplayStart);
    const changes=beats.filter(b=>b.hasChord);
    let index=0,chord:model.Chord|null=null;
    for(const beat of beats){
      while(index<changes.length&&changes[index].absoluteDisplayStart<=beat.absoluteDisplayStart)chord=changes[index++].chord;
      for(const note of beat.notes){
        if(!note.isVisible||note.isDead||note.harmonicType!==0)continue;
        labels.set(note.id,{note,symbol:getTabSymbol(note.fret,chord?.strings[staff.tuning.length-note.string]),chord:chord?.name??null});
      }
    }
  }
  return labels;
}
