import {describe,it,expect} from 'vitest';
import {getTabSymbol} from '../../src/core/tab-symbols';
import {buildChordNoteLabels} from '../../src/engine/alphatab/chord-labels';
import {readYopuScore} from '../../src/sources/yopu/score';
import {convertYopuScore} from '../../src/engine/alphatab/yopu';
import {sourceBytes,minimalColumns} from '../fixtures/yopu';
import {midi,model,Settings} from '@coderline/alphatab';

describe('和弦指法内音用 X，其他品格用数字',()=>{
 it.each([model.BrushType.BrushUp,model.BrushType.BrushDown,model.BrushType.ArpeggioUp,model.BrushType.ArpeggioDown])('扫弦和琶音 %s 不叠加和弦 X，保留旋律品格、原演奏属性与 MIDI',brush=>{
  const source=readYopuScore(sourceBytes(minimalColumns(),['Cmaj7']));
  const first=source.tracks[0].staves[0].bars[0].voices[0].beats[0];
  first.notes[0].fields.string=4;first.notes[0].fields.fret=1;
  const score=convertYopuScore(source,'扫弦'),beat=score.tracks[0].staves[0].bars[0].voices[0].beats[0],note=beat.notes[0];
  beat.brushType=brush;
  const binary=()=>{const file=new midi.MidiFile();new midi.MidiFileGenerator(score,new Settings(),new midi.AlphaSynthMidiFileHandler(file)).generate();return JSON.stringify(file.tracks.map(t=>t.events));};
  const before=binary();expect(buildChordNoteLabels(score,0).get(note.id)?.symbol).toBe('');
  note.isGhost=true;expect(buildChordNoteLabels(score,0).get(note.id)?.symbol).toBe('');note.isGhost=false;
  expect(binary()).toBe(before);expect(note.fret).toBe(1);expect(note.isDead).toBe(false);expect(beat.brushType).toBe(brush);
  note.fret=2;expect(buildChordNoteLabels(score,0).get(note.id)?.symbol).toBe('2');
  note.fret=1;note.isDead=true;expect(buildChordNoteLabels(score,0).has(note.id)).toBe(false);
  note.isDead=false;note.harmonicType=model.HarmonicType.Natural;expect(buildChordNoteLabels(score,0).has(note.id)).toBe(false);
  note.harmonicType=model.HarmonicType.None;note.fret=0;beat.chord!.strings[6-note.string]=0;expect(buildChordNoteLabels(score,0).get(note.id)?.symbol).toBe('');
  beat.chordId=null;expect(buildChordNoteLabels(score,0).get(note.id)?.symbol).toBe('0');
 });
 it.each([model.BrushType.None])('普通分解和弦 %s 继续显示和弦 X',brush=>{
  const score=convertYopuScore(readYopuScore(sourceBytes(minimalColumns(),['Cmaj7'])),'分解');
  const beat=score.tracks[0].staves[0].bars[0].voices[0].beats[0],note=beat.notes[0];
  beat.brushType=brush;note.string=5;note.fret=1;
  expect(buildChordNoteLabels(score,0).get(note.id)?.symbol).toBe('X');
 });
 it('逐弦匹配源指法，包括空弦；不按音名猜测指法',()=>{
  expect(getTabSymbol(3,3)).toBe('X');expect(getTabSymbol(0,0)).toBe('X');
  expect(getTabSymbol(2,3)).toBe('2');expect(getTabSymbol(0,-1)).toBe('0');
  expect(getTabSymbol(12,undefined)).toBe('12');expect(getTabSymbol(-1,-1)).toBe('-1');
 });
 it('和弦沿音乐位置延续，换指法后重新匹配；标记不改变 MIDI 或闷音属性',()=>{
  const source=readYopuScore(sourceBytes(minimalColumns(),['Cmaj7']));
  const staff=source.tracks[0].staves[0],voice=staff.bars[0].voices[0];
  const first=voice.beats[0];first.notes[0].fields.string=4;first.notes[0].fields.fret=1;
  const melody=structuredClone(first);melody.fields.chord=null;melody.notes[0].fields.fret=2;
  const repeated=structuredClone(first);repeated.fields.chord=null;
  const next=structuredClone(first);next.fields.chord=1;
  const chord=structuredClone(staff.chords[0]);chord.strings[1].fret=2;chord.fields.name='另一指法';staff.chords.push(chord);
  voice.beats.push(melody,repeated,next);
  const score=convertYopuScore(source,'测试'),beats=score.tracks[0].staves[0].bars[0].voices[0].beats;
  const binary=()=>{const file=new midi.MidiFile();new midi.MidiFileGenerator(score,new Settings(),new midi.AlphaSynthMidiFileHandler(file)).generate();return JSON.stringify(file.tracks.map(t=>t.events));};
  const before=binary(),labels=buildChordNoteLabels(score,0);
  expect(beats.map(b=>labels.get(b.notes[0].id)?.symbol)).toEqual(['X','2','X','1']);
  expect(binary()).toEqual(before);expect(beats.every(b=>!b.notes[0].isDead)).toBe(true);
 });
 it('没有指法时保留数字，原闷音、泛音和隐藏音符保持原标记',()=>{
  const score=convertYopuScore(readYopuScore(sourceBytes(minimalColumns(),['Cmaj7'])),'测试');
  const beat=score.tracks[0].staves[0].bars[0].voices[0].beats[0],note=beat.notes[0];
  beat.chordId=null;expect(buildChordNoteLabels(score,0).get(note.id)?.symbol).toBe('3');
  for(const patch of [{isDead:true},{harmonicType:1},{isVisible:false}]){
   Object.assign(note,{isDead:false,harmonicType:0,isVisible:true},patch);expect(buildChordNoteLabels(score,0).has(note.id)).toBe(false);
  }
 });
});
