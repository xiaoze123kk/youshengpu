// @vitest-environment jsdom
import {expect,it,vi} from 'vitest';
import {lineMotion,lineScrollTarget,moveReaderLine} from '../../src/reader/line-follow';
it('连续谱行平缓移动，同一行保持，反复与跳结尾立即定位',()=>{
 const a={performanceIndex:3,barIndex:3,systemIndex:0};
 expect(lineMotion(null,a)).toBe('instant');expect(lineMotion(a,a)).toBe('none');
 expect(lineMotion(a,{...a,systemIndex:1})).toBe('instant');
 expect(lineMotion(a,{...a,performanceIndex:4,barIndex:4})).toBe('none');
 expect(lineMotion(a,{performanceIndex:4,barIndex:4,systemIndex:1})).toBe('smooth');
 expect(lineMotion(a,{performanceIndex:4,barIndex:0,systemIndex:0})).toBe('instant');
 expect(lineMotion(a,{performanceIndex:4,barIndex:6,systemIndex:1})).toBe('instant');
 expect(lineMotion(a,{...a,performanceIndex:8})).toBe('instant');
 expect(lineMotion(a,{...a,performanceIndex:1})).toBe('instant');
});
it('完整谱行定位到20%处，超高谱行保留当前节拍可见，首尾钳制',()=>{
 expect(lineScrollTarget(300,500,340,390,500,1000)).toBe(200);
 expect(lineScrollTarget(0,200,40,90,500,1000)).toBe(0);
 expect(lineScrollTarget(900,1100,940,990,500,600)).toBe(600);
 expect(lineScrollTarget(300,750,340,390,500,1000)).toBe(250);
 expect(lineScrollTarget(300,1000,700,760,500,1000)).toBe(600);
 expect(lineScrollTarget(300,1000,700,1250,500,1000)).toBe(750);
});
it('动画可取消，迟到帧不覆盖新位置，立即定位不产生动画',()=>{
 let pending:FrameRequestCallback=()=>{};vi.stubGlobal('requestAnimationFrame',vi.fn(fn=>{pending=fn;return 1;}));vi.stubGlobal('cancelAnimationFrame',vi.fn());
 try{
  const node=document.createElement('div'),changed=vi.fn();
  const cancel=moveReaderLine(node,180,false,changed);pending(0);pending(90);expect(node.scrollTop).toBeGreaterThan(0);expect(node.scrollTop).toBeLessThan(180);
  const late=pending;cancel();node.scrollTop=42;late(180);expect(node.scrollTop).toBe(42);
  moveReaderLine(node,90,true,changed);expect(node.scrollTop).toBe(90);expect(changed).toHaveBeenLastCalledWith(90);
  moveReaderLine(node,180,false,changed);pending(0);pending(180);expect(node.scrollTop).toBe(180);
 }finally{vi.unstubAllGlobals();}
});
