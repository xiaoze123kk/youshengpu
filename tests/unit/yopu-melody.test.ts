import {describe,it,expect,vi} from 'vitest';
import {model,midi,Settings} from '@coderline/alphatab';
import {readYopuScore} from '../../src/sources/yopu/score';
import {convertYopuScore,createYopuDisplayScore} from '../../src/engine/alphatab/yopu';
import {bindDisplayScore} from '../../src/engine/alphatab/display-score';
import {minimalColumns,sourceBytes} from '../fixtures/yopu';

function fixture(){
 const source=readYopuScore(sourceBytes(minimalColumns(),['Cmaj7']));
 const vocal=structuredClone(source.tracks[0]);vocal.fields.name='Vocal';vocal.staves[0].fields.type=2;
 const beat=vocal.staves[0].bars[0].voices[0].beats[0];beat.fields.chord=null;beat.fields.duration=4;beat.lyrics=[{text:'原创'}];
 vocal.staves[0].bars[0].voices[0].beats=[beat,structuredClone(beat),structuredClone(beat)];
 const beats=vocal.staves[0].bars[0].voices[0].beats;
 beats[1].lyrics=[];beats[1].notes[0].fields.flags=32;beats[2].lyrics=[];beats[2].notes=[];beats[2].fields.duration=5;beats[2].fields.dots=1;
 source.tracks.push(vocal);return {source,vocal:vocal.staves[0]};
}
const events=(score:model.Score)=>{const file=new midi.MidiFile();new midi.MidiFileGenerator(score,new Settings(),new midi.AlphaSynthMidiFileHandler(file)).generate();return JSON.stringify(file.tracks.map(t=>t.events));};

