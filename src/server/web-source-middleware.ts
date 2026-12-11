import type {IncomingMessage,ServerResponse} from 'node:http';
import type {Plugin} from 'vite';
import type {SourceRequest} from '../core/contracts';
import {createSourceBrowserFactory} from './source-browser';
import {WebSourceService} from './web-source-service';

/** Source APIs stay loopback-only even if the static UI is exposed on the LAN. */
export function webSourceMiddleware(service:WebSourceService){
 return async(req:IncomingMessage,res:ServerResponse,next:()=>void)=>{
  const pathname=req.url?.split('?')[0]??'';if(pathname!=='/api/source-import'&&!pathname.startsWith('/api/source-import/')){next();return;}
  const send=(status:number,value:unknown)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(value));};
  try{
   const remote=req.socket.remoteAddress;if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote??'')){send(403,{error:'来源导入服务仅供本机 Web 使用'});return;}
   const host=req.headers.host;
   if(!host||!['localhost','127.0.0.1','[::1]'].some(name=>host===name||host.startsWith(`${name}:`))){send(403,{error:'来源请求地址无效'});return;}
   const origin=req.headers.origin,site=req.headers['sec-fetch-site'];
   if((origin&&origin!==`http://${host}`&&origin!==`https://${host}`)||site==='cross-site'){send(403,{error:'来源请求必须由当前 Web 页面发起'});return;}
   if(req.method==='POST'&&!String(req.headers['content-type']).startsWith('application/json')){send(415,{error:'来源请求格式无效'});return;}
   const match=/^\/api\/source-import(?:\/([-\w]{1,128})(?:\/(login|target))?)?$/.exec(pathname);if(!match){send(404,{error:'来源会话不存在'});return;}
   const [,ticket,action]=match;
   if(req.method==='POST'&&!ticket){
    let size=0;const chunks:Buffer[]=[];for await(const raw of req){const chunk=Buffer.from(raw);size+=chunk.length;if(size>4096){send(413,{error:'来源请求过大'});return;}chunks.push(chunk);}
    let data:unknown;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{send(400,{error:'来源请求格式无效'});return;}
    if(typeof data!=='object'||data===null||Array.isArray(data)||!['operationId','sourceId','url'].every(key=>typeof (data as Record<string,unknown>)[key]==='string')){send(400,{error:'来源请求字段无效'});return;}
    send(200,{ticket:await service.start(data as SourceRequest)});return;
   }
   if(ticket&&!action&&req.method==='GET'){send(200,service.poll(ticket));return;}
   if(ticket&&!action&&req.method==='DELETE'){await service.cancel(ticket);send(200,{cancelled:true});return;}
   if(ticket&&action&&req.method==='POST'){if(action==='login')await service.login(ticket);else await service.target(ticket);send(200,{accepted:true});return;}
   send(405,{error:'来源请求方法不支持'});
  }catch(error){send(400,{error:error instanceof Error?error.message.slice(0,2000):'来源服务读取失败'});}
 };
}
export function webSourcePlugin():Plugin {
 let root=process.cwd(),service:WebSourceService|undefined;
 const create=()=>service??=new WebSourceService(createSourceBrowserFactory(root));
 return {name:'youshengpu-web-source',configResolved(config){root=config.root;},
  configureServer(server){server.middlewares.use(webSourceMiddleware(create()));server.httpServer?.once('close',()=>void service?.dispose());},
  configurePreviewServer(server){server.middlewares.use(webSourceMiddleware(create()));server.httpServer.once('close',()=>void service?.dispose());},
  async closeBundle(){await service?.dispose();},
 };
}
