import {it,expect,vi} from 'vitest';
import {WebSourceService,type BrowserEvents} from '../../src/server/web-source-service';
import {minimalColumns,sourceBytes} from '../fixtures/yopu';
import {brotliCompressSync} from 'node:zlib';
const request={operationId:'web-test',sourceId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'};
function packet(total=1,id=request.sourceId,extra:Record<string,unknown>={},includeScore=true){
 const header=brotliCompressSync(Buffer.from(JSON.stringify({id,title:'测试曲谱',format:'gp',totalBarNum:total,trailerBarNum:1,...extra}))),tail=includeScore?brotliCompressSync(sourceBytes(minimalColumns(),['C'])):Buffer.alloc(0);
 const bytes=Buffer.alloc(4+header.length+tail.length);bytes.writeUInt32LE(header.length);bytes.set(header,4);bytes.set(tail,4+header.length);let state=bytes.length%65536;
 for(let i=bytes.length-1;i>0;i--){state=(state*601+11)%65536;const j=Math.floor(state/65536*(i+1));[bytes[i],bytes[j]]=[bytes[j],bytes[i]];}return bytes;
}
function setup(){let events!:BrowserEvents;const driver={login:vi.fn(async()=>{}),target:vi.fn(async()=>{}),close:vi.fn(async()=>{})};const open=vi.fn(async(_request:unknown,handlers:BrowserEvents)=>{events=handlers;return driver;});const service=new WebSourceService(open,{token:()=> 'test-ticket',timeoutMs:10000});return {service,driver,open,events:()=>events};}
it('Web服务拒绝非法链接，单个来源会话独立验证与完整数据返回',async()=>{
 const s=setup();await expect(s.service.start({...request,url:'https://evil.test'})).rejects.toThrow('链接');
 const ticket=await s.service.start(request);await vi.waitFor(()=>expect(s.open).toHaveBeenCalledOnce());
 s.events().capture(packet());await vi.waitFor(()=>expect(s.service.poll(ticket).status).toBe('ready'));
 expect(s.service.poll(ticket)).toMatchObject({status:'ready',sourceId:request.sourceId,metadata:{totalBarNum:1},scoreBase64:expect.any(String)});await s.service.dispose();
});
it('来源业务错误、缺数据和身份错误均不返回ready，终态忽略迟到事件',async()=>{
 for(const bytes of [packet(1,request.sourceId,{quotaExceeded:true}),packet(1,request.sourceId,{},false),packet(0),packet(1,'abcdefgh')]){
  const s=setup(),ticket=await s.service.start(request);await Promise.resolve();s.events().capture(bytes);expect(s.service.poll(ticket).status).toBe('failed');s.events().notice('late',true);s.events().capture(packet());expect(s.service.poll(ticket).status).toBe('failed');await s.service.dispose();
 }
 const s=setup(),ticket=await s.service.start(request);await Promise.resolve();s.events().capture(packet());s.events().fail('late');s.events().notice('late',true);expect(s.service.poll(ticket).status).toBe('ready');await s.service.dispose();
 await expect(s.service.start(request)).rejects.toThrow('关闭');
});
it('开窗中取消、后续再导入、并发争用同一profile及关闭失败均能隔离',async()=>{
 let opened!:(value:any)=>void;const driver={login:vi.fn(async()=>{}),target:vi.fn(async()=>{}),close:vi.fn(async()=>{})};
 const service=new WebSourceService(async()=>new Promise(resolve=>{opened=resolve;}));const ticket=await service.start(request);await Promise.resolve();
 const login=service.login(ticket),rejected=expect(login).rejects.toThrow('结束'),cancel=service.cancel(ticket);opened(driver);await rejected;await cancel;expect(driver.login).not.toHaveBeenCalled();await service.dispose();
 const s=setup(),id=await s.service.start(request);await Promise.resolve();await expect(s.service.start({...request,operationId:'bad operation'})).rejects.toThrow('标识');
 let close!:(value:void)=>void;s.driver.close.mockImplementationOnce(()=>new Promise(resolve=>{close=resolve;}));s.events().fail('error');await Promise.resolve();
 const one=s.service.start({...request,operationId:'one'}),two=s.service.start({...request,operationId:'two'}),denied=expect(two).rejects.toThrow('正在导入');close();await one;await denied;
 s.driver.close.mockRejectedValueOnce('close error');await s.service.dispose();expect(id).toBeTruthy();
 const failed=new WebSourceService(async()=>{throw 'unknown';}),token=await failed.start(request);await vi.waitFor(()=>expect(failed.poll(token)).toMatchObject({status:'failed',error:'来源读取失败，请重试'}));await failed.dispose();
});
it('失联页面释放浏览器，持续轮询的登录等待不会因idle超时被中断',async()=>{
 vi.useFakeTimers();try{
  const driver={login:vi.fn(async()=>{}),target:vi.fn(async()=>{}),close:vi.fn(async()=>{})};
  const service=new WebSourceService(async()=>driver,{idleTimeoutMs:1000,timeoutMs:5000}),ticket=await service.start(request);await Promise.resolve();
  await vi.advanceTimersByTimeAsync(700);expect(service.poll(ticket).status).toBe('pending');await vi.advanceTimersByTimeAsync(700);expect(service.poll(ticket).status).toBe('pending');
  await vi.advanceTimersByTimeAsync(1600);expect(service.poll(ticket)).toMatchObject({status:'failed',error:expect.stringContaining('中断')});await service.dispose();
 }finally{vi.useRealTimers();}
});
it('预览不能保存：提示登录，打开来源窗口后重新读取完整曲谱',async()=>{
 const s=setup(),ticket=await s.service.start(request);await vi.waitFor(()=>expect(s.open).toHaveBeenCalledOnce());s.events().capture(packet(99));
 expect(s.service.poll(ticket)).toMatchObject({status:'pending',needsLogin:true,notice:expect.stringContaining('1/99')});
 await s.service.login(ticket);expect(s.driver.login).toHaveBeenCalledOnce();await s.service.target(ticket);expect(s.driver.target).toHaveBeenCalledOnce();
 s.events().capture(packet());expect(s.service.poll(ticket).status).toBe('ready');await s.service.dispose();
});
it('取消和迟到结果隔离；服务只允许一个活动来源，dispose关闭浏览器',async()=>{
 const s=setup(),ticket=await s.service.start(request);await vi.waitFor(()=>expect(s.open).toHaveBeenCalledOnce());
 await expect(s.service.start({...request,operationId:'next'})).rejects.toThrow('正在导入');
 await s.service.cancel(ticket);s.events().capture(packet());expect(s.service.poll(ticket).status).toBe('cancelled');expect(s.driver.close).toHaveBeenCalled();
 await expect(s.service.login(ticket)).rejects.toThrow('结束');expect(()=>s.service.poll('unknown')).toThrow('不存在');await s.service.dispose();
});
it('来源额度、损坏数据、窗口关闭、启动失败和超时均清晰失败',async()=>{
 vi.useFakeTimers();try{const s=setup(),ticket=await s.service.start(request);await Promise.resolve();await Promise.resolve();s.events().capture(Uint8Array.of(1));expect(s.service.poll(ticket)).toMatchObject({status:'failed',error:expect.stringContaining('损坏')});await s.service.dispose();
 const t=setup(),other=await t.service.start(request);await Promise.resolve();t.events().notice('请在来源窗口登录',true);expect(t.service.poll(other)).toMatchObject({needsLogin:true});await vi.advanceTimersByTimeAsync(10000);expect(t.service.poll(other)).toMatchObject({status:'failed',error:expect.stringContaining('超时')});await t.service.dispose();
 const failed=new WebSourceService(async()=>{throw new Error('无法启动来源浏览器');},{token:()=> 'failed'}),id=await failed.start(request);await vi.waitFor(()=>expect(failed.poll(id)).toMatchObject({status:'failed',error:'无法启动来源浏览器'}));await failed.dispose();
 const closed=setup(),last=await closed.service.start(request);await Promise.resolve();closed.events().fail('来源窗口已关闭');expect(closed.service.poll(last)).toMatchObject({status:'failed',error:'来源窗口已关闭'});await closed.service.dispose();
 }finally{vi.useRealTimers();}
});
