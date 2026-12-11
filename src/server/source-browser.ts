import path from 'node:path';
import {mkdir,readFile} from 'node:fs/promises';
import type {BrowserContext,Page} from 'playwright';
import {CaptureAssembler,parseCaptureStatus} from '../sources/yopu/capture';
import type {SourceBrowserFactory} from './web-source-service';

export function sourceNavigationAllowed(input:string):boolean {
 let url:URL;try{url=new URL(input);}catch{return false;}
 if(url.protocol!=='https:'||url.port||url.username||url.password)return false;
 if(url.hostname==='yopu.co')return true;
 if(url.hostname!=='open.weixin.qq.com'||url.pathname!=='/connect/qrconnect')return false;
 const redirects=url.searchParams.getAll('redirect_uri');if(redirects.length!==1)return false;
 try{const callback=new URL(redirects[0]);return callback.origin==='https://yopu.co'&&!callback.username&&!callback.password&&callback.pathname==='/cb/wx';}catch{return false;}
}

/** Browser and login state stay in a project-owned profile, separate from the user's browser. */
export function createSourceBrowserFactory(root:string):SourceBrowserFactory {
 return async(request,events)=>{
  const {chromium}=await import('playwright');
  const cache=path.join(root,'.cache'),temporary=path.join(cache,'web-source-temp'),profile=path.join(cache,'web-source-profile');
  const installed=chromium.executablePath().split(/[\\/]/),browserIndex=installed.findIndex(part=>/^chromium-\d+$/.test(part));
  if(browserIndex<0)throw new Error('项目 Chromium 路径无效，请检查浏览器依赖');
  const executablePath=path.join(cache,'ms-playwright',...installed.slice(browserIndex));
  await mkdir(temporary,{recursive:true});await mkdir(profile,{recursive:true});
  const capture=await readFile(path.join(root,'src-tauri/source-capture.js'),'utf8');
  let context:BrowserContext|undefined,page:Page|undefined,stopped=false,generation=0,timer:ReturnType<typeof setTimeout>|undefined;
  const identity={version:1,operationId:request.operationId,targetId:request.sourceId};
  const init=`globalThis.__YOUSHENGPU_CAPTURE_CONFIG__=${JSON.stringify(identity)};\n${capture}`;
  const launch=async(visible:boolean)=>{
   const revision=++generation;if(timer)clearTimeout(timer);const old=context;context=undefined;await old?.close();
   if(stopped)return;
   const next=await chromium.launchPersistentContext(profile,{
    executablePath,
    headless:!visible,viewport:{width:1050,height:800},timeout:30000,
    // The site serves a plain 401 page for HeadlessChrome's default user-agent.
    userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
    args:visible?['--start-minimized','--mute-audio']:['--mute-audio'],
    env:{...process.env,TEMP:temporary,TMP:temporary,PLAYWRIGHT_BROWSERS_PATH:path.join(cache,'ms-playwright')},
   });
   if(stopped||revision!==generation){await next.close();return;}context=next;
   await next.addInitScript({content:init});
   await next.route('**/*',route=>{
    const req=route.request();if(req.isNavigationRequest()&&req.frame().parentFrame()===null&&!sourceNavigationAllowed(req.url()))return route.abort();return route.continue();
   });
   page=next.pages()[0]??await next.newPage();
   const currentPage=page;
   next.on('close',()=>{if(!stopped&&revision===generation)events.fail('来源窗口已关闭，请重新导入');});
   currentPage.on('close',()=>{if(!stopped&&revision===generation)events.fail('来源窗口已关闭，请重新导入');});
   const poll=async()=>{
    if(stopped||revision!==generation)return;
    try{
     const raw=await currentPage.evaluate(operationId=>(globalThis as any).__YOUSHENGPU_CAPTURE__?.poll(operationId)??null,request.operationId);
     const status=parseCaptureStatus(raw,identity);
     if(status?.status==='failed'){events.fail(`来源读取失败：${status.code}`);return;}
     if(status?.status==='ready'){
      try{
       const assembler=new CaptureAssembler(status);
       for(let index=0;index<status.chunkCount;index++){
        const chunk=await currentPage.evaluate(({id,capture,index})=>(globalThis as any).__YOUSHENGPU_CAPTURE__?.read(id,capture,index),{id:request.operationId,capture:status.captureId,index});assembler.append(chunk);
       }
       if(!stopped&&revision===generation)events.capture(assembler.finish());
      }finally{if(!currentPage.isClosed())await currentPage.evaluate(({id,capture})=>(globalThis as any).__YOUSHENGPU_CAPTURE__?.release(id,capture),{id:request.operationId,capture:status.captureId});}
     }
    }catch(error){
     // Navigation destroys the old execution context; the new page gets the same observer.
     if(!stopped&&revision===generation&&currentPage.isClosed()){events.fail('来源窗口已关闭，请重新导入');return;}
     if(!stopped&&revision===generation&&!(error instanceof Error&&/Execution context was destroyed|Cannot find context/.test(error.message))){events.fail('来源读取失败，请重新导入');return;}
    }
    if(!stopped&&revision===generation){timer=setTimeout(()=>void poll(),350);timer.unref?.();}
   };
   void poll();
   const response=await currentPage.goto(visible?'https://yopu.co/start':request.url,{waitUntil:'domcontentloaded',timeout:30000});
   if(response?.status()===401)events.notice('需要登录有谱么，请打开来源登录窗口后读取曲谱',true);
   else if(response&&response.status()>=400)events.fail(`有谱么页面访问失败（${response.status()}），请检查链接或稍后重试`);
   if(visible)events.notice('请在独立来源窗口完成登录，再点击“已登录，读取曲谱”',true);
  };
  const close=async()=>{stopped=true;generation++;if(timer)clearTimeout(timer);const owned=context;context=undefined;await owned?.close();};
  try{await launch(false);}catch(error){await close();throw error;}
  return {login:()=>launch(true),target:async()=>{if(!page||page.isClosed())throw new Error('来源窗口已关闭，请重新导入');await page.goto(request.url,{waitUntil:'domcontentloaded',timeout:30000});},close};
 };
}