describe('人声简谱保留原始旋律，独立于吉他播放模型',()=>{
 it('恢复独立人声谱表、原始节拍、数字音高、休止和延音；歌词位于旋律而非吉他节拍',()=>{
  const {source}=fixture(),original=structuredClone(source),playback=convertYopuScore(source,'原创'),before=events(playback);
  const display=createYopuDisplayScore(source,playback)!;
  expect(display).not.toBe(playback);expect(display.tracks[0].staves).toHaveLength(2);
  const [guitar,vocal]=display.tracks[0].staves;
  expect(guitar.showTablature).toBe(true);expect(guitar.showStandardNotation).toBe(false);
  expect(guitar.bars[0].voices[0].beats[0].lyrics).toEqual([]);
  expect(vocal.showNumbered).toBe(true);expect(vocal.showTablature).toBe(false);expect(vocal.showStandardNotation).toBe(false);
  const beats=vocal.bars[0].voices[0].beats;
  expect(beats.map(b=>b.duration)).toEqual([16,16,8]);expect(beats[2].dots).toBe(1);
  expect(beats[0].lyrics).toEqual(['原创']);expect(beats[0].notes[0].realValue).toBe(43);
  expect(beats[1].notes[0].isTieDestination).toBe(true);expect(beats[0].notes[0].tieDestination).toBe(beats[1].notes[0]);expect(beats[2].isRest).toBe(true);
  expect(guitar.bars[0].voices[0].beats[0].id).toBe(playback.tracks[0].staves[0].bars[0].voices[0].beats[0].id);
  expect(events(playback)).toBe(before);expect(playback.tracks[0].staves).toHaveLength(1);expect(source).toEqual(original);
 });
 it('支持直接记录音高的人声，保留变调与三连音，忽略重复声部',()=>{
  const {source,vocal}=fixture();vocal.tuning=[];vocal.fields.capo=0;vocal.fields.displayTransposition=12;
  const voice=vocal.bars[0].voices[0];voice.beats.splice(1);voice.beats[0].fields.tupletNumerator=3;voice.beats[0].fields.tupletDenominator=2;
  Object.assign(voice.beats[0].notes[0].fields,{string:-1,fret:-1,octave:5,tone:2});
  vocal.bars[0].voices.push(structuredClone(voice));
  const display=createYopuDisplayScore(source,convertYopuScore(source,'原创'))!,staff=display.tracks[0].staves[1];
  expect(staff.bars[0].voices).toHaveLength(1);expect(staff.bars[0].voices[0].beats[0].notes[0].realValue).toBe(62);
  expect(staff.displayTranspositionPitch).toBe(-12);expect(staff.bars[0].voices[0].beats[0].tupletNumerator).toBe(3);
 });
 it('简谱的虚拟弦品位是音高编码，允许超过吉他实际品位范围',()=>{
  const {source,vocal}=fixture();vocal.tuning=[12,12,12,12,12,12];
  vocal.bars[0].voices[0].beats[0].notes[0].fields.fret=59;vocal.bars[0].voices[0].beats[1].notes[0].fields.fret=59;
  const display=createYopuDisplayScore(source,convertYopuScore(source,'原创'))!;
  expect(display.tracks[0].staves[1].bars[0].voices[0].beats[0].notes[0].realValue).toBe(71);
 });
 it('简谱虚拟品位允许负偏移，仍按原始音高显示',()=>{
  const {source,vocal}=fixture();vocal.bars[0].voices[0].beats[0].notes[0].fields.fret=-4;
  const display=createYopuDisplayScore(source,convertYopuScore(source,'原创'))!;
  expect(display.tracks[0].staves[1].bars[0].voices[0].beats[0].notes[0].realValue).toBe(36);
 });
 it('一个歌词字延续到后续无歌词音符时保留连音弧，休止与下一歌词截断连音',()=>{
  const {source,vocal}=fixture(),beats=vocal.bars[0].voices[0].beats;
  beats[1].notes[0].fields.flags=0;beats[1].notes[0].fields.fret=5;
  const score=convertYopuScore(source,'原创'),display=createYopuDisplayScore(source,score)!,result=display.tracks[0].staves[1].bars[0].voices[0].beats;
  expect(result[0].notes[0].effectSlurDestination).toBe(result[1].notes[0]);expect(result[1].notes[0].effectSlurOrigin).toBe(result[0].notes[0]);
  beats[1].lyrics=[{text:'另一字'}];
  const separate=createYopuDisplayScore(source,score)!.tracks[0].staves[1].bars[0].voices[0].beats;
  expect(separate[0].notes[0].effectSlurDestination).toBeNull();
 });
 it('无旋律、无歌词、缺少完整小节或吉他自带歌词时不猜测旋律',()=>{
  for(const change of [(s:ReturnType<typeof fixture>)=>s.source.tracks.pop(),(s:ReturnType<typeof fixture>)=>{s.vocal.bars[0].voices[0].beats[0].lyrics=[];},(s:ReturnType<typeof fixture>)=>{s.vocal.bars=[];},(s:ReturnType<typeof fixture>)=>{s.vocal.bars[0].voices[0].beats.forEach(b=>b.notes=[]);},(s:ReturnType<typeof fixture>)=>{s.source.tracks[0].staves[0].bars[0].voices[0].beats[0].lyrics=[{text:'吉他原词'}];}]){
   const f=fixture();change(f);expect(createYopuDisplayScore(f.source,convertYopuScore(f.source,'原创'))).toBeUndefined();
  }
 });
 it('缺失人声声部的小节保留整小节空白，不挪动后续旋律',()=>{
  const {source,vocal}=fixture();source.masterBars.push(structuredClone(source.masterBars[0]));
  source.tracks[0].staves[0].bars.push(structuredClone(source.tracks[0].staves[0].bars[0]));vocal.bars.push(structuredClone(vocal.bars[0]));vocal.bars[0].voices=[];
  const display=createYopuDisplayScore(source,convertYopuScore(source,'原创'))!,bars=display.tracks[0].staves[1].bars;
  expect(bars[0].voices[0].beats[0].isEmpty).toBe(true);expect(bars[1].voices[0].beats[0].lyrics).toEqual(['原创']);
 });
 it('跳过打击乐歌词并支持普通旋律谱表，不把鼓点当成人声',()=>{
  const {source,vocal}=fixture(),drums=structuredClone(source.tracks[1]);drums.staves[0].fields.type=3;
  source.tracks.splice(1,0,drums);vocal.fields.type=0;
  const display=createYopuDisplayScore(source,convertYopuScore(source,'原创'))!;
  expect(display.tracks[0].staves[1].bars[0].voices[0].beats[0].lyrics).toEqual(['原创']);
 });
 it('查找六弦吉他时跳过其他弦数的谱表',()=>{
  const {source}=fixture(),other=structuredClone(source.tracks[0]);other.staves[0].tuning.splice(4);source.tracks.unshift(other);
  expect(createYopuDisplayScore(source,convertYopuScore(source,'原创'))!.tracks[0].staves).toHaveLength(2);
 });
 it('歌词声部前的空白声部不参与旋律显示',()=>{
  const {source,vocal}=fixture(),empty=structuredClone(vocal.bars[0].voices[0]);empty.beats.forEach(b=>b.lyrics=[]);vocal.bars[0].voices.unshift(empty);
  const staff=createYopuDisplayScore(source,convertYopuScore(source,'原创'))!.tracks[0].staves[1];
  expect(staff.bars[0].voices).toHaveLength(1);expect(staff.bars[0].voices[0].beats[0].lyrics).toEqual(['原创']);
 });
 it('渲染器始终使用显示模型，播放器仍持有原模型；清理后恢复原方法',()=>{
  const {source}=fixture(),playback=convertYopuScore(source,'原创'),display=createYopuDisplayScore(source,playback)!;
  const renderScore=vi.fn(),renderer={renderScore},release=bindDisplayScore(renderer,playback,display);
  renderer.renderScore(playback,[0]);expect(renderScore).toHaveBeenLastCalledWith(display,[0],undefined);
  const other=new model.Score();renderer.renderScore(other,[1]);expect(renderScore).toHaveBeenLastCalledWith(other,[1],undefined);
  release();expect(renderer.renderScore).toBe(renderScore);
 });
});
