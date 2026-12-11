import {describe,it,expect} from 'vitest';
import {midi,Settings} from '@coderline/alphatab';
import {readYopuScore} from '../../src/sources/yopu/score';
import {convertYopuScore} from '../../src/engine/alphatab/yopu';
import {minimalColumns,sourceBytes} from '../fixtures/yopu';

function fixture(){
 const source=readYopuScore(sourceBytes(minimalColumns(),['Cmaj7']));
 const guitar=source.tracks[0].staves[0],beat=guitar.bars[0].voices[0].beats[0];
 guitar.bars[0].voices[0].beats=Array.from({length:6},()=>structuredClone(beat));
 const vocal=structuredClone(source.tracks[0]);vocal.fields.name='人声';vocal.staves[0].fields.type=2;
 source.tracks.push(vocal);return {source,guitar,vocal:vocal.staves[0]};
}
const lyrics=(score:ReturnType<typeof convertYopuScore>)=>score.tracks[0].staves[0].bars.map(b=>b.voices[0].beats.map(b=>b.lyrics));
const midiEvents=(score:ReturnType<typeof convertYopuScore>)=>{
 const file=new midi.MidiFile();new midi.MidiFileGenerator(score,new Settings(),new midi.AlphaSynthMidiFileHandler(file)).generate();
 return JSON.stringify(file.tracks.map(t=>t.events));
};

describe('有谱么人声歌词投影到吉他谱',()=>{
 it('把人声轨歌词按小节内时值对齐，保留前奏空白、全部歌词及原有 MIDI',()=>{
  const {source,vocal}=fixture(),beats=vocal.bars[0].voices[0].beats;
  beats[2].lyrics=[{text:'原创甲'},{text:'第二段'}];beats[4].lyrics=[{text:'原创乙'}];
  const original=structuredClone(source),withoutVocals=structuredClone(source);withoutVocals.tracks.pop();
  const score=convertYopuScore(source,'原创');
  expect(lyrics(score)[0]).toEqual([[],[],['原创甲','第二段'],[],['原创乙'],[]]);
  expect(score.tracks).toHaveLength(1);expect(source).toEqual(original);
  expect(midiEvents(score)).toBe(midiEvents(convertYopuScore(withoutVocals,'原创')));
 });
 it('按附点和连音定位，吉他长音内的多字保留顺序与分段行号',()=>{
  const {source,guitar,vocal}=fixture(),g=guitar.bars[0].voices[0].beats,v=vocal.bars[0].voices[0].beats;
  g.splice(3);g.forEach(b=>b.fields.duration=6); // quarter notes
  v[0].fields.dots=1;v[1].fields.duration=4; // dotted eighth + sixteenth
  v[1].lyrics=[{text:'甲'},{text:null}];v[2].lyrics=[{text:'乙'},{text:'副歌'}];
  v[2].fields.tupletNumerator=3;v[2].fields.tupletDenominator=2;
  v[3].lyrics=[{text:'丙'},{text:'续'}];
  expect(lyrics(convertYopuScore(source,'原创'))[0]).toEqual([['甲',''],['乙 丙','副歌 续'],[]]);
 });
 it('吉他自带歌词时保留原行，不重复叠加其他轨；无歌词时不生成文字',()=>{
  const {source,guitar,vocal}=fixture();
  expect(lyrics(convertYopuScore(source,'原创'))[0].flat()).toEqual([]);
  guitar.bars[0].voices[0].beats[1].lyrics=[{text:'吉他原词'}];vocal.bars[0].voices[0].beats[1].lyrics=[{text:'人声重复词'}];
  expect(lyrics(convertYopuScore(source,'原创'))[0][1]).toEqual(['吉他原词']);
 });
 it('只选一个有歌词的声部与谱表，忽略空白歌词和小节数量不匹配的轨道',()=>{
  const {source,vocal}=fixture(),bar=vocal.bars[0],empty=structuredClone(bar.voices[0]);
  empty.beats[0].lyrics=[{text:'  '}];bar.voices.unshift(empty);
  bar.voices[1].beats[2].lyrics=[{text:'原词'}];
  const duplicate=structuredClone(source.tracks[1]);source.tracks.push(duplicate);
  const mismatch=structuredClone(duplicate);mismatch.staves[0].bars.push(structuredClone(bar));source.tracks.unshift(mismatch);
  expect(lyrics(convertYopuScore(source,'原创'))[0][2]).toEqual(['原词']);
 });
 it('缺少对应人声声部的小节保留空白，整小节休止不跨小节挪动歌词',()=>{
  const {source,guitar,vocal}=fixture();
  source.masterBars.push(structuredClone(source.masterBars[0]));guitar.bars.push(structuredClone(guitar.bars[0]));vocal.bars.push(structuredClone(vocal.bars[0]));
  vocal.bars[0].voices=[];
  const voice=vocal.bars[1].voices[0];voice.beats[0].lyrics=[{text:'第二小节'}];
  expect(lyrics(convertYopuScore(source,'原创'))).toEqual([Array.from({length:6},()=>[]),[['第二小节'],[],[],[],[],[]]]);
  vocal.bars[0].voices=[structuredClone(voice)];const rest=vocal.bars[0].voices[0];rest.beats.splice(1);rest.beats[0].notes=[];rest.beats[0].lyrics=[];rest.beats[0].fields.duration=8;
  expect(lyrics(convertYopuScore(source,'原创'))[1][0]).toEqual(['第二小节']);
 });
 it.each([9,10])('保留超长时值 %s 后的歌词，装饰音不消耗谱面时间',value=>{
  const {source,vocal}=fixture(),v=vocal.bars[0].voices[0].beats;
  v[0].fields.duration=value;v[0].lyrics=[{text:'长音'}];v[1].lyrics=[{text:'后续'}];
  expect(lyrics(convertYopuScore(source,'原创'))[0][5]).toEqual(['后续']);
  v[0].fields.grace=1;v[1].fields.dots=2;v[2].lyrics=[{text:'附点后'}];
  expect(lyrics(convertYopuScore(source,'原创'))[0].slice(0,2)).toEqual([['长音 后续'],['附点后']]);
 });
 it('无普通节拍的装饰音小节不把歌词错误投向其他小节',()=>{
  const {source,guitar,vocal}=fixture();
  guitar.bars[0].voices[0].beats.forEach(b=>b.fields.grace=1);vocal.bars[0].voices[0].beats[0].lyrics=[{text:'词'}];
  expect(lyrics(convertYopuScore(source,'原创'))[0].flat()).toEqual([]);
 });
});
