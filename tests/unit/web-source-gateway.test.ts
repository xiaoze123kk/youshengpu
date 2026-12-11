import {it,expect,vi,afterEach} from 'vitest';
import {createWebSourceGateway} from '../../src/platform/web-source-import';
import {minimalColumns,sourceBytes} from '../fixtures/yopu';
const request={operationId:'test_web',sourceId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'};
const reply=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
const ready=()=>({status:'ready',sourceId:request.sourceId,metadata:{id:request.sourceId,title:'测试',format:'gp',totalBarNum:1},scoreBase64:Buffer.from(sourceBytes(minimalColumns(),['C'])).toString('base64')});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
it('Web来源通过同源会话API导入并清理，不调用原生接口',async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(reply({ticket:'ticket'})).mockResolvedValueOnce(reply(ready())).mockResolvedValue(reply({}));
 const gateway=createWebSourceGateway({fetch,wait:async()=>{}});expect((await gateway.importScore(request,new AbortController().signal)).sourceId).toBe(request.sourceId);expect(fetch.mock.calls.map(call=>call[0])).toEqual(['/api/source-import','/api/source-import/ticket','/api/source-import/ticket']);
});
it('非法ticket、非对象JSON、来源身份错误、预览和损坏传输不能返回曲谱',async()=>{
 for(const value of [{}, {ticket:'not/a/ticket'}, {ticket:42}, []])await expect(createWebSourceGateway({fetch:vi.fn().mockResolvedValue(reply(value))}).importScore(request,new AbortController().signal)).rejects.toThrow();
 for(const value of [
  {status:'unknown'}, {status:'failed'}, {status:'cancelled'},
  {...ready(),sourceId:'wrong'}, {...ready(),metadata:[]}, {...ready(),metadata:{id:'wrong'}},
  {...ready(),scoreBase64:0}, {...ready(),scoreBase64:'*'}, {...ready(),scoreBase64:''},
  {...ready(),scoreBase64:'A'.repeat(12*1024*1024+1)}, {...ready(),metadata:{...ready().metadata,totalBarNum:99}},
 ]){
  const fetch=vi.fn().mockResolvedValueOnce(reply({ticket:'t'})).mockResolvedValueOnce(reply(value)).mockResolvedValue(reply({}));
  await expect(createWebSourceGateway({fetch}).importScore(request,new AbortController().signal)).rejects.toThrow();
 }
 await expect(createWebSourceGateway({fetch:vi.fn().mockResolvedValue(reply({},503))}).importScore(request,new AbortController().signal)).rejects.toThrow('来源服务暂不可用');
});
it('默认fetch与真实轮询等待支持取消、页面关闭释放和无会话操作错误',async()=>{
 vi.useFakeTimers();const fetch=vi.fn().mockResolvedValueOnce(reply({ticket:'t'})).mockResolvedValueOnce(reply({status:'pending',notice:42})).mockResolvedValue(reply({}));
 let pagehide!:()=>void;vi.stubGlobal('fetch',fetch);vi.stubGlobal('addEventListener',(_event:string,handler:()=>void)=>{pagehide=handler;});
 const gateway=createWebSourceGateway();await expect(gateway.openLogin()).rejects.toThrow('先开始');await expect(gateway.openTarget()).rejects.toThrow('先开始');await gateway.cancel('stale');
 const run=gateway.importScore(request,new AbortController().signal),cancelled=expect(run).rejects.toThrow();await vi.waitFor(()=>expect(fetch).toHaveBeenCalledTimes(2));pagehide();await cancelled;
 expect(fetch.mock.calls.some(call=>call[1]?.method==='DELETE')).toBe(true);await gateway.cancel(request.operationId);pagehide();
});
it('创建中外部取消仍释放迟到ticket，清理失败不掩盖取消原因',async()=>{
 let finish!:(value:Response)=>void;const controller=new AbortController();const fetch=vi.fn(async(_url:unknown,init?:RequestInit)=>init?.method==='POST'?new Promise<Response>(resolve=>{finish=resolve;}):Promise.reject(new Error('cleanup network error')));
 const gateway=createWebSourceGateway({fetch}),run=gateway.importScore(request,controller.signal),rejected=expect(run).rejects.toMatchObject({name:'AbortError'});await vi.waitFor(()=>expect(finish).toBeTypeOf('function'));controller.abort();finish(reply({ticket:'late'}));await rejected;
});
it('已有ticket的会话取消和迟到poll不会影响新的成功导入',async()=>{
 let finish!:(value:Response)=>void;let starts=0;let polling=false;
 const fetch=vi.fn(async(_url:unknown,init?:RequestInit)=>init?.method==='POST'?reply({ticket:`t${++starts}`}):init?.method==='DELETE'?reply({}):starts===1?new Promise<Response>(resolve=>{polling=true;finish=resolve;}):reply(ready()));
 const gateway=createWebSourceGateway({fetch}),old=gateway.importScore(request,new AbortController().signal),cancelled=expect(old).rejects.toThrow();await vi.waitFor(()=>expect(polling).toBe(true));await gateway.cancel('stale');await gateway.cancel(request.operationId);
 const next=gateway.importScore({...request,operationId:'new'},new AbortController().signal);finish(reply(ready()));await cancelled;expect((await next).sourceId).toBe(request.sourceId);
});
it('等待登录的状态及操作可用，预览与来源失败不能当成功',async()=>{
 const notices=vi.fn(),session=vi.fn(),fetch=vi.fn().mockResolvedValueOnce(reply({ticket:'ticket'})).mockResolvedValueOnce(reply({status:'pending',needsLogin:true,notice:'请登录'})).mockResolvedValueOnce(reply(ready())).mockResolvedValue(reply({}));
 const gateway=createWebSourceGateway({fetch,onNotice:notices,onSession:session,wait:async()=>{await gateway.openLogin();await gateway.openTarget();}});
 // Login actions have their own responses and must not consume the next poll.
 fetch.mockImplementation(async(url:string,options?:RequestInit)=>url.endsWith('/login')||url.endsWith('/target')?reply({}):options?.method==='POST'?reply({ticket:'ticket'}):options?.method==='DELETE'?reply({}):fetch.mock.calls.filter(call=>call[0]==='/api/source-import/ticket'&&!call[1]?.method).length===1?reply({status:'pending',needsLogin:true,notice:'请登录'}):reply(ready()));
 await gateway.importScore(request,new AbortController().signal);expect(notices).toHaveBeenCalledWith('请登录');expect(session).toHaveBeenCalledWith({needsLogin:true,loginOpened:false});
 const bad=vi.fn().mockResolvedValueOnce(reply({ticket:'t'})).mockResolvedValueOnce(reply({status:'failed',error:'今日额度已用完'})).mockResolvedValue(reply({}));await expect(createWebSourceGateway({fetch:bad}).importScore(request,new AbortController().signal)).rejects.toThrow('今日额度');
});
it('不支持的API、无效结果、预先取消和读取中取消不会返回假成功',async()=>{
 const controller=new AbortController();controller.abort();const fetch=vi.fn();await expect(createWebSourceGateway({fetch}).importScore(request,controller.signal)).rejects.toThrow();expect(fetch).not.toHaveBeenCalled();
 for(const result of [reply({},404),reply({error:'来源服务不可用'},503),new Response('<html/>')])await expect(createWebSourceGateway({fetch:vi.fn().mockResolvedValue(result)}).importScore(request,new AbortController().signal)).rejects.toThrow();
 const aborted=new AbortController(),poll=vi.fn().mockResolvedValueOnce(reply({ticket:'t'})).mockResolvedValueOnce(reply({status:'pending'})).mockResolvedValue(reply({}));
 const run=createWebSourceGateway({fetch:poll,wait:async()=>{aborted.abort();}}).importScore(request,aborted.signal);await expect(run).rejects.toThrow();expect(poll.mock.calls.some(call=>call[1]?.method==='DELETE')).toBe(true);
});
it('创建会话尚未返回时被新任务替换，旧ticket迟到后仍释放',async()=>{
 let finish!:(value:Response)=>void;let starts=0;
 const fetch=vi.fn(async(_url:unknown,init?:RequestInit)=>init?.method==='POST'?(++starts===1?new Promise<Response>(resolve=>{finish=resolve;}):reply({ticket:'next'})):init?.method==='DELETE'?reply({}):reply(ready()));
 const gateway=createWebSourceGateway({fetch}),old=gateway.importScore(request,new AbortController().signal),cancelled=expect(old).rejects.toThrow();
 await vi.waitFor(()=>expect(starts).toBe(1));await gateway.importScore({...request,operationId:'next'},new AbortController().signal);finish(reply({ticket:'old'}));await cancelled;
 expect(fetch.mock.calls.some(call=>call[0]==='/api/source-import/old'&&call[1]?.method==='DELETE')).toBe(true);
});
