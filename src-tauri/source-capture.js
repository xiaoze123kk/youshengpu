/* Application-owned document-start observer. No IPC, credentials or source-page code are exported. */
(()=>{
  'use strict';
  if(globalThis.__YOUSHENGPU_CAPTURE__)return;
  const MAX_BYTES=2*1024*1024,CHUNK_BYTES=32768,MAX_QUEUE=2;
  let active=null,counter=0;
  function identity(state){return {version:1,operationId:state.operationId,targetId:state.targetId};}
  function target(state){
    try{
      const url=new URL(globalThis.location.href);
      return globalThis.top===globalThis.self&&url.origin==='https://yopu.co'&&!url.username&&!url.password
        &&url.pathname===`/view/${state.targetId}`;
    }catch{return false;}
  }
  function valid(state){return state===active&&!state.cancelled&&!state.failure&&target(state);}
  function candidate(state,url,type){
    if(!state||!valid(state)||state.queue.length+state.inflight>=MAX_QUEUE)return false;
    try{const parsed=new URL(url);return parsed.origin==='https://yopu.co'&&parsed.pathname.startsWith('/z/')
      &&String(type||'').split(';',1)[0].trim().toLowerCase()==='application/octet-stream';}catch{return false;}
  }
  function fail(state,code){if(valid(state)){state.failure=code;state.queue=[];}}
  function invalidate(state){
    state.cancelled=true;state.queue=[];
    for(const reader of state.readers)void reader.cancel().catch(()=>{});
    state.readers.clear();
  }
  function store(state,bytes){
    if(!valid(state)||!bytes.length||state.queue.length>=MAX_QUEUE)return;
    state.queue.push({captureId:`c${++counter}`,bytes});
  }
  async function receive(state,read){
    state.inflight++;
    try{store(state,await read());}catch(error){fail(state,error&&error.tooLarge?'response-too-large':'capture-read-failed');}
    finally{state.inflight--;}
  }
  async function boundedResponse(state,response){
    if(Number(response.headers.get('content-length'))>MAX_BYTES)throw {tooLarge:true};
    const clone=response.clone();
    if(!clone.body)return new Uint8Array();
    const reader=clone.body.getReader(),chunks=[];let size=0;
    state.readers.add(reader);
    try{
      for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;
        if(size>MAX_BYTES){void reader.cancel().catch(()=>{});throw {tooLarge:true};}
        chunks.push(part.value);
      }
    }finally{state.readers.delete(reader);reader.releaseLock();}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes;
  }
  const api=Object.freeze({
    start(config){
      if(!config||config.version!==1||typeof config.operationId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(config.operationId)
        ||typeof config.targetId!=='string'||!/^[A-Za-z0-9]{8}$/.test(config.targetId))return false;
      if(active)invalidate(active);
      active={operationId:config.operationId,targetId:config.targetId,cancelled:false,failure:null,queue:[],inflight:0,readers:new Set()};return true;
    },
    poll(operationId){
      const state=active;if(!state||operationId!==state.operationId)return null;
      const base=identity(state);
      if(state.cancelled)return {...base,status:'cancelled'};
      if(state.failure)return {...base,status:'failed',code:state.failure};
      if(!target(state)){state.queue=[];return {...base,status:'pending'};}
      const first=state.queue[0];
      return first?{...base,status:'ready',captureId:first.captureId,totalBytes:first.bytes.length,chunkBytes:CHUNK_BYTES,
        chunkCount:Math.ceil(first.bytes.length/CHUNK_BYTES),encoding:'base64'}:{...base,status:'pending'};
    },
    read(operationId,captureId,index){
      const state=active;if(!state||operationId!==state.operationId||!valid(state)||!Number.isInteger(index)||index<0)return null;
      const first=state.queue[0];if(!first||first.captureId!==captureId||index>=Math.ceil(first.bytes.length/CHUNK_BYTES))return null;
      const chunk=first.bytes.subarray(index*CHUNK_BYTES,(index+1)*CHUNK_BYTES);
      return {...identity(state),captureId,index,totalBytes:first.bytes.length,chunkBytes:CHUNK_BYTES,
        chunkCount:Math.ceil(first.bytes.length/CHUNK_BYTES),encoding:'base64',data:btoa(String.fromCharCode(...chunk))};
    },
    release(operationId,captureId){
      const state=active;if(!state||operationId!==state.operationId||!state.queue[0]||state.queue[0].captureId!==captureId)return false;
      state.queue.shift();return true;
    },
    cancel(operationId){
      if(!active||operationId!==active.operationId)return false;
      invalidate(active);return true;
    },
  });
  Object.defineProperty(globalThis,'__YOUSHENGPU_CAPTURE__',{value:api,enumerable:false,writable:false,configurable:false});
  if(typeof globalThis.fetch==='function'){
    const original=globalThis.fetch;
    globalThis.fetch=function(...args){
      const state=active,result=Reflect.apply(original,this,args);
      Promise.resolve(result).then(response=>{
        if(response.ok&&candidate(state,response.url,response.headers.get('content-type')))void receive(state,()=>boundedResponse(state,response));
      }).catch(()=>{});
      return result;
    };
  }
  if(globalThis.XMLHttpRequest){
    const prototype=globalThis.XMLHttpRequest.prototype,send=prototype.send;
    prototype.send=function(...args){
      const state=active,xhr=this;
      const onEnd=()=>{
        if(xhr.status<200||xhr.status>=300||!candidate(state,xhr.responseURL,xhr.getResponseHeader('content-type')))return;
        const value=xhr.response;
        if(value instanceof ArrayBuffer)void receive(state,async()=>{
          if(value.byteLength>MAX_BYTES)throw {tooLarge:true};return new Uint8Array(value).slice();
        });
        else if(typeof Blob!=='undefined'&&value instanceof Blob)void receive(state,async()=>{
          if(value.size>MAX_BYTES)throw {tooLarge:true};return new Uint8Array(await value.arrayBuffer());
        });
      };
      xhr.addEventListener('loadend',onEnd,{once:true});
      try{return Reflect.apply(send,xhr,args);}catch(error){xhr.removeEventListener('loadend',onEnd);throw error;}
    };
  }
  const initial=globalThis.__YOUSHENGPU_CAPTURE_CONFIG__;
  try{delete globalThis.__YOUSHENGPU_CAPTURE_CONFIG__;}catch{}
  if(initial)api.start(initial);
})();
