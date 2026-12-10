import {invoke} from '@tauri-apps/api/core';
import type {SourceGateway,SourceRequest,SourceResponse} from '../core/contracts';
import {CaptureAssembler,parseCaptureStatus} from '../sources/yopu/capture';
import {readYopuScore} from '../sources/yopu/score';
import {validateYopuCompleteness} from '../sources/yopu/completeness';

type NativeInvoke=(command:string,args:Record<string,unknown>)=>Promise<unknown>;
interface Options {invoke?:NativeInvoke;wait?:(signal:AbortSignal)=>Promise<void>;onNotice?:(message:string)=>void;}
interface Session {request:SourceRequest;controller:AbortController;opened:boolean;cancel?:Promise<void>;}
const aborted=()=>new DOMException('来源导入已取消','AbortError');

export function waitForSourcePoll(signal:AbortSignal):Promise<void> {
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(aborted());return;}
    const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},350);
    const cancel=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);reject(aborted());};
    signal.addEventListener('abort',cancel,{once:true});
  });
}

/** A native-owned browser session observes normal page responses; credentials stay in its profile. */
export function createSourceGateway(options:Options={}):SourceGateway {
  const native=options.invoke??invoke,wait=options.wait??waitForSourcePoll;
  let current:Session|undefined;
  const call=async(command:string,args:Record<string,unknown>)=>{
    try {return await native(`plugin:practice-native|${command}`,args);}
    catch(error) {
      if(String(error).includes('source-window-closed'))throw new Error('来源窗口已关闭，请重新打开来源窗口后重试');
      throw error instanceof Error?error:new Error(String(error));
    }
  };
  const cancelNative=(session:Session):Promise<void>=>{
    if(!session.opened)return Promise.resolve();
    return session.cancel??=call('cancel_source',{operationId:session.request.operationId}).then(()=>{});
  };
  return {
    async cancel(operationId) {
      if(current?.request.operationId!==operationId)return;
      current.controller.abort();await cancelNative(current);
    },
    async importScore(request,signal) {
      if(current){current.controller.abort();void cancelNative(current).catch(()=>{});}
      const session:Session={request,controller:new AbortController(),opened:false};current=session;
      const check=()=>{if(signal.aborted||session.controller.signal.aborted||current!==session)throw aborted();};
      const onAbort=()=>{session.controller.abort();void cancelNative(session).catch(()=>{});};
      signal.addEventListener('abort',onAbort,{once:true});let succeeded=false;
      try {
        check();await call('open_source',{args:{operationId:request.operationId,targetId:request.sourceId,url:request.url}});session.opened=true;check();
        const identity={version:1,operationId:request.operationId,targetId:request.sourceId};
        for(;;) {
          const raw=await call('poll_source',{operationId:request.operationId});check();
          const status=parseCaptureStatus(raw,identity);
          if(status?.status==='failed')throw new Error(`来源读取失败：${status.code}`);
          if(status?.status==='cancelled')throw aborted();
          if(status?.status==='ready') {
            let response:SourceResponse;
            try {
              const assembler=new CaptureAssembler(status);
              for(let index=0;index<status.chunkCount;index++) {
                const part=await call('read_source_chunk',{operationId:request.operationId,captureId:status.captureId,index});check();assembler.append(part);
              }
              const decoded=await call('decode_source_response',{bytes:Array.from(assembler.finish()),expectedId:request.sourceId}) as {metadata:Record<string,unknown>;score:number[]|null};check();
              if(!decoded.score?.length)throw new Error('来源尚未提供可读取的完整乐谱数据');
              const score=Uint8Array.from(decoded.score);const count=readYopuScore(score).masterBars.length;
              try {validateYopuCompleteness(decoded.metadata,count);}
              catch(error) {
                if(error instanceof Error&&error.message.startsWith('来源仅提供预览片段（')) {options.onNotice?.(`当前仅 ${count}/${decoded.metadata.totalBarNum} 小节预览；请在来源窗口完成登录并打开目标曲谱，导入会继续等待。`);continue;}
                throw error;
              }
              check();response={sourceId:request.sourceId,metadata:decoded.metadata,score};
            } finally {await call('release_source',{operationId:request.operationId,captureId:status.captureId});}
            check();succeeded=true;return response;
          }
          await wait(session.controller.signal);check();
        }
      } catch(error) {check();throw error;}
      finally {
        signal.removeEventListener('abort',onAbort);
        if(!succeeded)await cancelNative(session).catch(()=>{});
        if(current===session)current=undefined;
      }
    },
  };
}
