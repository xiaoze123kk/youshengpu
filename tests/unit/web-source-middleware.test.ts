import {it,expect,vi,afterEach} from 'vitest';
import {createServer,type Server} from 'node:http';
import {webSourceMiddleware,webSourcePlugin} from '../../src/server/web-source-middleware';
import type {WebSourceService} from '../../src/server/web-source-service';
const servers:Server[]=[];
afterEach(async()=>{await Promise.all(servers.map(server=>new Promise<void>(resolve=>server.close(()=>resolve()))));servers.length=0;});
async function setup(){
 const service={start:vi.fn(async()=> 'ticket'),poll:vi.fn(()=>({status:'pending'})),cancel:vi.fn(async()=>{}),login:vi.fn(async()=>{}),target:vi.fn(async()=>{})};
 const middleware=webSourceMiddleware(service as unknown as WebSourceService),server=createServer((req,res)=>void middleware(req,res,()=>{res.statusCode=404;res.end();}));servers.push(server);await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base=`http://127.0.0.1:${(server.address() as {port:number}).port}`;return {service,middleware,base};
}
it('同源Web请求可创建、轮询、登录、回到目标和取消来源会话',async()=>{
 const {service,base}=await setup(),path=base+'/api/source-import';
 const create=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','Origin':base},body:JSON.stringify({operationId:'op',sourceId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'})});expect(await create.json()).toEqual({ticket:'ticket'});
 expect((await fetch(path+'/ticket')).status).toBe(200);
 for(const action of ['login','target'])expect((await fetch(path+`/ticket/${action}`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status).toBe(200);
 expect((await fetch(path+'/ticket',{method:'DELETE'})).status).toBe(200);expect(service.cancel).toHaveBeenCalledWith('ticket');expect(service.login).toHaveBeenCalledOnce();expect(service.target).toHaveBeenCalledOnce();
});
it('拒绝跨站来源、无效Host、请求过大和错误方法，普通页面交给Vite',async()=>{
 const {base,middleware}=await setup(),path=base+'/api/source-import';
 expect((await fetch(path,{headers:{Origin:'https://evil.test'}})).status).toBe(403);
 for(const headers of [{'sec-fetch-site':'cross-site'},{host:'evil.test'},{host:'localhost.evil.test'}]){const res={statusCode:0,setHeader:vi.fn(),end:vi.fn()};await middleware({url:'/api/source-import',socket:{remoteAddress:'127.0.0.1'},headers:{host:new URL(base).host,...headers}} as any,res as any,vi.fn());expect(res.statusCode).toBe(403);}
 expect((await fetch(path,{method:'POST',body:'{}'})).status).toBe(415);
 for(const [body,status] of [['x',400],['[]',400],['{}',400],['"x"',400],['x'.repeat(5000),413]] as const)expect((await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body})).status).toBe(status);
 expect((await fetch(path+'/ticket/bad')).status).toBe(404);expect((await fetch(path,{method:'PUT'})).status).toBe(405);expect((await fetch(base+'/other')).status).toBe(404);
});
it('服务错误只返回明确错误，不输出堆栈；远端来源API被拒绝',async()=>{
 const {service,base,middleware}=await setup();service.poll.mockImplementation(()=>{throw new Error('来源会话不存在');});const result=await fetch(base+'/api/source-import/missing');expect(result.status).toBe(400);expect(await result.json()).toEqual({error:'来源会话不存在'});
 const res={setHeader:vi.fn(),end:vi.fn(),statusCode:0};await middleware({url:'/api/source-import',socket:{remoteAddress:'192.168.1.2'},headers:{}} as any,res as any,vi.fn());expect(res.statusCode).toBe(403);
 service.poll.mockImplementation(()=>{throw 'unknown';});expect(await (await fetch(base+'/api/source-import/missing')).json()).toEqual({error:'来源服务读取失败'});
 const missing={setHeader:vi.fn(),end:vi.fn(),statusCode:0};await middleware({url:'/api/source-import',socket:{remoteAddress:'::1'},headers:{}} as any,missing as any,vi.fn());expect(missing.statusCode).toBe(403);
});
it('开发和生产预览均注册同一个来源服务，退出后释放',async()=>{
 const plugin=webSourcePlugin() as any,use=vi.fn(),once=vi.fn();plugin.configResolved({root:process.cwd()});plugin.configureServer({middlewares:{use},httpServer:{once}});plugin.configurePreviewServer({middlewares:{use},httpServer:{once}});expect(use).toHaveBeenCalledTimes(2);for(const call of once.mock.calls)await call[1]();await plugin.closeBundle();
 const empty=webSourcePlugin() as any;await empty.closeBundle();
});
