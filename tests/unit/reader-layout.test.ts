import {describe,it,expect} from 'vitest';
import {measureReaderLayout,hitTestPage,reconcileReaderPage,measureSpread} from '../../src/reader/layout';
it('极窄窗口保留最低排版宽度，通过阅读区横向滚动显示完整谱表',()=>{
 expect(measureReaderLayout(220,450,'single',1)).toMatchObject({width:440,notice:'窗口较窄，可在谱面内横向滚动'});
 expect(measureReaderLayout(300,450,'single',1.5)?.width).toBe(660);
});
import type {LayoutSnapshot,ReaderPage} from '../../src/core/contracts';
describe('连续谱页高度与双页对齐',()=>{
 const left:ReaderPage={index:0,top:0,bottom:180,systemIndices:[0],barIndices:[0]};
 const right:ReaderPage={index:1,top:200,bottom:320,systemIndices:[1],barIndices:[1]};
 const beat=(barIndex:number,y:number)=>({id:String(barIndex),barIndex,voiceIndex:0,beatIndex:0,bounds:{x:0,y,width:10,height:20}});
 it('单页只占实际内容高度，空组没有假留白',()=>{
  expect(measureSpread([left],[beat(0,80)])).toEqual({height:180,offsets:[0]});
  expect(measureSpread([],[])).toEqual({height:0,offsets:[]});
 });
 it('左右页首行六线谱对齐，组高由内容决定',()=>{
  expect(measureSpread([left,right],[beat(0,80),beat(1,220)])).toEqual({height:180,offsets:[0,60]});
  expect(measureSpread([left,right],[beat(0,20),beat(1,280)])).toEqual({height:240,offsets:[60,0]});
 });
 it('无节拍页不猜测谱线位置；零宽延音使用独立光标，忽略其他页及无高度几何',()=>{
  expect(measureSpread([left,right],[])).toEqual({height:180,offsets:[0,0]});
  expect(measureSpread([left,right],[{...beat(0,20),cursorBounds:{x:0,y:70,width:10,height:20}},beat(1,210),beat(99,0),{...beat(1,201),bounds:{x:0,y:201,width:0,height:0}}])).toEqual({height:180,offsets:[0,60]});
 });
});
const page:ReaderPage={index:0,top:100,bottom:300,systemIndices:[0],barIndices:[0]};
const snapshot:LayoutSnapshot={sessionId:'s',revision:2,width:400,height:800,systems:[],fragments:[],beats:[{id:'7',barIndex:0,voiceIndex:0,beatIndex:0,bounds:{x:30,y:140,width:40,height:50}},{id:'8',barIndex:1,voiceIndex:0,beatIndex:0,bounds:{x:100,y:350,width:20,height:20}}]};
describe('阅读器布局尺寸',()=>{
 it('桌面双页、窄窗口单页，明确双页也不能缩成不可读的两张',()=>{
  expect(measureReaderLayout(1280,800,'auto',1)).toMatchObject({columns:2,width:614,height:768});
  expect(measureReaderLayout(600,800,'auto',1)?.columns).toBe(1);
  expect(measureReaderLayout(600,800,'double',1)).toMatchObject({columns:1,notice:'窗口较窄，当前显示单页'});
  expect(measureReaderLayout(1280,800,'single',1)?.columns).toBe(1);
 });
 it('谱面放大时保持可读宽度，隐藏容器暂不排版',()=>{
  expect(measureReaderLayout(1000,800,'auto',1.5)?.columns).toBe(1);
  expect(measureReaderLayout(0,800,'auto',1)).toBeNull();expect(measureReaderLayout(100,0,'auto',1)).toBeNull();
  expect(()=>measureReaderLayout(100,100,'auto',0)).toThrow();expect(()=>measureReaderLayout(NaN,100,'auto',1)).toThrow();
 });
});
describe('谱页精确命中',()=>{
 it('只命中本页有效节拍矩形，不扩展到和弦或空白',()=>{
  expect(hitTestPage(snapshot,page,{x:40,y:150})?.beatId).toBe('7');
  for(const point of [{x:40,y:120},{x:10,y:150},{x:40,y:190},{x:70,y:150},{x:101,y:350},{x:-1,y:150},{x:400,y:150}])expect(hitTestPage(snapshot,page,point)).toBeNull();
 });
 it('无效和零面积几何不提供跳转，返回权威session和revision',()=>{
  expect(hitTestPage({...snapshot,beats:[]},page,{x:40,y:150})).toBeNull();
  expect(hitTestPage({...snapshot,beats:[{...snapshot.beats[0],bounds:{x:30,y:140,width:0,height:50}}]},page,{x:30,y:150})).toBeNull();
  expect(hitTestPage(snapshot,page,{x:40,y:150})).toMatchObject({sessionId:'s',revision:2,barIndex:0,voiceIndex:0,beatIndex:0,point:{x:40,y:150}});
 });
 it('重叠声部的键盘目标保留其明确beatId，不误选另一声部',()=>{
  const polyphonic={...snapshot,beats:[...snapshot.beats,{...snapshot.beats[0],id:'other',voiceIndex:1}]};
  expect(hitTestPage(polyphonic,page,{x:40,y:150},'other')?.beatId).toBe('other');
  expect(hitTestPage(polyphonic,page,{x:40,y:150},'unknown')).toBeNull();
 });
});
describe('重排后页面锚点',()=>{
 const pages=[{...page,index:0,barIndices:[0,1]},{...page,index:1,barIndices:[2,3]},{...page,index:2,barIndices:[4,5]}];
 it('跟随保留播放处，自由阅读保留当前阅读小节，不使用旧页码',()=>{
  expect(reconcileReaderPage(pages,2,'following',5,0)).toBe(2);
  expect(reconcileReaderPage(pages,2,'freeReading',5,2)).toBe(0);
  expect(reconcileReaderPage(pages,1,'freeReading',5,2)).toBe(1);
 });
 it('找不到位置、尚无位置及空谱时回到首组',()=>{
  expect(reconcileReaderPage(pages,2,'following',99,2)).toBe(0);
  expect(reconcileReaderPage(pages,2,'following',null,2)).toBe(0);
  expect(reconcileReaderPage([],2,'following',0,0)).toBe(0);
 });
});
