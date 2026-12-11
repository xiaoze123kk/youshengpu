import type {SourceGateway,SourceRequest,SourceResponse} from '../core/contracts';
import {readYopuScore} from '../sources/yopu/score';
import {validateYopuCompleteness} from '../sources/yopu/completeness';
import {waitForSourcePoll} from './source-import';

export interface WebSourceSession {needsLogin:boolean;loginOpened:boolean;}
interface Options {fetch?:typeof fetch;wait?:(signal:AbortSignal)=>Promise<void>;onNotice?:(message:string)=>void;onSession?:(state:WebSourceSession|null)=>void;}
interface Session {id:string;controller:AbortController;ticket?:string;cleanup?:Promise<void>;}
const aborted=()=>new DOMException('来源导入已取消','AbortError');
const object=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value);
export interface WebSourceGateway extends SourceGateway {openLogin():Promise<void>;openTarget():Promise<void>;}

/** Same-origin HTTP transport; source access and login belong to the local Web service. */
export function createWebSourceGateway(options:Options={}):WebSourceGateway {
 const request=options.fetch??fetch,wait=options.wait??waitForSourcePoll;let current:Session|undefined;
 const call=async(path:string,init:RequestInit={})=>{
  const response=await request(`/api/source-import${path}`,{...init,headers:{'Content-Type':'application/json'},cache:'no-store'});
  if(response.status===404)throw new Error('当前 Web 服务未启用链接导入，请使用项目的 npm run dev 或 npm run preview 启动');
  let result:unknown;try{result=await response.json();}catch{throw new Error('来源服务响应无效，请检查 Web 服务是否正常启动');}
  if(!response.ok)throw new Error(object(result)&&typeof result.error==='string'?result.error:'来源服务暂不可用，请重试');
  if(!object(result))throw new Error('来源服务响应无效');return result;
 };
 const clean=(session:Session)=>session.ticket?(session.cleanup??=call(`/${encodeURIComponent(session.ticket)}`,{method:'DELETE',keepalive:true}).then(()=>{},()=>{})):Promise.resolve();
 const command=async(action:string)=>{const session=current;if(!session?.ticket)throw new Error('请先开始导入曲谱');await call(`/${encodeURIComponent(session.ticket)}/${action}`,{method:'POST',body:'{}',signal:session.controller.signal});};
 if(typeof globalThis.addEventListener==='function')globalThis.addEventListener('pagehide',()=>{if(current){current.controller.abort();void clean(current);}});
 return {
  openLogin:()=>command('login'),openTarget:()=>command('target'),
  async cancel(id){if(current?.id===id){current.controller.abort();await clean(current);}},
  async importScore(input:SourceRequest,signal:AbortSignal):Promise<SourceResponse>{
   if(signal.aborted)throw aborted();
   if(current){current.controller.abort();await clean(current);}
   const session:Session={id:input.operationId,controller:new AbortController()};current=session;
   const check=()=>{if(signal.aborted||session.controller.signal.aborted||current!==session)throw aborted();};
   const cancel=()=>{session.controller.abort();if(session.ticket)void clean(session);};signal.addEventListener('abort',cancel,{once:true});
   try{
    // Keep the creation response readable after cancellation so its ticket can always be released.
    const result=await call('',{method:'POST',body:JSON.stringify(input)});
    if(typeof result.ticket!=='string'||!/^[-\w]{1,128}$/.test(result.ticket))throw new Error('来源会话标识无效');session.ticket=result.ticket;check();
    for(;;){
     const state=await call(`/${session.ticket}`,{signal:session.controller.signal});check();
     if(state.status==='failed')throw new Error(typeof state.error==='string'?state.error:'来源读取失败');
     if(state.status==='cancelled')throw aborted();
     if(state.status==='ready'){
      if(state.sourceId!==input.sourceId||!object(state.metadata)||state.metadata.id!==input.sourceId||typeof state.scoreBase64!=='string'||state.scoreBase64.length>12*1024*1024)throw new Error('来源数据无效或曲谱 ID 不一致');
      let score:Uint8Array;try{score=Uint8Array.from(atob(state.scoreBase64),character=>character.charCodeAt(0));}catch{throw new Error('来源曲谱传输损坏');}
      validateYopuCompleteness(state.metadata,readYopuScore(score).masterBars.length);check();return {sourceId:input.sourceId,metadata:state.metadata,score};
     }
     if(state.status!=='pending')throw new Error('来源状态无效');
     if(typeof state.notice==='string')options.onNotice?.(state.notice);
     options.onSession?.({needsLogin:state.needsLogin===true,loginOpened:state.loginOpened===true});
     await wait(session.controller.signal);check();
    }
   }finally{signal.removeEventListener('abort',cancel);await clean(session);if(current===session){current=undefined;options.onSession?.(null);}}
  },
 };
}
