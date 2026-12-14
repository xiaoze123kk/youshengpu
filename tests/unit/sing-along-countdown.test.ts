import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {SingAlongCountdown} from '../../src/application/sing-along-countdown';

beforeEach(()=>vi.useFakeTimers());
afterEach(()=>vi.useRealTimers());
describe('拿琴准备倒数',()=>{
 it('准备五秒期间不启动，到时只启动一次并清除提示',()=>{
  const update=vi.fn(),start=vi.fn(),countdown=new SingAlongCountdown(update);
  countdown.start(start);expect(update).toHaveBeenLastCalledWith(5);expect(start).not.toHaveBeenCalled();
  for(let second=4;second>0;second--){vi.advanceTimersByTime(1000);expect(update).toHaveBeenLastCalledWith(second);expect(start).not.toHaveBeenCalled();}
  vi.advanceTimersByTime(1000);expect(update).toHaveBeenLastCalledWith(null);expect(start).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(10000);expect(start).toHaveBeenCalledTimes(1);
 });
 it('取消和重复取消都不会在之后启动',()=>{
  const update=vi.fn(),start=vi.fn(),countdown=new SingAlongCountdown(update);
  countdown.cancel();countdown.start(start);vi.advanceTimersByTime(2000);countdown.cancel();countdown.cancel();
  expect(update).toHaveBeenLastCalledWith(null);vi.advanceTimersByTime(10000);expect(start).not.toHaveBeenCalled();
 });
 it('重新开始废弃旧回调，并重新留足五秒',()=>{
  const update=vi.fn(),old=vi.fn(),start=vi.fn(),countdown=new SingAlongCountdown(update);
  countdown.start(old);vi.advanceTimersByTime(4000);countdown.start(start);vi.advanceTimersByTime(4999);
  expect(old).not.toHaveBeenCalled();expect(start).not.toHaveBeenCalled();vi.advanceTimersByTime(1);
  expect(start).toHaveBeenCalledTimes(1);expect(old).not.toHaveBeenCalled();
 });
});
