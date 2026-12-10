import {describe,it,expect} from 'vitest';
import {readYopuScore} from '../../src/sources/yopu/score';
import {minimalColumns,sourceBytes} from '../fixtures/yopu';
describe('有谱么内部乐谱读取',()=>{
  it('从分列二进制读取小节、原始调弦、品位、节奏和和弦，不改动输入',()=>{
    const bytes=sourceBytes(minimalColumns(),['Cmaj7']);const copy=new Uint8Array(bytes);
    const score=readYopuScore(bytes);
    expect(score.masterBars).toHaveLength(1);
    const staff=score.tracks[0].staves[0];
    expect(staff.tuning).toEqual([40,45,50,55,59,64]);
    expect(staff.chords[0].fields.name).toBe('Cmaj7');
    expect(staff.chords[0].strings.map(s=>s.fret)).toEqual([0,1,0,2,3,-1]);
    const beat=staff.bars[0].voices[0].beats[0];
    expect(beat.fields.duration).toBe(5);expect(beat.fields.chord).toBe(0);
    expect(beat.notes[0].fields).toMatchObject({fret:3,string:0});
    expect(bytes).toEqual(copy);
  });
  it.each([new Uint8Array(),Uint8Array.of(2),Uint8Array.of(1,128),Uint8Array.of(1,0,1,104,9,1)])('拒绝损坏或未知版本 %j',bytes=>expect(()=>readYopuScore(bytes)).toThrow());
  it('拒绝超大结构、坏字符串索引和缺少播放结构',()=>{
    expect(()=>readYopuScore(sourceBytes({...minimalColumns(),52:[10001]}))).toThrow();
    expect(()=>readYopuScore(sourceBytes({...minimalColumns(),116:[1]}))).toThrow();
    expect(()=>readYopuScore(sourceBytes({}))).toThrow();
  });
  it('拒绝截断字段、错误枚举和重复分列',()=>{
    expect(()=>readYopuScore(sourceBytes({...minimalColumns(),40:[2]}))).toThrow();
    expect(()=>readYopuScore(sourceBytes({...minimalColumns(),35:[99]}))).toThrow();
    expect(()=>readYopuScore(Uint8Array.of(1,0,2,104,1,1,104,1,1))).toThrow();
  });
  it('读取分段、变速、歌词、弯音和横按，空引用保留为空',()=>{
    const c:Record<number,number[]>={...minimalColumns(),47:[1],71:[1],111:[0],140:[1],16:[0],27:[144],32:[0],36:[1],63:[0],136:[0],109:[0],90:[0],15:[1],9:[0],45:[0],61:[2],10:[1],5:[1],87:[30],54:[0],131:[1],49:[1],125:[1],105:[0],135:[0],18:[1],122:[0],130:[4],25:[1],103:[2],57:[0],116:[0]};
    const s=readYopuScore(sourceBytes(c,['原创歌词']));
    expect(s.masterBars[0].section).toEqual({marker:'原创歌词',text:null,offset:0});
    expect(s.masterBars[0].automations[0].value).toBe(72);
    const staff=s.tracks[0].staves[0],beat=staff.bars[0].voices[0].beats[0];
    expect(staff.chords[0].barres).toEqual([1]);expect(beat.fields.chord).toBeNull();
    expect(beat.notes[0].bends[0].value).toBe(2);expect(beat.lyrics[0].text).toBe('原创歌词');
  });
  it('支持浮点数分列，拒绝 NaN 和截断浮点字段',()=>{
    const base=sourceBytes(minimalColumns(),['Cmaj7']);
    // One extra stream. The synthetic fixture has a one-byte string/stream count.
    const streamCountOffset=1+1+1+5;
    // tag 235 = 117 * 2 + 1 is a two-byte varint (235,1).
    const add=(value:number,length=8)=>{const bytes=new Uint8Array(base.length+3+length);bytes.set(base);bytes[streamCountOffset]++;bytes.set([235,1,length],base.length);const data=new Uint8Array(8);new DataView(data.buffer).setFloat64(0,value,true);bytes.set(data.subarray(0,length),base.length+3);return bytes;};
    expect(readYopuScore(add(72.5)).fields.tempo).toBe(72.5);
    expect(()=>readYopuScore(add(NaN))).toThrow();expect(()=>readYopuScore(add(1,4))).toThrow();
  });
  it('拒绝过量字符串/分列、非法整数、残留字段与尾随数据',()=>{
    for(const bytes of [new Uint8Array(8*1024*1024+1),Uint8Array.of(1,129,128,4),Uint8Array.of(1,0,129,4),Uint8Array.of(1,...Array(8).fill(128)),Uint8Array.of(1,...Array(8).fill(255)),Uint8Array.of(1,0,0,9),sourceBytes({...minimalColumns(),6:[6,8]},['Cmaj7'])])expect(()=>readYopuScore(bytes)).toThrow();
  });
});
