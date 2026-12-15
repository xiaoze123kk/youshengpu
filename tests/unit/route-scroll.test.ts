import {expect,it,vi,afterEach} from 'vitest';
import {startRouteScroll} from '../../src/reader/route-scroll';
afterEach(()=>vi.unstubAllGlobals());
it('独立像素运动实时调速，暂停废弃迟到帧，不读取或推进音乐时钟',()=>{
 let frame:FrameRequestCallback=()=>{},speed=15,top=0;
 vi.stubGlobal('requestAnimationFrame',vi.fn(fn=>{frame=fn;return 1;}));vi.stubGlobal('cancelAnimationFrame',vi.fn());
 const moved=vi.fn((distance:number)=>{top+=distance;return false;});
 const stop=startRouteScroll(()=>speed,moved);
 frame(0);frame(100);expect(top).toBeCloseTo(1.5);
 speed=60;frame(200);expect(top).toBeCloseTo(7.5);
 const late=frame;stop();late(300);expect(top).toBeCloseTo(7.5);expect(cancelAnimationFrame).toHaveBeenCalled();
});
it('限速并限制后台帧时间，结束后不再申请帧',()=>{
 let frame:FrameRequestCallback=()=>{},speed=NaN,done=false;
 vi.stubGlobal('requestAnimationFrame',vi.fn(fn=>{frame=fn;return 1;}));vi.stubGlobal('cancelAnimationFrame',vi.fn());
 const moved=vi.fn(()=>done);startRouteScroll(()=>speed,moved);frame(100);frame(10100);expect(moved).toHaveBeenLastCalledWith(1.5);
 speed=500;frame(10200);expect(moved).toHaveBeenLastCalledWith(8);
 speed=0;frame(10300);expect(moved).toHaveBeenLastCalledWith(.5);
 done=true;const count=vi.mocked(requestAnimationFrame).mock.calls.length;frame(10400);frame(10500);expect(requestAnimationFrame).toHaveBeenCalledTimes(count);
});
