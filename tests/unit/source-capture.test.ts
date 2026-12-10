import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {fileURLToPath} from 'node:url';

const scriptPath=fileURLToPath(new URL('../../src-tauri/source-capture.js',import.meta.url));
const source=readFileSync(scriptPath,'utf8');
const config={version:1,operationId:'test-op',targetId:'6PMV0bzp'};
const response=(bytes:Uint8Array,url='https://yopu.co/z/data',type='application/octet-stream')=>{const value=new Response(new Uint8Array(bytes).buffer,{headers:{'Content-Type':type}});Object.defineProperty(value,'url',{value:url});return value;};
const settle=()=>new Promise<void>(resolve=>setImmediate(resolve));

function harness(url='https://yopu.co/view/6PMV0bzp',initial:unknown=config,fetchOverride?:()=>Promise<Response>,sendFailure=false){
 const replies:Response[]=[];
 class Xhr extends EventTarget{responseURL='https://yopu.co/z/data';response:unknown;status=200;open(){};getResponseHeader(){return 'application/octet-stream';}send(){if(sendFailure)throw new Error('source transport failure');};finish(value:unknown){this.response=value;this.dispatchEvent(new Event('loadend'));}}
 const context:any={URL,Response,Request,Blob,Uint8Array,ArrayBuffer,TextEncoder,btoa,atob,location:{href:url},XMLHttpRequest:Xhr,fetch:fetchOverride||(()=>Promise.resolve(replies.shift()!)),__YOUSHENGPU_CAPTURE_CONFIG__:initial};context.top=context;context.self=context;
 runInNewContext(source,context,{filename:scriptPath});return {context,api:context.__YOUSHENGPU_CAPTURE__,replies,Xhr};
}

it('document-start自动初始化，fetch克隆响应且原站点仍取得原响应',async()=>{
 const {context,api,replies}=harness();const original=response(new Uint8Array([1,2,3]));replies.push(original);
 expect(await context.fetch('/z/data')).toBe(original);await settle();
 const status=api.poll('test-op');expect(status).toMatchObject({...config,status:'ready',totalBytes:3,chunkCount:1,encoding:'base64'});
 expect(api.read('test-op',status.captureId,0).data).toBe('AQID');expect(await original.arrayBuffer()).toEqual(new Uint8Array([1,2,3]).buffer);
 expect(api.release('test-op',status.captureId)).toBe(true);expect(api.poll('test-op').status).toBe('pending');
});

it('只接收顶层目标页、同源/z/和octet-stream响应',async()=>{
 for(const url of ['not a url','https://user:private@yopu.co/view/6PMV0bzp','https://evil.example/view/6PMV0bzp','http://yopu.co/view/6PMV0bzp','https://yopu.co/view/813E9WkP','https://yopu.co/view/6PMV0bzp/']){
  const {context,api,replies}=harness(url);replies.push(response(new Uint8Array([1])));await context.fetch('/z/data');await settle();expect(api.poll('test-op').status).toBe('pending');
 }
 const {context,api,replies}=harness();
 for(const value of [response(new Uint8Array([1]),'bad url'),response(new Uint8Array([1]),'https://evil.example/z/data'),response(new Uint8Array([1]),'https://yopu.co/assets/font'),response(new Uint8Array([1]),'https://yopu.co/z/data','application/json'),new Response('bad',{status:500})]){replies.push(value);await context.fetch('/z/data');}
 context.top={};replies.push(response(new Uint8Array([1])));await context.fetch('/z/data');await settle();expect(api.poll('test-op').status).toBe('pending');
});

it('分块读取有界，队列满后不再缓存，释放后可继续',async()=>{
 const {context,api,replies}=harness();const bytes=new Uint8Array(32769);bytes[32768]=9;
 for(let i=0;i<3;i++){replies.push(response(bytes));await context.fetch('/z/data');await settle();}
 const first=api.poll('test-op');expect(first.chunkCount).toBe(2);expect(api.read('test-op',first.captureId,0).data.length).toBe(43692);expect(api.read('test-op',first.captureId,1).data).toBe('CQ==');
 for(const args of [['old',first.captureId,0],['test-op','bad',0],['test-op',first.captureId,-1],['test-op',first.captureId,2],['test-op',first.captureId,.5]])expect(api.read(...args)).toBeNull();
 expect(api.release('old',first.captureId)).toBe(false);expect(api.release('test-op','bad')).toBe(false);expect(api.release('test-op',first.captureId)).toBe(true);
 const second=api.poll('test-op');expect(second.captureId).not.toBe(first.captureId);api.release('test-op',second.captureId);expect(api.poll('test-op').status).toBe('pending');
});

