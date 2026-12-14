import {describe,it,expect} from 'vitest';
import {playbackCursorX} from '../../src/reader/playback-cursor';
import type {BeatGeometry,LayoutSnapshot,MusicPosition} from '../../src/core/contracts';

const beat:BeatGeometry={id:'a',barIndex:0,voiceIndex:0,beatIndex:0,bounds:{x:20,y:30,width:10,height:60},playbackBounds:{startX:25,endX:100}};
const next:BeatGeometry={...beat,id:'b',beatIndex:1,bounds:{...beat.bounds,x:110},playbackBounds:{startX:115,endX:180}};
const snapshot:LayoutSnapshot={sessionId:'s',revision:1,width:300,height:400,systems:[{index:0,top:0,bottom:100,barIndices:[0,1]},{index:1,top:100,bottom:200,barIndices:[2]}],beats:[beat,next],fragments:[]};
const position:MusicPosition={sessionId:'s',performanceIndex:0,occurrenceIndex:0,barIndex:0,staffIndex:0,trackIndex:0,voiceIndex:0,beatIndex:0,playbackTick:1200,milliseconds:100,duration:1000,playbackCursor:{beatId:'a',startTick:1000,endTick:1400,nextBeatId:'b'}};
describe('由引擎tick驱动的横向指针',()=>{
 it('同一个单音、多音或扫弦拍内持续向右移动，不等待下一拍',()=>{
  expect([1000,1100,1200,1300,1400].map(playbackTick=>playbackCursorX(snapshot,beat,{...position,playbackTick}))).toEqual([25,47.5,70,92.5,115]);
 });
 it('同一行跨小节滑到下一个拍的音符位置',()=>{
  const layout={...snapshot,beats:[beat,{...next,barIndex:1}]};expect(playbackCursorX(layout,beat,position)).toBe(70);
 });
 it('换行、反复、跳结尾及曲终只滑到当前拍末尾，不倒滑或穿越谱行',()=>{
  for(const beats of [[beat,{...next,barIndex:2}],[beat,{...next,playbackBounds:{startX:5,endX:15}}],[beat]])expect(playbackCursorX({...snapshot,beats},beat,position)).toBe(62.5);
  expect(playbackCursorX(snapshot,beat,{...position,playbackCursor:{...position.playbackCursor!,nextBeatId:undefined}})).toBe(62.5);
 });
 it('重复轮次按本遍tick区间计算，定位与暂停保持精确位置',()=>{
  expect(playbackCursorX(snapshot,beat,{...position,occurrenceIndex:1,performanceIndex:3,playbackTick:5200,playbackCursor:{...position.playbackCursor!,startTick:5000,endTick:5400}})).toBe(70);
 });
 it('越界tick钳制，缺少时序、无效区间、过期节拍或会话安全回退',()=>{
  expect(playbackCursorX(snapshot,beat,{...position,playbackTick:0})).toBe(25);
  expect(playbackCursorX(snapshot,beat,{...position,playbackTick:9000})).toBe(115);
  for(const p of [null,{...position,sessionId:'old'},{...position,playbackCursor:undefined},{...position,playbackTick:NaN},{...position,playbackCursor:{...position.playbackCursor!,beatId:'old'}},{...position,playbackCursor:{...position.playbackCursor!,endTick:1000}},{...position,playbackCursor:{...position.playbackCursor!,startTick:NaN}}])expect(playbackCursorX(snapshot,beat,p)).toBe(25);
 });
 it('旧布局、零宽延音及减少动态效果有稳定回退，不向左移动',()=>{
  const old={...beat,playbackBounds:undefined};expect(playbackCursorX(snapshot,old,position)).toBe(67.5);
  expect(playbackCursorX({...snapshot,beats:[old]},old,position)).toBe(25);
  expect(playbackCursorX(snapshot,{...old,bounds:{...old.bounds,width:0},cursorBounds:{...old.bounds,x:40,width:60}},position)).toBe(77.5);
  expect(playbackCursorX(snapshot,beat,position,true)).toBe(25);
  expect(playbackCursorX(snapshot,{...beat,playbackBounds:{startX:25,endX:10}},{...position,playbackCursor:{...position.playbackCursor!,nextBeatId:undefined}})).toBe(25);
 });
});
