import {afterEach,describe,expect,it,vi} from 'vitest';
vi.mock('@tauri-apps/api/core',()=>({invoke:vi.fn()}));
import {invoke} from '@tauri-apps/api/core';
import {createSourceGateway,waitForSourcePoll} from '../../src/platform/source-import';
import {minimalColumns,sourceBytes} from '../fixtures/yopu';
const request={operationId:'op_1',sourceId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'};
const identity={version:1,operationId:'op_1',targetId:'6PMV0bzp'};
const ready={...identity,status:'ready',captureId:'c1',totalBytes:3,chunkBytes:32768,chunkCount:1,encoding:'base64'};
const chunk={...ready,index:0,data:'AQID'};
const decoded=()=>({metadata:{id:request.sourceId,totalBarNum:1,trailerBarNum:0},score:Array.from(sourceBytes(minimalColumns(),['Cmaj7']))});
function native(polls:unknown[]=[ready],response:()=>unknown=decoded) {
 return vi.fn(async(command:string,_args?:Record<string,unknown>)=>{
  if(command.endsWith('poll_source'))return polls.length?polls.shift():ready;
  if(command.endsWith('read_source_chunk'))return chunk;
  if(command.endsWith('decode_source_response'))return response();
  return true;
 });
}
afterEach(()=>{vi.useRealTimers();vi.clearAllMocks();});
describe('Windows来源会话传输',()=>{
 it('完整候选原字节返回，release后不取消已成功会话',async()=>{
  const call=native();const gateway=createSourceGateway({invoke:call});const result=await gateway.importScore(request,new AbortController().signal);
  expect(result.sourceId).toBe(request.sourceId);expect(result.score).toEqual(Uint8Array.from(decoded().score));
  expect(call.mock.calls.map(c=>c[0])).toContain('plugin:practice-native|release_source');
  expect(call.mock.calls.map(c=>c[0])).not.toContain('plugin:practice-native|cancel_source');
  await gateway.cancel(request.operationId);
 });
 it('允许登录等待超过两分钟、空poll及pending，明确预览释放后继续完整候选',async()=>{
  const notice=vi.fn(),wait=vi.fn(async()=>{});let count=0;
  const call=native([null,{...identity,status:'pending'},ready,ready],()=>{const data=decoded();if(count++===0)data.metadata.totalBarNum=99;return data;});
  const result=await createSourceGateway({invoke:call,wait,onNotice:notice}).importScore(request,new AbortController().signal);
  expect(result.score.length).toBeGreaterThan(0);expect(notice).toHaveBeenCalledWith(expect.stringContaining('1/99'));expect(wait).toHaveBeenCalledTimes(2);
 });
 it.each(['response-too-large','capture-read-failed'])('捕获失败%s清晰报错并取消',async code=>{
  const call=native([{...identity,status:'failed',code}]);await expect(createSourceGateway({invoke:call}).importScore(request,new AbortController().signal)).rejects.toThrow(code);
 });
 it('来源窗口关闭错误保留，取消失败不掩盖主错误',async()=>{
  const call=vi.fn(async(command:string,_args?:Record<string,unknown>)=>{if(command.endsWith('open_source'))return true;throw 'source-window-closed';});
  await expect(createSourceGateway({invoke:call}).importScore(request,new AbortController().signal)).rejects.toThrow('来源窗口已关闭');
  await expect(createSourceGateway({invoke:vi.fn().mockRejectedValue('native-failure')}).importScore(request,new AbortController().signal)).rejects.toThrow('native-failure');
 });
 it('页面取消、预先取消、解码缺数据与损坏数据均不会成功',async()=>{
  await expect(createSourceGateway({invoke:native([{...identity,status:'cancelled'}])}).importScore(request,new AbortController().signal)).rejects.toMatchObject({name:'AbortError'});
  const aborted=new AbortController();aborted.abort();const noCall=native();await expect(createSourceGateway({invoke:noCall}).importScore(request,aborted.signal)).rejects.toMatchObject({name:'AbortError'});expect(noCall).not.toHaveBeenCalled();
  for(const response of [()=>({metadata:{},score:null}),()=>({metadata:{},score:[0]}),()=>({...decoded(),metadata:{totalBarNum:0}})])await expect(createSourceGateway({invoke:native([ready],response)}).importScore(request,new AbortController().signal)).rejects.toBeDefined();
 });
 it('取消期间迟到open和poll不影响下一任务',async()=>{
  let finishOpen!:(v:boolean)=>void;const open=new Promise<boolean>(resolve=>finishOpen=resolve);const call=native();call.mockImplementationOnce(async()=>open);
  const gateway=createSourceGateway({invoke:call});const pending=gateway.importScore(request,new AbortController().signal);const rejection=expect(pending).rejects.toMatchObject({name:'AbortError'});
  await gateway.cancel(request.operationId);finishOpen(true);await rejection;
  expect(call.mock.calls.filter(c=>c[0].endsWith('cancel_source'))).toHaveLength(1);
 });
 it('新任务隔离旧poll，外部signal取消会唤醒等待',async()=>{
  let finishPoll!:(v:unknown)=>void;const delayed=new Promise<unknown>(resolve=>finishPoll=resolve);let first=true;const base=native();
  const call=vi.fn(async(command:string,args:Record<string,unknown>)=>{if(command.endsWith('poll_source')&&first){first=false;return delayed;}return base(command,args);});
  const gateway=createSourceGateway({invoke:call});const old=gateway.importScore(request,new AbortController().signal);const rejected=expect(old).rejects.toMatchObject({name:'AbortError'});
  await vi.waitFor(()=>expect(first).toBe(false));
  const controller=new AbortController();const next=gateway.importScore({...request,operationId:'op_2'},controller.signal);const nextRejected=expect(next).rejects.toBeDefined();controller.abort();finishPoll(ready);await rejected;await nextRejected;
  await gateway.cancel('stale');
 });
 it('默认原生invoke与实际轮询delay均可用且支持取消',async()=>{
  vi.mocked(invoke).mockImplementation(native() as typeof invoke);await createSourceGateway().importScore(request,new AbortController().signal);
  vi.useFakeTimers();const controller=new AbortController();const done=waitForSourcePoll(controller.signal);await vi.advanceTimersByTimeAsync(350);await done;
  const waiting=waitForSourcePoll(controller.signal);const cancelled=expect(waiting).rejects.toMatchObject({name:'AbortError'});controller.abort();await cancelled;
  await expect(waitForSourcePoll(controller.signal)).rejects.toMatchObject({name:'AbortError'});
 });
 it('登录等待实际经过两分钟仍可继续，完整数据保留预览元信息',async()=>{
  vi.useFakeTimers();const started=Date.now(),base=native();
  const call=vi.fn(async(command:string,args:Record<string,unknown>)=>command.endsWith('poll_source')&&Date.now()-started<121000?{...identity,status:'pending'}:base(command,args));
  const pending=createSourceGateway({invoke:call}).importScore(request,new AbortController().signal);
  await vi.advanceTimersByTimeAsync(121100);expect((await pending).metadata.trailerBarNum).toBe(0);
 });
 it('外部取消与新任务替换时取消IPC失败也不会泄漏拒绝或返回旧数据',async()=>{
  let finish!:(value:unknown)=>void;const delayed=new Promise(resolve=>finish=resolve),controller=new AbortController();let polling=false;
  const call=vi.fn(async(command:string)=>{if(command.endsWith('poll_source')){polling=true;return delayed;}if(command.endsWith('cancel_source'))throw new Error('cancel IPC failed');return true;});
  const gateway=createSourceGateway({invoke:call});const old=gateway.importScore(request,controller.signal);const rejected=expect(old).rejects.toMatchObject({name:'AbortError'});
  await vi.waitFor(()=>expect(polling).toBe(true));controller.abort();await Promise.resolve();
  const cancelled=new AbortController();cancelled.abort();await expect(gateway.importScore({...request,operationId:'op_2'},cancelled.signal)).rejects.toMatchObject({name:'AbortError'});
  finish(ready);await rejected;
 });
});