it('取消和换任务清空数据，迟到响应不能污染新任务',async()=>{
 let release!:(value:Response)=>void;const deferred=new Promise<Response>(resolve=>release=resolve);
 const fresh=harness(undefined,config,()=>deferred);
 const request=fresh.context.fetch('/z/data');expect(fresh.api.cancel('old')).toBe(false);expect(fresh.api.cancel('test-op')).toBe(true);expect(fresh.api.poll('test-op').status).toBe('cancelled');
 expect(fresh.api.start({...config,operationId:'next'})).toBe(true);release(response(new Uint8Array([1])));await request;await settle();expect(fresh.api.poll('next').status).toBe('pending');expect(fresh.api.poll('test-op')).toBeNull();
});

it('超限与读取异常返回稳定失败码，空响应忽略',async()=>{
 const {context,api,replies}=harness();replies.push(response(new Uint8Array()));await context.fetch('/z/data');await settle();expect(api.poll('test-op').status).toBe('pending');
 replies.push(response(new Uint8Array(2097153)));await context.fetch('/z/data');await settle();expect(api.poll('test-op')).toMatchObject({status:'failed',code:'response-too-large'});
 api.start(config);const broken=response(new Uint8Array([1]));Object.defineProperty(broken,'clone',{value:()=>{throw Error('private detail');}});replies.push(broken);await context.fetch('/z/data');await settle();expect(api.poll('test-op')).toMatchObject({status:'failed',code:'capture-read-failed'});expect(JSON.stringify(api.poll('test-op'))).not.toContain('private');
});

it('XHR只复制arraybuffer或blob，不改变站点response和异常语义',async()=>{
 const {api,Xhr}=harness();const xhr=new Xhr();xhr.open();xhr.send();const bytes=new Uint8Array([4,5]);xhr.finish(bytes.buffer);await settle();let ready=api.poll('test-op');expect(api.read('test-op',ready.captureId,0).data).toBe('BAU=');expect(xhr.response).toBe(bytes.buffer);api.release('test-op',ready.captureId);
 const blob=new Xhr();blob.open();blob.send();blob.finish(new Blob([new Uint8Array([6])]));await settle();ready=api.poll('test-op');expect(api.read('test-op',ready.captureId,0).data).toBe('Bg==');api.release('test-op',ready.captureId);
 const text=new Xhr();text.open();text.send();text.finish('not raw bytes');await settle();expect(api.poll('test-op').status).toBe('pending');
});

it('无配置、错误配置和重复注入安全，错误start不破坏现有会话',()=>{
 const {context,api}=harness(undefined,null);expect(api.poll('test-op')).toBeNull();
 for(const value of [null,{}, {...config,version:2},{...config,operationId:'bad op'},{...config,targetId:'bad'}])expect(api.start(value)).toBe(false);
 expect(api.start(config)).toBe(true);runInNewContext(source,context,{filename:scriptPath});expect(context.__YOUSHENGPU_CAPTURE__).toBe(api);expect(api.poll('test-op').status).toBe('pending');
});

it('取消会释放观察者的进行中stream reader，不中断网站的原请求',async()=>{
 const {context,api,replies}=harness();let cancelled=0,finish!:(value:unknown)=>void;
 const pending=new Promise(resolve=>finish=resolve);
 const reader={read:()=>pending,cancel:()=>{cancelled++;finish({done:true});return Promise.resolve();},releaseLock(){}};
 const original=response(new Uint8Array([7]));Object.defineProperty(original,'clone',{value:()=>({body:{getReader:()=>reader}})});
 replies.push(original);await context.fetch('/z/data');await settle();api.cancel('test-op');await settle();expect(cancelled).toBe(1);expect(await original.arrayBuffer()).toEqual(new Uint8Array([7]).buffer);
});

