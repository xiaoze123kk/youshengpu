// @vitest-environment jsdom
import React,{createRef} from 'react';
import {render,fireEvent,act,cleanup} from '@testing-library/react';
import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {ReaderView,type ReaderViewHandle} from '../../src/reader/ReaderView';
import type {LayoutSnapshot,MusicPosition} from '../../src/core/contracts';
import type {ReaderLayoutRequest} from '../../src/reader/layout-scheduler';

let resize:(width:number,height:number)=>void;
beforeEach(()=>{
 vi.stubGlobal('ResizeObserver',class{constructor(callback:ResizeObserverCallback){resize=(width,height)=>callback([{contentRect:{width,height}} as ResizeObserverEntry],this as unknown as ResizeObserver);}observe(){resize(1000,232);}disconnect(){}});
 vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){const width=Number(this.style.width.replace('px',''))||474;return {x:10,y:20,left:10,top:20,right:10+width,bottom:820,width,height:800,toJSON(){}};});
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
const position=(barIndex:number):MusicPosition=>({sessionId:'s',barIndex,performanceIndex:barIndex,voiceIndex:0,beatIndex:0,staffIndex:0,trackIndex:0,occurrenceIndex:0,playbackTick:barIndex*960,milliseconds:0,duration:1000});
function layout(request:ReaderLayoutRequest):LayoutSnapshot{return {sessionId:request.sessionId,revision:request.revision,width:request.width,height:720,systems:Array.from({length:4},(_,index)=>({index,top:index*180,bottom:(index+1)*180,barIndices:[index]})),beats:Array.from({length:4},(_,index)=>({id:String(index+1),barIndex:index,voiceIndex:0,beatIndex:0,bounds:{x:30,y:index*180+50,width:40,height:30}})),fragments:[{id:'all',bounds:{x:0,y:0,width:request.width,height:720},svg:'<svg><text data-tab-symbol="X">X</text></svg>'}]};}
function setup(continuous=false){
 const onLayoutRequest=vi.fn(),onHit=vi.fn(),onManualNavigation=vi.fn(),onPageInfo=vi.fn(),ref=createRef<ReaderViewHandle>();
 const props={ref,continuous,sessionId:'s',snapshot:null as LayoutSnapshot|null,position:position(0),followMode:'following' as const,mode:'auto' as const,scale:1,preparing:false,onLayoutRequest,onHit,onManualNavigation,onPageInfo};
 const view=render(React.createElement(ReaderView,props));return {...view,props,ref,onLayoutRequest,onHit,onManualNavigation,onPageInfo};
}
describe('真实谱页React承载',()=>{
 it('浏览器缩放保留分行与分页，真正改变窗口尺寸后恢复适配',()=>{
  vi.stubGlobal('devicePixelRatio',1);vi.stubGlobal('innerWidth',1200);vi.stubGlobal('innerHeight',900);
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  const count=test.onLayoutRequest.mock.calls.length;
  for(const zoom of [.8,1.25,1.5,2,1]){
   vi.stubGlobal('devicePixelRatio',zoom);vi.stubGlobal('innerWidth',1200/zoom);vi.stubGlobal('innerHeight',900/zoom);
   act(()=>resize(1200/zoom-200,900/zoom-100));
   expect(test.onLayoutRequest).toHaveBeenCalledTimes(count);
  }
  vi.stubGlobal('innerWidth',1000);act(()=>resize(800,232));
  expect(test.onLayoutRequest).toHaveBeenCalledTimes(count+1);
  expect(test.onLayoutRequest.mock.calls.at(-1)![0].width).not.toBe(request.width);
 });
 it('浏览器缩放暂停阅读运动，侧栏布局变化后重新适配当前可用宽度',()=>{
  vi.stubGlobal('devicePixelRatio',1);vi.stubGlobal('innerWidth',1200);vi.stubGlobal('innerHeight',900);
  const test=setup(true),snapshot=layout(test.onLayoutRequest.mock.calls.at(-1)![0]),onInteractionStart=vi.fn();
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,onInteractionStart,layoutContext:'panel'}));
  const count=test.onLayoutRequest.mock.calls.length;
  vi.stubGlobal('devicePixelRatio',.8);vi.stubGlobal('innerWidth',1500);vi.stubGlobal('innerHeight',1125);
  act(()=>resize(1300,900));act(()=>resize(1290,890));
  expect(test.onLayoutRequest).toHaveBeenCalledTimes(count);expect(onInteractionStart).toHaveBeenCalledOnce();
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,onInteractionStart,layoutContext:'no-panel'}));
  act(()=>resize(1400,900));expect(test.onLayoutRequest.mock.calls.at(-1)![0].width).toBe(674);
  const latest=test.onLayoutRequest.mock.calls.length;
  act(()=>resize(0,0));expect(test.onLayoutRequest).toHaveBeenCalledTimes(latest);
 });
 it.each([30,900])('专注布局重排按可见节拍恢复纵横阅读锚点，不把程序恢复当作手动操作（拍高%i）',(beatHeight)=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request),region=test.getByRole('region');
  let top=300,left=300;
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
   const isBeat=this.classList.contains('reader-beat-hit'),x=isBeat?10+left-region.scrollLeft:10,y=isBeat?20+top-region.scrollTop:20;
   return {x,y,left:x,top:y,right:x+(isBeat?40:474),bottom:y+(isBeat?beatHeight:800),width:isBeat?40:474,height:isBeat?beatHeight:800,toJSON(){}};
  });
  const props={...test.props,snapshot,followMode:'freeReading' as const};test.rerender(React.createElement(ReaderView,props));
  region.scrollTop=120;region.scrollLeft=200;act(()=>test.ref.current!.preserveReadingAnchor());
  act(()=>resize(800,432));top=600;left=700;
  const latest=test.onLayoutRequest.mock.calls.at(-1)![0];test.rerender(React.createElement(ReaderView,{...props,snapshot:layout(latest)}));
  expect(region.scrollTop).toBe(420);expect(region.scrollLeft).toBe(600);
  test.onManualNavigation.mockClear();fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
 });
 it('准备、跟随、没有可见节拍时不保存锚点，换会话不沿用旧位置',()=>{
  const test=setup(true);act(()=>test.ref.current!.preserveReadingAnchor());
  const request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  act(()=>test.ref.current!.preserveReadingAnchor());
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,followMode:'freeReading'}));
  const original=vi.mocked(HTMLElement.prototype.getBoundingClientRect).getMockImplementation()!;
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){const rect=original.call(this);return this.classList.contains('reader-beat-hit')?{...rect,top:-50,bottom:-20}:rect;});
  act(()=>test.ref.current!.preserveReadingAnchor());
  test.rerender(React.createElement(ReaderView,{...test.props,sessionId:'',snapshot:null}));expect(test.queryAllByRole('article')).toHaveLength(0);
 });
 it.each(['换会话','节拍消失'])('保存锚点后%s，丢弃过期映射并保持阅读器可用',reason=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request),region=test.getByRole('region');
  const props={...test.props,snapshot,followMode:'freeReading' as const};test.rerender(React.createElement(ReaderView,props));
  act(()=>test.ref.current!.preserveReadingAnchor());
  let nextProps=props;
  if(reason==='换会话'){nextProps={...props,sessionId:'next'};test.rerender(React.createElement(ReaderView,nextProps));}else act(()=>resize(800,432));
  const latest=test.onLayoutRequest.mock.calls.at(-1)![0],next=layout(latest);if(reason==='节拍消失')next.beats=[];
  test.rerender(React.createElement(ReaderView,{...nextProps,snapshot:next}));expect(region.dataset.readerPreparing).toBe('false');
  expect(region.scrollTop).toBe(0);
 });
 it('恢复阅读锚点同时更新页码，下一次翻页基于恢复后的页组',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  const base=vi.mocked(HTMLElement.prototype.getBoundingClientRect).getMockImplementation()!;
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
   const rect=base.call(this);if(!this.classList.contains('reader-beat-hit'))return rect;
   return this.dataset.beatId==='3'?{...rect,top:100,bottom:130}:{...rect,top:-100,bottom:-50};
  });
  const props={...test.props,snapshot,followMode:'freeReading' as const};test.rerender(React.createElement(ReaderView,props));
  act(()=>test.ref.current!.preserveReadingAnchor());act(()=>resize(800,232));
  test.rerender(React.createElement(ReaderView,{...props,snapshot:layout(test.onLayoutRequest.mock.calls.at(-1)![0])}));
  expect(test.onPageInfo.mock.calls.at(-1)![0].visiblePages).toEqual([2]);
  act(()=>test.ref.current!.turn(1));expect(test.onPageInfo.mock.calls.at(-1)![0].visiblePages).toEqual([3]);
 });
 it('同拍引擎tick更新直接移动指针，保留SVG与点击区域，不另设音乐计时器',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  snapshot.beats[0]={...snapshot.beats[0],playbackBounds:{startX:35,endX:120}};
  snapshot.beats.push({...snapshot.beats[0],id:'next',beatIndex:1,playbackBounds:{startX:135,endX:200}});
  const props={...test.props,snapshot,position:{...position(0),playbackCursor:{beatId:'1',startTick:0,endTick:400,nextBeatId:'next'}}};
  test.rerender(React.createElement(ReaderView,props));
  const marker=test.container.querySelector<HTMLElement>('.reader-current-beat')!,svg=test.container.querySelector('svg'),hit=test.getByLabelText('跳到第 1 小节第 1 拍');
  expect(marker.style.left).toBe('35px');
  test.rerender(React.createElement(ReaderView,{...props,position:{...props.position,playbackTick:200}}));
  expect(marker.style.left).toBe('85px');expect(marker.style.width).toBe('2px');expect(marker.dataset.beatId).toBe('1');
  expect(test.container.querySelector('svg')).toBe(svg);expect(test.getByLabelText('跳到第 1 小节第 1 拍')).toBe(hit);expect(hit.style.left).toBe('30px');
  test.rerender(React.createElement(ReaderView,{...props,position:{...props.position,playbackTick:300},scale:1.5}));expect(marker.style.left).toBe('110px');
  test.rerender(React.createElement(ReaderView,{...props,position:{...props.position,playbackTick:100}}));expect(marker.style.left).toBe('60px');
 });
 it('弹唱的手动翻页仍移动到目标页组并暂停，减少动态效果时同拍保持静止',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  vi.spyOn(HTMLElement.prototype,'clientHeight','get').mockReturnValue(232);
  vi.spyOn(HTMLElement.prototype,'offsetTop','get').mockImplementation(function(this:HTMLElement){return Number(this.dataset.firstPage||0)*116;});
  vi.stubGlobal('matchMedia',vi.fn(()=>({matches:true})));vi.stubGlobal('requestAnimationFrame',vi.fn());
  const order=[0,1,2,3].map((barIndex,performanceIndex)=>({barIndex,performanceIndex,occurrenceIndex:0,startTick:performanceIndex*100,endTick:(performanceIndex+1)*100}));
  const props={...test.props,snapshot,lineFollow:true,performanceOrder:order,followPlaying:true};
  test.rerender(React.createElement(ReaderView,props));const region=test.getByRole('region'),before=region.scrollTop;
  test.rerender(React.createElement(ReaderView,{...props,position:{...position(0),playbackTick:20}}));expect(region.scrollTop).toBe(before);expect(requestAnimationFrame).not.toHaveBeenCalled();
  act(()=>test.ref.current!.turn(1));expect(region.scrollTop).toBe(232);expect(test.onManualNavigation).toHaveBeenCalled();
 });
 it('同一音乐会话恢复到新引擎实例时重新提交布局，保留音乐位置和单调修订号',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,position:position(2)}));
  const count=test.onLayoutRequest.mock.calls.length;
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,position:position(2),layoutGeneration:1}));
  expect(test.onLayoutRequest).toHaveBeenCalledTimes(count+1);
  const next=test.onLayoutRequest.mock.calls.at(-1)![0];expect(next.sessionId).toBe(request.sessionId);expect(next.revision).toBeGreaterThan(request.revision);
 });
 it('按下节拍先暂停进度，保持布局直到点击或实际滚动，避免窄屏目标移位',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request),onInteractionStart=vi.fn();
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,lineFollow:true,onInteractionStart}));
  const region=test.getByRole('region');test.onManualNavigation.mockClear();
  fireEvent.pointerDown(region);fireEvent.touchStart(region);expect(onInteractionStart).toHaveBeenCalledTimes(2);expect(test.onManualNavigation).not.toHaveBeenCalled();
  fireEvent.wheel(region);expect(test.onManualNavigation).toHaveBeenCalledOnce();
 });
 it('弹唱跟谱的滚轮、键盘和触摸操作通知暂停，卸载后不再通知',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,lineFollow:true}));
  const region=test.getByRole('region');test.onManualNavigation.mockClear();
  fireEvent.wheel(region);fireEvent.touchStart(region);fireEvent.keyDown(region,{key:'PageDown'});expect(test.onManualNavigation).toHaveBeenCalledTimes(3);
  fireEvent.keyDown(region,{key:'a'});expect(test.onManualNavigation).toHaveBeenCalledTimes(3);
  test.unmount();fireEvent.wheel(region);expect(test.onManualNavigation).toHaveBeenCalledTimes(3);
 });
 it('拖动及松手都只等比例缩放，保留原分行和页面宽度',()=>{
  vi.useFakeTimers();
  try{
   const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
   test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));const count=test.onLayoutRequest.mock.calls.length;
   test.rerender(React.createElement(ReaderView,{...test.props,snapshot,scale:1.37,scaleAdjusting:true}));
   expect(test.container.querySelector<HTMLElement>('.reader-pages')!.style.zoom).toBe('1.37');
   expect(test.queryByText('正在重新排版…')).toBeNull();expect(test.onLayoutRequest).toHaveBeenCalledTimes(count);
   act(()=>vi.advanceTimersByTime(1000));expect(test.onLayoutRequest).toHaveBeenCalledTimes(count);
   test.rerender(React.createElement(ReaderView,{...test.props,snapshot,scale:1.37,scaleAdjusting:false}));
   act(()=>vi.advanceTimersByTime(150));const next=test.onLayoutRequest.mock.calls.at(-1)![0];expect(next.scale).toBe(1);expect(test.onLayoutRequest).toHaveBeenCalledTimes(count);
   expect(test.queryByText('正在重新排版…')).toBeNull();
   test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(next),scale:1.37,scaleAdjusting:false}));
   expect(test.container.querySelector<HTMLElement>('.reader-pages')!.style.zoom).toBe('1.37');expect(test.getByRole('region').dataset.readerPreparing).toBe('false');
  }finally{vi.useRealTimers();}
 });
 it('连续滚轮缩放不触发自动填充或重排',()=>{
  vi.useFakeTimers();
  try{
   const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
   test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));const count=test.onLayoutRequest.mock.calls.length;
   for(const scale of [1.01,1.02,1.03]){test.rerender(React.createElement(ReaderView,{...test.props,snapshot,scale}));act(()=>vi.advanceTimersByTime(50));}
   expect(test.onLayoutRequest).toHaveBeenCalledTimes(count);expect(test.container.querySelector<HTMLElement>('.reader-pages')!.style.zoom).toBe('1.03');
   act(()=>vi.advanceTimersByTime(150));expect(test.onLayoutRequest).toHaveBeenCalledTimes(count);expect(test.onLayoutRequest.mock.calls.at(-1)![0].scale).toBe(1);
  }finally{vi.useRealTimers();}
 });
 it('缩放中的视口偏移同比例保留，程序滚动不会暂停跟随',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));const region=test.getByRole('region');
  region.scrollTop=120;test.onManualNavigation.mockClear();
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,scale:1.5,scaleAdjusting:true}));
  expect(region.scrollTop).toBe(180);fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
 });
 it('未完成一次缩放又拖回原尺寸时仍不闪重排提示',()=>{
  vi.useFakeTimers();
  try{
   const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
   test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
   test.rerender(React.createElement(ReaderView,{...test.props,snapshot,scale:1.5}));act(()=>vi.advanceTimersByTime(150));
   test.rerender(React.createElement(ReaderView,{...test.props,snapshot,scale:1}));
   expect(test.queryByText('正在重新排版…')).toBeNull();
   act(()=>vi.advanceTimersByTime(150));const latest=test.onLayoutRequest.mock.calls.at(-1)![0];
   expect(test.queryByText('正在重新排版…')).toBeNull();
   test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(latest),scale:1}));expect(test.getByRole('region').dataset.readerPreparing).toBe('false');
  }finally{vi.useRealTimers();}
 });
 it('自由阅读跨连续重排保持逻辑锚点，手动翻页才选择新锚点',()=>{
  const test=setup();
  const longLayout=(request:ReaderLayoutRequest):LayoutSnapshot=>({...layout(request),height:1440,systems:Array.from({length:8},(_,index)=>({index,top:index*180,bottom:(index+1)*180,barIndices:[index]})),beats:Array.from({length:8},(_,index)=>({id:String(index+1),barIndex:index,voiceIndex:0,beatIndex:0,bounds:{x:30,y:index*180+50,width:40,height:30}}))});
  const renderLatest=(followMode:'following'|'freeReading'='freeReading',positionBar=0)=>{const request=test.onLayoutRequest.mock.calls.at(-1)![0];test.rerender(React.createElement(ReaderView,{...test.props,followMode,position:position(positionBar),snapshot:longLayout(request)}));};
  renderLatest('following');act(()=>test.ref.current!.turn(1));renderLatest();expect(test.getByLabelText('第 3 页曲谱')).toBeTruthy();
  act(()=>resize(1000,432));renderLatest();expect(test.getByLabelText('跳到第 3 小节第 1 拍')).toBeTruthy();
  act(()=>resize(1000,232));renderLatest();expect(test.getByLabelText('第 3 页曲谱')).toBeTruthy();
  act(()=>test.ref.current!.turn(1));renderLatest();expect(test.getByLabelText('第 5 页曲谱')).toBeTruthy();
  act(()=>resize(1000,432));renderLatest();act(()=>resize(1000,232));renderLatest();expect(test.getByLabelText('第 5 页曲谱')).toBeTruthy();
  renderLatest('following',6);expect(test.getByLabelText('第 7 页曲谱')).toBeTruthy();
  act(()=>test.ref.current!.turn(-1));renderLatest('freeReading',6);
  act(()=>resize(1000,432));renderLatest('freeReading',6);act(()=>resize(1000,232));renderLatest('freeReading',6);expect(test.getByLabelText('第 5 页曲谱')).toBeTruthy();
 });
 it('零宽延音保留独立光标且能页内跟随，光标区不会成为seek命中区',()=>{
  vi.spyOn(HTMLElement.prototype,'offsetTop','get').mockImplementation(function(this:HTMLElement){return this.classList.contains('reader-current-beat')?300:0;});
  vi.spyOn(HTMLElement.prototype,'offsetHeight','get').mockImplementation(function(this:HTMLElement){return this.classList.contains('reader-current-beat')?30:0;});
  vi.spyOn(HTMLElement.prototype,'clientHeight','get').mockImplementation(function(this:HTMLElement){return this.classList.contains('reader-paper')?200:0;});
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  snapshot.beats[0]={...snapshot.beats[0],bounds:{x:30,y:50,width:0,height:30},cursorBounds:{x:70,y:150,width:40,height:30}};
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  const cursor=test.container.querySelector<HTMLElement>('.reader-current-beat')!;
  expect(cursor.style.left).toBe('70px');expect(cursor.style.top).toBe('150px');expect(cursor.style.width).toBe('40px');expect(cursor.style.height).toBe('30px');expect(cursor.dataset.beatId).toBe('1');
  expect(test.queryByLabelText('跳到第 1 小节第 1 拍')).toBeNull();
  expect(test.getByLabelText('第 1 页曲谱').scrollTop).toBe(130);
  fireEvent.click(cursor,{clientX:90,clientY:180,detail:1});expect(test.onHit).not.toHaveBeenCalled();
 });
 it('普通拍仍使用原几何与SVG音符高亮',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  snapshot.fragments[0].svg='<svg><g class="b1"><text>X</text></g><g class="b2"><text>1</text></g></svg>';
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  const cursor=test.container.querySelector<HTMLElement>('.reader-current-beat')!;
  expect(cursor.style.left).toBe('30px');expect(cursor.style.width).toBe('40px');expect(test.container.querySelector('g.b1.reader-note-current')).toBeTruthy();
  fireEvent.click(test.getByLabelText('跳到第 1 小节第 1 拍'));expect(test.onHit.mock.calls[0][0].beatId).toBe('1');
 });
 it('播放时同时显示覆盖当前小节的区域和指向当前音符的指针',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  snapshot.beats[0]={...snapshot.beats[0],barBounds:{x:12,y:20,width:180,height:90}};
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  const bar=test.container.querySelector<HTMLElement>('.reader-current-bar')!;
  expect(bar).toBeTruthy();
  expect(bar.style.left).toBe('12px');expect(bar.style.top).toBe('20px');
  expect(bar.style.width).toBe('180px');expect(bar.style.height).toBe('90px');
  const beat=test.container.querySelector<HTMLElement>('.reader-current-beat')!;
  expect(beat).toBeTruthy();expect(beat.style.left).toBe('30px');expect(beat.style.width).toBe('40px');
 });
 it('申请单页尺寸，显示完整页组；谱面点击与空白分开',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0];test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(request)}));
  expect(test.getAllByRole('article')).toHaveLength(2);expect(test.getByLabelText('第 1 页曲谱')).toBeTruthy();
  fireEvent.click(test.getByLabelText('跳到第 1 小节第 1 拍'));expect(test.onHit.mock.calls[0][0]).toMatchObject({beatId:'1',revision:request.revision});
  fireEvent.click(test.getByLabelText('第 1 页曲谱'),{clientX:11,clientY:21,detail:1});expect(test.onHit).toHaveBeenCalledOnce();
 });
 it('连续重排保留旧谱，禁用定位；过期session和revision不覆盖',()=>{
  const test=setup(),first=test.onLayoutRequest.mock.calls.at(-1)![0],original=layout(first);test.rerender(React.createElement(ReaderView,{...test.props,snapshot:original}));
  act(()=>resize(600,432));const latest=test.onLayoutRequest.mock.calls.at(-1)![0];
  expect(test.getAllByRole('article')).toHaveLength(2);fireEvent.click(test.getByLabelText('跳到第 1 小节第 1 拍'));expect(test.onHit).not.toHaveBeenCalled();
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot:{...original,sessionId:'old'}}));expect(test.getAllByRole('article')).toHaveLength(2);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot:original}));expect(test.getAllByRole('article')).toHaveLength(2);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(latest)}));expect(test.getAllByRole('article')).toHaveLength(1);
 });
 it('自由阅读保留锚点，播放位置更新不拉回；返回播放处不seek',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0];test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(request)}));
  act(()=>test.ref.current!.turn(1));expect(test.onManualNavigation).toHaveBeenCalledOnce();expect(test.getByLabelText('第 3 页曲谱')).toBeTruthy();
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(request),followMode:'freeReading',position:position(0)}));
  act(()=>resize(600,432));const latest=test.onLayoutRequest.mock.calls.at(-1)![0];test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(latest),followMode:'freeReading',position:position(0)}));
  expect(test.getByLabelText('第 2 页曲谱')).toBeTruthy();act(()=>test.ref.current!.returnToPosition());expect(test.getByLabelText('第 1 页曲谱')).toBeTruthy();expect(test.onHit).not.toHaveBeenCalled();
 });
 it('关闭曲谱清空旧谱；空布局不显示可翻的假页',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0];test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(request)}));
  test.rerender(React.createElement(ReaderView,{...test.props,sessionId:'',snapshot:null,position:null}));expect(test.queryAllByRole('article')).toHaveLength(0);expect(test.getByText('打开一首曲谱，开始练习')).toBeTruthy();
  test.rerender(React.createElement(ReaderView,test.props));const next=test.onLayoutRequest.mock.calls.at(-1)![0];test.rerender(React.createElement(ReaderView,{...test.props,snapshot:{...layout(next),systems:[],beats:[]}}));expect(test.onPageInfo.mock.calls.at(-1)![0].canNext).toBe(false);
 });
 it('播放跨组随行，busy时不接受翻页和seek；同尺寸不重复请求',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,position:position(3)}));expect(test.getByLabelText('第 4 页曲谱')).toBeTruthy();
  const count=test.onLayoutRequest.mock.calls.length;act(()=>resize(1000,232));expect(test.onLayoutRequest).toHaveBeenCalledTimes(count);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,position:position(3),preparing:true}));act(()=>test.ref.current!.turn(-1));act(()=>test.ref.current!.returnToPosition());expect(test.getByLabelText('第 4 页曲谱')).toBeTruthy();expect(test.onManualNavigation).not.toHaveBeenCalled();
 });
 it('指针按页内坐标定位，右边界和和弦上方空白不命中',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0];test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(request)}));
  const paper=test.getByLabelText('第 1 页曲谱');fireEvent.click(paper,{clientX:50,clientY:80,detail:1});expect(test.onHit.mock.calls[0][0].point).toEqual({x:40,y:60});
  fireEvent.click(paper,{clientX:50,clientY:40,detail:1});fireEvent.click(paper,{clientX:80,clientY:80,detail:1});expect(test.onHit).toHaveBeenCalledOnce();
 });
 it('键盘按下的声部beat不被重叠几何的另一声部替代',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);snapshot.beats.push({...snapshot.beats[0],id:'other',voiceIndex:1});test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  fireEvent.click(test.getAllByLabelText('跳到第 1 小节第 1 拍')[1]);expect(test.onHit.mock.calls[0][0]).toMatchObject({beatId:'other',voiceIndex:1});
 });
 it('同小节同声部的不同谱表高亮使用实际staff身份',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  snapshot.beats[0]={...snapshot.beats[0],trackIndex:0,staffIndex:1};snapshot.beats.push({...snapshot.beats[0],id:'staff-zero',staffIndex:0});
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));expect(test.container.querySelector('[data-current-beat="true"]')?.getAttribute('data-beat-id')).toBe('staff-zero');
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,position:{...position(0),staffIndex:1}}));expect(test.container.querySelector('[data-current-beat="true"]')?.getAttribute('data-beat-id')).toBe('1');
 });
 it('排版错误停止loading保留旧面且禁hit，重试申请新revision',()=>{
  const test=setup(),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));act(()=>resize(600,432));
  const failed=test.onLayoutRequest.mock.calls.at(-1)![0];test.rerender(React.createElement(ReaderView,{...test.props,snapshot,layoutError:'排版失败'}));
  expect(test.getByRole('region').getAttribute('aria-busy')).toBe('false');expect(test.getAllByRole('article')).toHaveLength(2);expect(test.queryByText('正在重新排版…')).toBeNull();
  fireEvent.click(test.getByLabelText('跳到第 1 小节第 1 拍'));expect(test.onHit).not.toHaveBeenCalled();
  act(()=>test.ref.current!.retryLayout());const retry=test.onLayoutRequest.mock.calls.at(-1)![0];expect(retry.revision).toBeGreaterThan(failed.revision);expect(retry.width).toBe(failed.width);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(retry),layoutError:null}));expect(test.getAllByRole('article')).toHaveLength(1);fireEvent.click(test.getByLabelText('跳到第 1 小节第 1 拍'));expect(test.onHit).toHaveBeenCalledOnce();
 });
});

