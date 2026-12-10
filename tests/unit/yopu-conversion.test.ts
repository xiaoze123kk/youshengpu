import {describe,it,expect} from 'vitest';
import {readYopuPackage} from '../../src/sources/yopu/package';
import {convertYopuScore} from '../../src/engine/alphatab/yopu';
import {readYopuScore} from '../../src/sources/yopu/score';
import {minimalColumns,sourceBytes,packageBytes} from '../fixtures/yopu';

describe('有谱么到播放引擎',()=>{
 it('保留源指法、调弦、变调夹，正确转换弦序与八分音符',()=>{
  const bytes=sourceBytes({...minimalColumns(),46:[6]},['Cmaj7']);
  const pack=readYopuPackage(packageBytes(bytes));
  const score=convertYopuScore(readYopuScore(pack.bytes),pack.title);
  const staff=score.tracks[0].staves[0],beat=staff.bars[0].voices[0].beats[0];
  expect(score.title).toBe('原创测试');expect(staff.tuning).toEqual([64,59,55,50,45,40]);
  expect(staff.capo).toBe(3);expect(beat.duration).toBe(8);expect(beat.playbackDuration).toBe(480);
  expect(beat.notes[0].string).toBe(1);expect(beat.notes[0].realValue).toBe(46);
  expect(beat.chord?.strings).toEqual([0,1,0,2,3,-1]);expect(beat.chord?.name).toBe('Cmaj7');
 });
 it('保留三连音、反复、不同结尾与拍号',()=>{
  const score=convertYopuScore(readYopuScore(sourceBytes({...minimalColumns(),60:[6],73:[4],137:[1],119:[4],85:[2],123:[6],50:[8]},['Cmaj7'])),'测试');
  expect(score.masterBars[0]).toMatchObject({isRepeatStart:true,repeatCount:2,alternateEndings:1,timeSignatureNumerator:3,timeSignatureDenominator:4});
  expect(score.tracks[0].staves[0].bars[0].voices[0].beats[0].playbackDuration).toBe(320);
 });
 it('保留来源中的负值变调参数及实际音高',()=>{
  const score=convertYopuScore(readYopuScore(sourceBytes({...minimalColumns(),46:[1]},['Cmaj7'])),'测试');
  expect(score.tracks[0].staves[0].capo).toBe(-1);
  expect(score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].realValue).toBe(42);
 });
 it('拒绝无吉他轨、无音符、坏品位、错小节数及缺失和弦',()=>{
  const patches:Record<number,number[]>[]=[{58:[1]},{104:[0],6:[],30:[]},{6:[202]},{99:[0]},{57:[3]}];
  for(const patch of patches)expect(()=>convertYopuScore(readYopuScore(sourceBytes({...minimalColumns(),...patch},['Cmaj7'])),'测试')).toThrow();
 });
 it('校验包版本、来源、大小、编码与数据完整性',()=>{
  const valid=JSON.parse(new TextDecoder().decode(packageBytes(sourceBytes(minimalColumns(),['Cmaj7']))));
  for(const patch of [{version:2},{source:{...valid.source,id:'wrong'}},{content:{...valid.content,data:'?'}},{content:{...valid.content,encoding:'utf8'}},{schema:'other'}])expect(()=>readYopuPackage(new TextEncoder().encode(JSON.stringify({...valid,...patch})))).toThrow();
  expect(()=>readYopuPackage(Uint8Array.of(255))).toThrow();
  expect(()=>readYopuPackage(new Uint8Array(20*1024*1024+1))).toThrow();
  expect(()=>readYopuPackage(new Uint8Array())).toThrow();
  expect(()=>readYopuPackage(new TextEncoder().encode(JSON.stringify({...valid,content:{...valid.content,data:'AB=='}})))).toThrow('编码损坏');
  expect(readYopuPackage(new TextEncoder().encode(JSON.stringify({...valid,metadata:{}}))).title).toBe('有谱么曲谱');
 });
 it('读取分段、变速、歌词、摇把、弯音与重复和弦，整个演奏结构交给引擎',()=>{
  const source=readYopuScore(sourceBytes(minimalColumns(),['Cmaj7']));
  source.fields.artist='原创';source.masterBars[0].section={marker:'A',text:'主歌',offset:0};
  source.masterBars[0].automations=[{type:0,value:72,ratio:0,flags:0},{type:1,value:10,ratio:0,flags:0}];
  const beat=source.tracks[0].staves[0].bars[0].voices[0].beats[0];
  beat.lyrics=[{text:'原创歌词'}];beat.whammy=[{offset:0,value:0},{offset:60,value:0}];
  beat.automations=[{type:1,value:12,ratio:0,flags:0}];
  beat.notes[0].bends=[{offset:0,value:0},{offset:60,value:0}];
  const score=convertYopuScore(source,'测试');
  expect(score.tempo).toBe(72);expect(score.masterBars[0].section?.text).toBe('主歌');
  expect(score.tracks[0].staves[0].bars[0].voices[0].beats[0].lyrics).toEqual(['原创歌词']);
  source.masterBars[0].section={marker:null,text:null};source.masterBars[0].automations=[];beat.lyrics=[{text:null}];
  source.tracks[0].staves[0].chords[0].fields.name='';beat.fields.chord=null;
  expect(convertYopuScore(source,'测试').masterBars[0].section?.marker).toBe('');
 });
 it('保留延音线与超长音符；装饰音借时仍保持声部总时长',()=>{
  const source=readYopuScore(sourceBytes(minimalColumns(),['Cmaj7'])),voice=source.tracks[0].staves[0].bars[0].voices[0],beat=voice.beats[0];
  const tie=structuredClone(beat);tie.notes[0].fields.flags=32;tie.notes[0].fields.fret=-1;tie.fields.chord=null;voice.beats.push(tie);
  expect(convertYopuScore(source,'测试').tracks[0].staves[0].bars[0].voices[0].beats[1].notes[0].isTieDestination).toBe(true);
  for(const value of [9,10]){beat.fields.duration=value;expect(convertYopuScore(source,'测试').tracks[0].staves[0].bars[0].voices[0].beats[0].duration).toBe(value===9?-2:-4);}
  beat.fields.duration=5;tie.notes[0].fields.flags=0;tie.notes[0].fields.fret=3;beat.fields.grace=1;
  const beats=convertYopuScore(source,'测试').tracks[0].staves[0].bars[0].voices[0].beats;
  expect(beats.reduce((n,b)=>n+b.playbackDuration,0)).toBe(480);
 });
 it('字段越界时停止转换，不生成貌似可播放的结果',()=>{
  const source=()=>readYopuScore(sourceBytes(minimalColumns(),['Cmaj7']));
  const mutations:((s:ReturnType<typeof source>)=>void)[]=[
   s=>{s.tracks[0].staves[0].tuning[0]=-1;},s=>{s.fields.tempo=0;},s=>{s.fields.tempo=1001;},
   ...[1.5,0,65].map(v=>(s:ReturnType<typeof source>)=>{s.masterBars[0].fields.numerator=v;}),
   s=>{s.masterBars[0].fields.denominator=3;},
   ...[1.5,-1,33].map(v=>(s:ReturnType<typeof source>)=>{s.masterBars[0].fields.repeatCount=v;}),
   ...[1.5,-1,256].map(v=>(s:ReturnType<typeof source>)=>{s.masterBars[0].fields.alternateEndings=v;}),
   ...[1.5,-2,25].map(v=>(s:ReturnType<typeof source>)=>{s.tracks[0].staves[0].fields.capo=v;}),
   s=>{s.tracks[0].staves[0].bars[0].voices=[];},s=>{s.tracks[0].staves[0].bars[0].voices[0].beats=[];},
   ...[0,1001].map(v=>(s:ReturnType<typeof source>)=>{s.masterBars[0].automations=[{type:0,value:v,ratio:0,flags:0}];}),
   ...[-1,2].map(v=>(s:ReturnType<typeof source>)=>{s.masterBars[0].automations=[{type:0,value:72,ratio:v,flags:0}];}),
   s=>{s.tracks[0].staves[0].bars[0].voices[0].beats[0].fields.dots=3;},
   s=>{s.tracks[0].staves[0].bars[0].voices[0].beats[0].fields.tupletNumerator=3;},
   s=>{const f=s.tracks[0].staves[0].bars[0].voices[0].beats[0].fields;f.tupletNumerator=65;f.tupletDenominator=2;},
   s=>{s.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0].fields.fret=-1;},
  ];
  for(const mutate of mutations){const data=source();mutate(data);expect(()=>convertYopuScore(data,'测试')).toThrow('转换失败');}
 });
});