it('保留网站fetch拒绝和XHR发送异常，不采集错误详情',async()=>{
 const failure=new Error('private transport detail');const {context,api}=harness(undefined,config,()=>Promise.reject(failure));
 await expect(context.fetch('/z/data')).rejects.toBe(failure);await settle();expect(api.poll('test-op').status).toBe('pending');
 const noApis:any={URL,location:{href:'https://yopu.co/view/6PMV0bzp'},__YOUSHENGPU_CAPTURE_CONFIG__:config};noApis.self=noApis;noApis.top=noApis;
 runInNewContext(source,noApis,{filename:scriptPath});expect(noApis.__YOUSHENGPU_CAPTURE__.poll('test-op').status).toBe('pending');
 const throwing=harness(undefined,config,undefined,true),xhr=new throwing.Xhr();expect(()=>xhr.send()).toThrow('source transport failure');xhr.finish(new Uint8Array([1]).buffer);await settle();expect(throwing.api.poll('test-op').status).toBe('pending');
});

it('响应头超限、空body、缺少类型与XHR错误状态均按边界处理',async()=>{
 const {context,api,replies,Xhr}=harness();const oversized=response(new Uint8Array([1]));oversized.headers.set('Content-Length','2097153');replies.push(oversized);await context.fetch('/z/data');await settle();expect(api.poll('test-op').code).toBe('response-too-large');
 api.start(config);const empty=response(new Uint8Array([1]));Object.defineProperty(empty,'clone',{value:()=>({body:null})});replies.push(empty);await context.fetch('/z/data');await settle();expect(api.poll('test-op').status).toBe('pending');
 const missing=response(new Uint8Array([1]));missing.headers.delete('Content-Type');replies.push(missing);await context.fetch('/z/data');await settle();expect(api.poll('test-op').status).toBe('pending');
 for(const status of [0,500]){const xhr=new Xhr();xhr.status=status;xhr.send();xhr.finish(new Uint8Array([1]).buffer);}await settle();expect(api.poll('test-op').status).toBe('pending');
 for(const value of [new Uint8Array(2097153).buffer,new Blob([new Uint8Array(2097153)])]){api.start(config);const xhr=new Xhr();xhr.send();xhr.finish(value);await settle();expect(api.poll('test-op').code).toBe('response-too-large');}
});

it('任务取消后的读取错误和取消失败不会覆盖新任务或泄露异常',async()=>{
 const {context,api,replies}=harness();let reject!:(reason:Error)=>void;
 const pending=new Promise((_,fail)=>reject=fail);
 const reader={read:()=>pending,cancel:()=>Promise.reject(new Error('private cancel')),releaseLock(){}};
 const original=response(new Uint8Array([7]));Object.defineProperty(original,'clone',{value:()=>({body:{getReader:()=>reader}})});
 replies.push(original);await context.fetch('/z/data');await settle();api.start({...config,operationId:'next'});reject(new Error('private read'));await settle();expect(api.poll('next').status).toBe('pending');
});

it('在登录页先arm，进入目标后捕获，超大流取消失败仍只报告稳定错误',async()=>{
 const {context,api,replies}=harness('https://yopu.co/start');replies.push(response(new Uint8Array([1])));await context.fetch('/z/data');await settle();expect(api.poll('test-op').status).toBe('pending');
 context.location.href='https://yopu.co/view/6PMV0bzp';replies.push(response(new Uint8Array([2])));await context.fetch('/z/data');await settle();const captured=api.poll('test-op');expect(api.read('test-op',captured.captureId,0).data).toBe('Ag==');api.release('test-op',captured.captureId);
 const reader={read:async()=>({done:false,value:new Uint8Array(2097153)}),cancel:()=>Promise.reject(new Error('private failure')),releaseLock(){}};
 const original=response(new Uint8Array([7]));Object.defineProperty(original,'clone',{value:()=>({body:{getReader:()=>reader}})});replies.push(original);await context.fetch('/z/data');await settle();expect(api.poll('test-op').code).toBe('response-too-large');
});