describe('连续滚动阅读',()=>{
 it('实际双页使用组内均衡结果，最后五行分成三行和两行',()=>{
  const test=setup(true);act(()=>resize(1000,432));const request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  snapshot.systems=Array.from({length:13},(_,index)=>({index,top:index*100,bottom:index*100+90,barIndices:[index]}));snapshot.height=1290;
  snapshot.beats=Array.from({length:13},(_,index)=>({id:String(index),barIndex:index,voiceIndex:0,beatIndex:0,bounds:{x:30,y:index*100+20,width:40,height:30}}));
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  expect(test.getAllByRole('article').map(p=>p.querySelectorAll('.reader-beat-hit').length)).toEqual([4,4,3,2]);
  expect(test.onPageInfo.mock.calls.at(-1)![0].pageCount).toBe(4);
 });
 it('右页补齐首行位置后，鼠标仍命中原来的音乐坐标',()=>{
  const bounds=vi.mocked(HTMLElement.prototype.getBoundingClientRect).getMockImplementation()!;
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){const rect=bounds.call(this);return this.classList.contains('reader-page-content')?{...rect,top:20+Number.parseFloat(this.style.top||'0')}:rect;});
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  snapshot.beats[0].bounds.y=100;snapshot.beats[1].bounds.y=220;
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  expect(test.getByLabelText('第 2 页曲谱').querySelector<HTMLElement>('.reader-page-content')!.style.top).toBe('60px');
  fireEvent.click(test.getByLabelText('跳到第 2 小节第 1 拍'),{clientX:50,clientY:130,detail:1});
  expect(test.onHit.mock.calls[0][0]).toMatchObject({barIndex:1,point:{x:40,y:230}});
 });
 it('短页不再撑满视口，双页使用内容高度并对齐首行',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  snapshot.systems=snapshot.systems.map((system,index)=>({...system,top:index*180,bottom:index*180+120}));snapshot.height=660;
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  expect(test.getAllByRole('article')[0].style.height).toBe('120px');
  expect(test.container.querySelector<HTMLElement>('.reader-page-content')!.style.minHeight).toBe('120px');
 });
 beforeEach(()=>{
  vi.spyOn(HTMLElement.prototype,'offsetTop','get').mockImplementation(function(this:HTMLElement){return Number(this.dataset.firstPage||0)*116;});
  vi.spyOn(HTMLElement.prototype,'clientHeight','get').mockReturnValue(232);
 });
 it('连续挂载全部相邻谱页，滚动更新页组并暂停跟随，程序翻页不误判为手动滚动',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  expect(test.getAllByRole('article')).toHaveLength(4);
  const region=test.getByRole('region');
  fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
  region.scrollTop=232;fireEvent.scroll(region);
  expect(test.onPageInfo.mock.calls.at(-1)![0].visiblePages).toEqual([2,3]);expect(test.onManualNavigation).toHaveBeenCalledOnce();
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,followMode:'freeReading'}));
  act(()=>test.ref.current!.turn(-1));expect(region.scrollTop).toBe(0);
  test.onManualNavigation.mockClear();fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,position:position(3)}));
  expect(region.scrollTop).toBe(232);fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
 });
 it('滚动锚点在连续重排后保留，忙碌及错误时不接受滚动导航',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  const region=test.getByRole('region');region.scrollTop=232;fireEvent.scroll(region);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,followMode:'freeReading'}));
  act(()=>resize(600,432));const latest=test.onLayoutRequest.mock.calls.at(-1)![0];
  test.onManualNavigation.mockClear();region.scrollTop=0;fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(latest),followMode:'freeReading'}));
  expect(test.onPageInfo.mock.calls.at(-1)![0].visiblePages).toEqual([1]);expect(region.scrollTop).toBe(116);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot:layout(latest),layoutError:'失败'}));
  region.scrollTop=0;fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
 });
 it('高于视口的完整谱行在外层滚动，不创建固定高度的内层滚动页',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  snapshot.systems=[{index:0,top:0,bottom:720,barIndices:[0,1,2,3]}];
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  expect(test.getByRole('article').style.height).toBe('720px');
 });
 it('同一页内滚动也暂停跟随，横向滚动及原位置事件不误暂停',()=>{
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  const region=test.getByRole('region');region.scrollLeft=100;fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
  region.scrollTop=50;fireEvent.scroll(region);expect(test.onManualNavigation).toHaveBeenCalledOnce();
  expect(test.onPageInfo.mock.calls.at(-1)![0].visiblePages).toEqual([0,1]);
  fireEvent.scroll(region);expect(test.onManualNavigation).toHaveBeenCalledOnce();
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,followMode:'freeReading'}));
  act(()=>test.ref.current!.returnToPosition());expect(region.scrollTop).toBe(0);
 });
 it('完整谱行的播放光标超出上下边界时由外层跟随，不误触发自由阅读',()=>{
  const bounds=vi.mocked(HTMLElement.prototype.getBoundingClientRect).getMockImplementation()!;
  let markerTop=850;
  vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
   const rect=bounds.call(this);return this.classList.contains('reader-current-beat')?{...rect,top:markerTop,bottom:markerTop+30}:rect;
  });
  const test=setup(true),request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request);
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  const region=test.getByRole('region');expect(region.scrollTop).toBe(60);fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
  markerTop=0;
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,position:{...position(0),beatIndex:1}}));
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot}));
  expect(region.scrollTop).toBe(40);fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
 });
 it('空谱页没有可滚动导航的内容，窄窗双页提示可见',()=>{
  const test=setup(true);act(()=>resize(600,432));
  const request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot={...layout(request),systems:[],beats:[]};
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot,mode:'double'}));
  const latest=test.onLayoutRequest.mock.calls.at(-1)![0];
  test.rerender(React.createElement(ReaderView,{...test.props,snapshot:{...snapshot,revision:latest.revision},mode:'double'}));
  expect(test.queryAllByRole('article')).toHaveLength(0);expect(test.getByText('窗口较窄，当前显示单页')).toBeTruthy();
  act(()=>test.ref.current!.turn(1));expect(test.onManualNavigation).not.toHaveBeenCalled();
 });
});

