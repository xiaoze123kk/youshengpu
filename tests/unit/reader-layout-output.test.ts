import {describe,it,expect,vi} from 'vitest';
import {LayoutOutput} from '../../src/engine/alphatab/layout-output';

function event(){const listeners=new Set<(...args:any[])=>void>();return {on:vi.fn(fn=>listeners.add(fn)),off:vi.fn(fn=>listeners.delete(fn)),emit:(...args:any[])=>listeners.forEach(fn=>fn(...args))};}
function setup(){
 const renderer={preRender:event(),partialLayoutFinished:event(),partialRenderFinished:event(),postRenderFinished:event(),renderResult:vi.fn(),boundsLookup:{isFinished:true,staffSystems:[{index:0,visualBounds:{x:0,y:20,w:100,h:80},realBounds:{x:0,y:10,w:100,h:100},bars:[{index:0,bars:[{beats:[{beat:{id:5,index:0,voice:{index:0,bar:{index:0}}},visualBounds:{x:5,y:30,w:20,h:40}}]}]}]}]}};
 const publish=vi.fn(),output=new LayoutOutput(renderer as never,publish);
 return {renderer,publish,output};
}
const fragment={id:'a',x:0,y:0,width:100,height:130,totalWidth:100,totalHeight:130,renderResult:'<svg/>'};
describe('公开引擎分片收集',()=>{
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
});
