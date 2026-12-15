import {createServer} from 'node:http';
import {readFile,realpath,stat} from 'node:fs/promises';
import path from 'node:path';
import {webSourceMiddleware} from './web-source-middleware';
import {WebSourceService} from './web-source-service';
import {createSourceBrowserFactory} from './source-browser';

const types:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.wasm':'application/wasm','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.sf2':'application/octet-stream','.gp':'application/octet-stream'};

/** A local-only production host; browser data keeps the same fixed origin across launches. */
export function createLocalWebServer(options:{root:string;version:string;service?:WebSourceService}){
 const directory=path.resolve(options.root,'dist');
 const service=options.service??new WebSourceService(createSourceBrowserFactory(options.root));
 const middleware=webSourceMiddleware(service);
 const server=createServer(async(req,res)=>{
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  const fail=(status:number)=>{res.statusCode=status;res.end();};
  const host=req.headers.host;
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress??'')||!host||!/^127\.0\.0\.1:\d+$/.test(host)||(req.headers.origin&&req.headers.origin!==`http://${host}`)||req.headers['sec-fetch-site']==='cross-site'){fail(403);return;}
  if(req.url?.startsWith('/api/source-import')){await middleware(req,res,()=>fail(404));return;}
  if(req.method!=='GET'&&req.method!=='HEAD'){fail(405);return;}
  if(req.url==='/api/local-status'){
   res.setHeader('Content-Type','application/json; charset=utf-8');res.end(req.method==='HEAD'?undefined:JSON.stringify({app:'youshengpu-web',version:options.version}));return;
  }
  try{
   const pathname=decodeURIComponent((req.url??'/').split('?')[0]);
   if(pathname.includes('\0')||pathname.includes('\\')||pathname.split('/').some(part=>part.startsWith('.'))){fail(404);return;}
   const file=await realpath(path.join(directory,pathname==='/'?'index.html':pathname));
   const relative=path.relative(await realpath(directory),file);
   if(relative.startsWith('..')||path.isAbsolute(relative)||!(await stat(file)).isFile()){fail(404);return;}
   const bytes=await readFile(file);
   res.setHeader('Content-Type',types[path.extname(file)]??'application/octet-stream');
   res.setHeader('Content-Length',bytes.length);res.end(req.method==='HEAD'?undefined:bytes);
  }catch{fail(404);}
 });
 server.once('close',()=>void service.dispose());
 return server;
}
