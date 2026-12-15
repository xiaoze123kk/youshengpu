import {describe,it,expect} from 'vitest';
import {ReaderViewportSize} from '../../src/reader/viewport-size';

describe('浏览器缩放与真实窗口调整',()=>{
 const viewport={width:1440,height:900,dpr:1},size={width:1000,height:700};
 it('隐藏阅读区不覆盖有效尺寸，普通布局变化仍可重排',()=>{
  const sizing=new ReaderViewportSize();
  expect(sizing.measure({width:0,height:0},viewport)).toBeNull();
  expect(sizing.measure(size,viewport)).toEqual(size);
  expect(sizing.measure({width:1000,height:0},viewport)).toEqual(size);
  expect(sizing.measure({width:800,height:700},viewport)).toEqual({width:800,height:700});
 });
 it('连续真实浏览器缩放及重复观察回调都保留原排版尺寸',()=>{
  const sizing=new ReaderViewportSize();sizing.measure(size,viewport);
  for(const dpr of [.8,1,1.25,1.5,2,1]){
   const current={width:1440/dpr,height:900/dpr,dpr};
   expect(sizing.measure({width:1000/dpr,height:700/dpr},current)).toEqual(size);
   expect(sizing.measure({width:990/dpr,height:690/dpr},current)).toEqual(size);
  }
  expect(sizing.measure({width:0,height:700},viewport)).toEqual(size);
 });
 it.each(['width','height'] as const)('真实窗口%s变化解除冻结，之后继续适配区域变化',axis=>{
  const sizing=new ReaderViewportSize();sizing.measure(size,viewport);
  const zoomed={width:720,height:450,dpr:2};sizing.measure({width:500,height:350},zoomed);
  const next={...zoomed,[axis]:zoomed[axis]+100},nextSize={width:600,height:400};
  expect(sizing.measure(nextSize,next)).toEqual(nextSize);
  expect(sizing.measure(size,next)).toEqual(size);
 });
 it('DPR与物理窗口一起变化按新尺寸重排，不把显示器变化当成浏览器缩放',()=>{
  const sizing=new ReaderViewportSize();sizing.measure(size,viewport);
  expect(sizing.measure({width:800,height:500},{...viewport,dpr:1.5})).toEqual({width:800,height:500});
 });
 it('容忍浏览器缩放产生的整数像素舍入',()=>{
  const sizing=new ReaderViewportSize();sizing.measure(size,viewport);
  expect(sizing.measure({width:800,height:500},{width:1151,height:719,dpr:1.25})).toEqual(size);
 });
});
