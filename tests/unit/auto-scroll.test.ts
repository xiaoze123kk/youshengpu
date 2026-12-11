// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {startReaderAutoScroll} from '../../src/reader/auto-scroll';

let frames:Map<number,FrameRequestCallback>,next:number,node:HTMLDivElement,stop:ReturnType<typeof vi.fn<()=>void>>,speed:number,dispose:()=>void;
function frame(time:number){const pending=[...frames.values()];frames.clear();pending.forEach(callback=>callback(time));}
beforeEach(()=>{
 frames=new Map();next=0;speed=15;stop=vi.fn();node=document.createElement('div');
 Object.defineProperties(node,{scrollHeight:{value:1000,configurable:true},clientHeight:{value:200}});
 vi.stubGlobal('requestAnimationFrame',vi.fn((callback:FrameRequestCallback)=>{frames.set(++next,callback);return next;}));
 vi.stubGlobal('cancelAnimationFrame',vi.fn((id:number)=>frames.delete(id)));
 vi.spyOn(document,'hidden','get').mockReturnValue(false);
 dispose=()=>{};
});
afterEach(()=>{dispose();vi.restoreAllMocks();vi.unstubAllGlobals();});
function start(){dispose=startReaderAutoScroll(node,()=>speed,stop);frame(0);}

describe('阅读自动滚动',()=>{
 it('从当前位置按每秒像素匀速移动，慢速累计小数，速度实时生效',()=>{
  node.scrollTop=100;start();for(let time=10;time<=1000;time+=10)frame(time);
  expect(node.scrollTop).toBeCloseTo(115);speed=60;frame(1100);expect(node.scrollTop).toBeCloseTo(121);
  expect(stop).not.toHaveBeenCalled();
 });
 it('不同帧率使用经过时间，长帧最多补100ms以免跳跃',()=>{
  speed=20;start();frame(50);expect(node.scrollTop).toBe(1);frame(5000);expect(node.scrollTop).toBe(3);
 });
 it('到底部停止并只通知一次，清理动画帧',()=>{
  node.scrollTop=799;start();frame(100);expect(node.scrollTop).toBe(800);expect(stop).toHaveBeenCalledOnce();expect(frames.size).toBe(0);
  dispose();expect(stop).toHaveBeenCalledOnce();
 });
 it('短谱无滚动空间时停止',()=>{
  Object.defineProperty(node,'scrollHeight',{value:100});start();expect(stop).toHaveBeenCalledOnce();expect(node.scrollTop).toBe(0);
 });
 it.each(['wheel','touchstart','pointerdown'])('%s 手动操作立即暂停并移除监听',event=>{
  start();frame(100);const top=node.scrollTop;node.dispatchEvent(new Event(event));
  frame(200);expect(node.scrollTop).toBe(top);expect(stop).toHaveBeenCalledOnce();node.dispatchEvent(new Event(event));expect(stop).toHaveBeenCalledOnce();
 });
 it('阅读区方向键和翻页键暂停，其他键不影响',()=>{
  start();node.dispatchEvent(new KeyboardEvent('keydown',{key:'a'}));expect(stop).not.toHaveBeenCalled();
  node.dispatchEvent(new KeyboardEvent('keydown',{key:'PageDown'}));expect(stop).toHaveBeenCalledOnce();
 });
 it('切到后台暂停，恢复可见后不会自行恢复',()=>{
  start();document.dispatchEvent(new Event('visibilitychange'));expect(stop).not.toHaveBeenCalled();
  vi.spyOn(document,'hidden','get').mockReturnValue(true);document.dispatchEvent(new Event('visibilitychange'));expect(stop).toHaveBeenCalledOnce();expect(frames.size).toBe(0);
 });
 it('已在后台时不启动',()=>{
  vi.spyOn(document,'hidden','get').mockReturnValue(true);dispose=startReaderAutoScroll(node,()=>speed,stop);expect(stop).toHaveBeenCalledOnce();expect(frames.size).toBe(0);
 });
 it('卸载取消帧和事件监听，迟到帧不再写入或通知',()=>{
  start();const late=[...frames.values()][0];dispose();dispose();late(100);node.dispatchEvent(new Event('wheel'));document.dispatchEvent(new Event('visibilitychange'));
  expect(node.scrollTop).toBe(0);expect(stop).not.toHaveBeenCalled();expect(frames.size).toBe(0);
 });
 it('清理后迟到的手动事件不重复通知暂停',()=>{
  const listen=vi.spyOn(node,'addEventListener');start();
  const queued=listen.mock.calls.find(call=>call[0]==='wheel')![1] as EventListener;
  node.dispatchEvent(new Event('wheel'));queued(new Event('wheel'));expect(stop).toHaveBeenCalledOnce();
 });
 it.each([[0,5],[100,80],[Number.NaN,15]])('无效或越界速度 %s 限制为 %s', (value,expected)=>{
  speed=value;start();frame(100);expect(node.scrollTop).toBeCloseTo(expected/10);
 });
});