it('连续模式无指针及高亮，按像素滚动，播放器tick变化不驱动画面',()=>{
 const test=setup(true);act(()=>resize(600,1200));
 const request=test.onLayoutRequest.mock.calls.at(-1)![0],snapshot=layout(request),region=test.getByRole('region');
 vi.spyOn(HTMLElement.prototype,'clientHeight','get').mockReturnValue(300);vi.spyOn(HTMLElement.prototype,'scrollHeight','get').mockReturnValue(2000);
 vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const top=this.classList.contains('reader-view')?0:-region.scrollTop;
  return {x:0,y:top,left:0,top,right:snapshot.width,bottom:top+720,width:snapshot.width,height:720,toJSON(){}};
 });
 let pending:FrameRequestCallback=()=>{};vi.stubGlobal('requestAnimationFrame',vi.fn(fn=>{pending=fn;return 1;}));vi.stubGlobal('cancelAnimationFrame',vi.fn());
 const order=[0,1,2,3].map((barIndex,performanceIndex)=>({barIndex,performanceIndex,occurrenceIndex:0,startTick:performanceIndex*100,endTick:(performanceIndex+1)*100}));
 const onRouteState=vi.fn(),props={...test.props,snapshot,routeEnabled:true,routeRunning:true,routeSpeed:20,performanceOrder:order,onRouteState};
 test.rerender(React.createElement(ReaderView,props));
 props.snapshot={...snapshot,revision:test.onLayoutRequest.mock.calls.at(-1)![0].revision};test.rerender(React.createElement(ReaderView,props));
 expect(test.container.querySelector('.reader-current-beat')).toBeNull();expect(test.container.querySelector('.reader-current-bar')).toBeNull();
 act(()=>{pending(0);pending(100);});expect(region.scrollTop).toBe(2);
 const before=region.scrollTop;test.rerender(React.createElement(ReaderView,{...props,position:{...position(3),playbackTick:350}}));expect(region.scrollTop).toBe(before);
 fireEvent.scroll(region);expect(test.onManualNavigation).not.toHaveBeenCalled();
 const late=pending;test.rerender(React.createElement(ReaderView,{...props,routeRunning:false}));act(()=>late(300));expect(region.scrollTop).toBe(before);
 expect(test.container.querySelector('svg')).not.toBeNull();expect((test.getByLabelText('跳到第 1 小节第 1 拍') as HTMLButtonElement).disabled).toBe(false);
 region.scrollTop=50;act(()=>test.ref.current!.returnToPosition());expect(region.scrollTop).toBeCloseTo(before);
 expect(test.onLayoutRequest.mock.calls.at(-1)![0].flow).toBe('scroll-route');
 test.rerender(React.createElement(ReaderView,{...props,routeEnabled:false,routeRunning:false}));
 expect(test.onLayoutRequest.mock.calls.at(-1)![0].flow).toBe('normal');
});

it('连续路线缺失时报告原因且不启动滚动，不接受切换前的旧排版',()=>{
 const test=setup(true),first=test.onLayoutRequest.mock.calls.at(-1)![0],onRouteError=vi.fn();
 vi.stubGlobal('requestAnimationFrame',vi.fn());
 const props={...test.props,routeEnabled:true,routeRunning:true,onRouteError,snapshot:layout(first)};
 test.rerender(React.createElement(ReaderView,props));expect(onRouteError).not.toHaveBeenCalled();
 const latest=test.onLayoutRequest.mock.calls.at(-1)![0];
 test.rerender(React.createElement(ReaderView,{...props,snapshot:layout(latest)}));
 expect(onRouteError).toHaveBeenCalledWith(expect.stringContaining('路线'));expect(requestAnimationFrame).not.toHaveBeenCalled();
});
