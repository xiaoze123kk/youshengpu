import {describe,it,expect,vi} from 'vitest';
import {SerialLayoutScheduler,type ReaderLayoutRequest} from '../../src/reader/layout-scheduler';
import type {LayoutSnapshot} from '../../src/core/contracts';
const request=(revision:number,sessionId='s'):ReaderLayoutRequest=>({sessionId,revision,width:500,height:700,scale:1,mode:'auto'});
const snapshot=(revision:number,sessionId='s'):LayoutSnapshot=>({sessionId,revision,width:500,height:100,systems:[],beats:[],fragments:[]});
function deferred<T>(){let resolve!:(value:T)=>void,reject!:(reason:unknown)=>void;const promise=new Promise<T>((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
const flush=async()=>{await Promise.resolve();await Promise.resolve();};
describe('串行latest排版调度',()=>{
 it('在途只一个，pending合并到最新，旧完成不提交',async()=>{
  const first=deferred<LayoutSnapshot>(),second=deferred<LayoutSnapshot>(),commit=vi.fn(),start=vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const scheduler=new SerialLayoutScheduler(start,commit,vi.fn());scheduler.request(request(1));scheduler.request(request(2));scheduler.request(request(3));expect(start).toHaveBeenCalledTimes(1);
  first.resolve(snapshot(1));await flush();expect(commit).not.toHaveBeenCalled();expect(start).toHaveBeenCalledTimes(2);expect(start.mock.calls[1][0].revision).toBe(3);
  second.resolve(snapshot(3));await flush();expect(commit).toHaveBeenCalledWith(snapshot(3));scheduler.dispose();
 });
 it('取消和换会话不释放未结束的worker锁，迟到结果不覆盖新会话',async()=>{
  const first=deferred<LayoutSnapshot>(),second=deferred<LayoutSnapshot>(),start=vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise),commit=vi.fn();
  const scheduler=new SerialLayoutScheduler(start,commit,vi.fn());scheduler.request(request(1));scheduler.cancel();scheduler.request(request(1,'next'));expect(start).toHaveBeenCalledTimes(1);
  first.resolve(snapshot(1));await flush();expect(commit).not.toHaveBeenCalled();second.resolve(snapshot(1,'next'));await flush();expect(commit).toHaveBeenCalledWith(snapshot(1,'next'));
 });
 it('重复/倒退请求忽略；错误仅向当前请求报告；错误后能继续',async()=>{
  const task=deferred<LayoutSnapshot>(),start=vi.fn().mockReturnValueOnce(task.promise).mockResolvedValue(snapshot(3)),error=vi.fn(),commit=vi.fn();
  const scheduler=new SerialLayoutScheduler(start,commit,error);scheduler.request(request(2));scheduler.request(request(2));scheduler.request(request(1));expect(start).toHaveBeenCalledTimes(1);
  task.reject(new Error('排版失败'));await flush();expect(error).toHaveBeenCalledOnce();scheduler.request(request(3));await flush();expect(commit).toHaveBeenCalledWith(snapshot(3));
 });
 it('过期失败静默，错session/revision的结果拒绝提交',async()=>{
  const first=deferred<LayoutSnapshot>(),start=vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(snapshot(2,'wrong')),commit=vi.fn(),error=vi.fn();
  const scheduler=new SerialLayoutScheduler(start,commit,error);scheduler.request(request(1));scheduler.request(request(2));first.reject('old');await flush();await flush();expect(error).not.toHaveBeenCalled();expect(commit).not.toHaveBeenCalled();
 });
 it('销毁后迟到、请求和回调均无效；同步抛错也释放锁',async()=>{
  const task=deferred<LayoutSnapshot>(),start=vi.fn().mockReturnValue(task.promise),commit=vi.fn(),error=vi.fn();const scheduler=new SerialLayoutScheduler(start,commit,error);scheduler.request(request(1));scheduler.dispose();scheduler.request(request(2));task.resolve(snapshot(1));await flush();expect(start).toHaveBeenCalledOnce();expect(commit).not.toHaveBeenCalled();
  const broken=new SerialLayoutScheduler(()=>{throw new Error('sync');},commit,error);broken.request(request(1));await flush();expect(error).toHaveBeenCalledOnce();
 });
 it('换会话后拒绝再次进入已退休的会话',async()=>{
  const first=deferred<LayoutSnapshot>(),next=deferred<LayoutSnapshot>(),start=vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(next.promise),commit=vi.fn();
  const scheduler=new SerialLayoutScheduler(start,commit,vi.fn());scheduler.request(request(1));scheduler.request(request(1,'new'));scheduler.request(request(9));
  first.resolve(snapshot(1));await flush();expect(start.mock.calls[1][0].sessionId).toBe('new');next.resolve(snapshot(1,'new'));await flush();expect(commit).toHaveBeenCalledWith(snapshot(1,'new'));
 });
 it('显式取消后允许回滚恢复原会话ID',async()=>{
  const start=vi.fn((value:ReaderLayoutRequest)=>Promise.resolve(snapshot(value.revision,value.sessionId))),commit=vi.fn(),scheduler=new SerialLayoutScheduler(start,commit,vi.fn());
  scheduler.request(request(1));await flush();scheduler.request(request(1,'failed-open'));await flush();scheduler.cancel();scheduler.request(request(2));await flush();expect(start).toHaveBeenCalledTimes(3);expect(commit).toHaveBeenLastCalledWith(snapshot(2));
 });
});
