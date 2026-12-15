import {afterEach,expect,it,vi} from 'vitest';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import path from 'node:path';
import {request} from 'node:http';
import {createLocalWebServer} from '../../src/server/local-web-server';

const cleanups:Array<()=>Promise<void>>=[];
afterEach(async()=>{for(const cleanup of cleanups.reverse())await cleanup();cleanups.length=0;});
async function setup(){
 const root=await mkdtemp(path.resolve('.cache/local-web-test-'));cleanups.push(()=>rm(root,{recursive:true,force:true}));
 await mkdir(path.join(root,'dist/assets'),{recursive:true});
 await writeFile(path.join(root,'dist/index.html'),'<h1>有声谱</h1>');
 await writeFile(path.join(root,'dist/assets/test.wasm'),new Uint8Array([0,97,115,109]));
 await writeFile(path.join(root,'dist/assets/a b.js'),'export default 1');
 await writeFile(path.join(root,'private.txt'),'secret');
 await writeFile(path.join(root,'dist/assets/test.bin'),'data');
 await symlink(root,path.join(root,'dist/outside'),'junction');
 const service={start:vi.fn(async()=> 'ticket'),poll:vi.fn(()=>({status:'pending'})),dispose:vi.fn(async()=>{})};
 const server=createLocalWebServer({root,version:'0.1.0',service:service as any});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 cleanups.push(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
 return {base:`http://127.0.0.1:${(server.address() as any).port}`,service,server,root};
}
it('提供构建资源、正确MIME及SQLite跨域隔离响应头，HEAD不返回正文',async()=>{
 const {base}=await setup();const response=await fetch(base);
 expect(response.status).toBe(200);expect(await response.text()).toContain('有声谱');
 expect(response.headers.get('cross-origin-opener-policy')).toBe('same-origin');
 expect(response.headers.get('cross-origin-embedder-policy')).toBe('require-corp');
 const wasm=await fetch(base+'/assets/test.wasm');expect(wasm.headers.get('content-type')).toBe('application/wasm');expect((await wasm.arrayBuffer()).byteLength).toBe(4);
 expect(await (await fetch(base+'/assets/a%20b.js')).text()).toBe('export default 1');
 expect(await (await fetch(base,{method:'HEAD'})).text()).toBe('');
 expect((await fetch(base+'/assets/test.bin')).headers.get('content-type')).toBe('application/octet-stream');
 expect((await fetch(base,{headers:{Origin:base}})).status).toBe(200);
});
it('仅允许本机Host和同站请求，不泄漏根目录、隐藏文件或缺失资源',async()=>{
 const {base}=await setup();
 for(const target of ['/private.txt','/.env','/%2e%2e%2fprivate.txt','/%00','/%ZZ','/missing.js','/assets/','/outside/private.txt','/assets%5ctest.bin','/api/source-import-bad'])expect((await fetch(base+target)).status).toBeGreaterThanOrEqual(400);
 const status=await new Promise(resolve=>{const req=request(base,{headers:{Host:'evil.test'}},res=>{res.resume();resolve(res.statusCode);});req.end();});
 expect(status).toBe(403);
 expect((await fetch(base,{headers:{Origin:'https://evil.test'}})).status).toBe(403);
 expect((await fetch(base,{headers:{'sec-fetch-site':'cross-site'}})).status).toBe(403);
 expect((await fetch(base,{method:'POST'})).status).toBe(405);
});
it('健康检查识别既有服务，来源API复用原导入逻辑，关闭释放会话',async()=>{
 const {base,service}=await setup();expect(await (await fetch(base+'/api/local-status')).json()).toEqual({app:'youshengpu-web',version:'0.1.0'});
 expect(await (await fetch(base+'/api/local-status',{method:'HEAD'})).text()).toBe('');
 const response=await fetch(base+'/api/source-import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operationId:'test',sourceId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'})});
 expect(await response.json()).toEqual({ticket:'ticket'});expect(service.start).toHaveBeenCalledOnce();
});
it('缺失Host、非本机连接被拒绝，默认首页和默认来源服务可创建及释放',async()=>{
 const {server,root,service}=await setup();
 const handler=server.listeners('request')[0] as any;
 for(const req of [
  {socket:{},headers:{}},
  {socket:{remoteAddress:'127.0.0.1'},headers:{}},
  {socket:{remoteAddress:'192.168.1.2'},headers:{host:'127.0.0.1:5273'}},
 ]){const res={setHeader:vi.fn(),end:vi.fn(),statusCode:200};await handler(req,res);expect(res.statusCode).toBe(403);}
 const res={setHeader:vi.fn(),end:vi.fn(),statusCode:200};
 await handler({method:'GET',socket:{remoteAddress:'127.0.0.1'},headers:{host:'127.0.0.1:5273'}},res);expect(res.statusCode).toBe(200);
 server.emit('close');expect(service.dispose).toHaveBeenCalledOnce();
 const defaultServer=createLocalWebServer({root,version:'0.1.0'});defaultServer.emit('close');
});
