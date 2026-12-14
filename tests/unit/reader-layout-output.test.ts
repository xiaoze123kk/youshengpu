import {describe,it,expect,vi} from 'vitest';
import {LayoutOutput} from '../../src/engine/alphatab/layout-output';

function event(){const listeners=new Set<(...args:any[])=>void>();return {on:vi.fn(fn=>listeners.add(fn)),off:vi.fn(fn=>listeners.delete(fn)),emit:(...args:any[])=>listeners.forEach(fn=>fn(...args))};}
function setup(){
 const renderer={preRender:event(),partialLayoutFinished:event(),partialRenderFinished:event(),postRenderFinished:event(),renderResult:vi.fn(),boundsLookup:{isFinished:true,staffSystems:[{index:0,visualBounds:{x:0,y:20,w:100,h:80},realBounds:{x:0,y:10,w:100,h:100},bars:[{index:0,realBounds:{x:0,y:10,w:100,h:100},visualBounds:{x:0,y:20,w:100,h:80},lineAlignedBounds:{x:0,y:40,w:100,h:40},bars:[{beats:[{beat:{id:5,index:0,voice:{index:0,bar:{index:0,staff:{index:0,track:{index:0}}}}},notes:null as null|{noteHeadBounds:{x:number;y:number;w:number;h:number}}[],visualBounds:{x:5,y:30,w:20,h:40},realBounds:{x:5,y:30,w:40,h:40}}]}]}]}]}};
 const publish=vi.fn(),output=new LayoutOutput(renderer as never,publish);
 return {renderer,publish,output};
}
const fragment={id:'a',x:0,y:0,width:100,height:130,totalWidth:100,totalHeight:130,renderResult:'<svg/>'};
describe('公开引擎分片收集',()=>{
 it('提供音符对齐坐标和实际拍末端作为连续指针跨度，独立于可点击区域',()=>{
  const {renderer,publish,output}=setup();output.begin('cursor',1);
  Object.assign(renderer.boundsLookup.staffSystems[0].bars[0].bars[0].beats[0],{onNotesX:12});
  renderer.partialLayoutFinished.emit(fragment);renderer.partialRenderFinished.emit(fragment);renderer.postRenderFinished.emit();
  expect(publish.mock.calls[0][0].beats[0].playbackBounds).toEqual({startX:12,endX:45});
 });
 it('指针对齐坐标限制在谱行边界内',()=>{
  const {renderer,publish,output}=setup();output.begin('cursor-edge',1);
  Object.assign(renderer.boundsLookup.staffSystems[0].bars[0].bars[0].beats[0],{onNotesX:120});
  Object.assign(renderer.boundsLookup.staffSystems[0].bars[0].bars[0].beats[0].beat.voice.bar.staff,{showNumbered:true});
  renderer.partialLayoutFinished.emit(fragment);renderer.partialRenderFinished.emit(fragment);renderer.postRenderFinished.emit();
  expect(publish.mock.calls[0][0].beats[0].playbackBounds).toEqual({startX:100,endX:100});
 });
 it('请求完整分片，几何与SVG都完成后才提交',()=>{
  const {renderer,publish,output}=setup();output.begin('s',3);renderer.preRender.emit(false);
  renderer.partialLayoutFinished.emit(fragment);expect(renderer.renderResult).toHaveBeenCalledWith('a');
  renderer.postRenderFinished.emit();expect(publish).not.toHaveBeenCalled();
  renderer.partialRenderFinished.emit(fragment);
  expect(publish.mock.calls[0][0]).toMatchObject({sessionId:'s',revision:3,width:100,height:130,systems:[{index:0,top:10,bottom:110,barIndices:[0]}],beats:[{id:'5',barIndex:0,voiceIndex:0,beatIndex:0}],fragments:[{id:'a',svg:'<svg/>'}]});
  renderer.partialRenderFinished.emit(fragment);expect(publish).toHaveBeenCalledTimes(1);output.dispose();
 });
 it('取消和销毁不提交，未知分片不污染新任务',()=>{
  const {renderer,publish,output}=setup();output.begin('old',1);renderer.partialLayoutFinished.emit(fragment);output.cancel();
  renderer.partialRenderFinished.emit(fragment);renderer.postRenderFinished.emit();expect(publish).not.toHaveBeenCalled();
  output.begin('new',2);renderer.preRender.emit(false);renderer.partialRenderFinished.emit(fragment);renderer.postRenderFinished.emit();expect(publish).not.toHaveBeenCalled();
  output.dispose();renderer.partialLayoutFinished.emit(fragment);expect(renderer.partialLayoutFinished.off).toHaveBeenCalledOnce();
 });
 it('忽略未完成几何和非SVG分片',()=>{
  const {renderer,publish,output}=setup();output.begin('s',1);renderer.partialLayoutFinished.emit(fragment);renderer.partialRenderFinished.emit({...fragment,renderResult:null});renderer.postRenderFinished.emit();expect(publish).not.toHaveBeenCalled();
  renderer.boundsLookup.isFinished=false;renderer.partialRenderFinished.emit(fragment);expect(publish).not.toHaveBeenCalled();
 });
 it('忽略无任务及空分片，多个同高度分片按x排序',()=>{
  const {renderer,publish,output}=setup();renderer.partialLayoutFinished.emit(fragment);expect(renderer.renderResult).not.toHaveBeenCalled();
  output.begin('s',4);renderer.partialLayoutFinished.emit({...fragment,width:0});renderer.partialLayoutFinished.emit({...fragment,height:0});expect(renderer.renderResult).not.toHaveBeenCalled();
  const parts=[{...fragment,id:'right',x:50},{...fragment,id:'left',x:0},{...fragment,id:'bottom',y:100}];
  for(const part of parts){renderer.partialLayoutFinished.emit(part);renderer.partialRenderFinished.emit(part);}renderer.postRenderFinished.emit();
  expect(publish.mock.calls[0][0].fragments.map((f:{id:string})=>f.id)).toEqual(['left','right','bottom']);
 });
 it('定位区域排除和弦装饰，同时保留伸出谱线的真实音符',()=>{
  const {renderer,publish,output}=setup();output.begin('hit',1);
  const master=renderer.boundsLookup.staffSystems[0].bars[0];master.bars[0].beats[0].notes=[{noteHeadBounds:{x:5,y:35,w:20,h:10}}];
  renderer.partialLayoutFinished.emit(fragment);renderer.partialRenderFinished.emit(fragment);renderer.postRenderFinished.emit();
  expect(publish.mock.calls[0][0].beats[0]).toMatchObject({trackIndex:0,staffIndex:0,bounds:{x:5,y:35,width:20,height:35}});
 });
 it('小节高亮使用包含和弦及歌词的完整区域，不改变节拍命中范围',()=>{
  const {renderer,publish,output}=setup();output.begin('bar',1);
  renderer.partialLayoutFinished.emit(fragment);renderer.partialRenderFinished.emit(fragment);renderer.postRenderFinished.emit();
  expect(publish.mock.calls[0][0].beats[0]).toMatchObject({barBounds:{x:0,y:10,width:100,height:100},bounds:{x:5,y:40,width:20,height:30}});
 });
 it('小节没有有效空白边界时使用可视区域',()=>{
  const {renderer,publish,output}=setup();output.begin('bar',1);renderer.boundsLookup.staffSystems[0].bars[0].realBounds.w=0;
  renderer.partialLayoutFinished.emit(fragment);renderer.partialRenderFinished.emit(fragment);renderer.postRenderFinished.emit();
  expect(publish.mock.calls[0][0].beats[0].barBounds).toEqual({x:0,y:20,width:100,height:80});
 });
 it.each(['x','y'])('完全位于有效谱区之外的%s区域不产生节拍命中',axis=>{
  const {renderer,publish,output}=setup();output.begin('empty',1);renderer.boundsLookup.staffSystems[0].bars[0].lineAlignedBounds[axis as 'x'|'y']=1000;
  renderer.partialLayoutFinished.emit(fragment);renderer.partialRenderFinished.emit(fragment);renderer.postRenderFinished.emit();expect(publish.mock.calls[0][0].beats).toEqual([]);
 });
 it('真实延音零宽可视拍仍有播放跨度，但不生成可点击宽度',()=>{
  const {renderer,publish,output}=setup();output.begin('tie',1);const beat=renderer.boundsLookup.staffSystems[0].bars[0].bars[0].beats[0];beat.visualBounds.w=0;beat.notes=[{noteHeadBounds:{x:5,y:50,w:0,h:0}}];
  renderer.partialLayoutFinished.emit(fragment);renderer.partialRenderFinished.emit(fragment);renderer.postRenderFinished.emit();
  expect(publish.mock.calls[0][0].beats).toMatchObject([{id:'5',bounds:{x:5,y:40,width:0,height:30},cursorBounds:{x:5,y:40,width:40,height:30}}]);
 });
 it('连实际播放跨度也为零的拍不虚构光标宽度',()=>{
  const {renderer,publish,output}=setup();output.begin('none',1);const beat=renderer.boundsLookup.staffSystems[0].bars[0].bars[0].beats[0];beat.visualBounds.w=0;beat.realBounds.w=0;
  renderer.partialLayoutFinished.emit(fragment);renderer.partialRenderFinished.emit(fragment);renderer.postRenderFinished.emit();expect(publish.mock.calls[0][0].beats).toEqual([]);
 });
});
