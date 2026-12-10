/** Data-only protocol shared with the isolated source WebView. Never evaluates source strings. */
export const CAPTURE_MAX_BYTES=2*1024*1024;
export const CAPTURE_CHUNK_BYTES=32768;
export interface CaptureIdentity {version:number;operationId:string;targetId:string;}
export interface CaptureReady extends CaptureIdentity {
  status:'ready';captureId:string;totalBytes:number;chunkBytes:32768;chunkCount:number;encoding:'base64';
}
export type CaptureStatus=CaptureReady|(CaptureIdentity&{status:'pending'|'cancelled'})
  |(CaptureIdentity&{status:'failed';code:'response-too-large'|'capture-read-failed'});
export interface CaptureChunk extends CaptureIdentity {
  captureId:string;index:number;totalBytes:number;chunkBytes:number;chunkCount:number;encoding:'base64';data:string;
}

function record(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('来源捕获协议无效');
  return value as Record<string,unknown>;
}
function validateIdentity(value:CaptureIdentity){
  if(value.version!==1||typeof value.operationId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(value.operationId)
    ||typeof value.targetId!=='string'||!/^[A-Za-z0-9]{8}$/.test(value.targetId))throw new Error('来源捕获任务无效');
}
function sameIdentity(data:Record<string,unknown>,expected:CaptureIdentity){
  validateIdentity(expected);
  if(data.version!==1||data.operationId!==expected.operationId||data.targetId!==expected.targetId)throw new Error('来源捕获任务已过期或目标不一致');
}
function metadata(data:Record<string,unknown>){
  if(typeof data.captureId!=='string'||!/^c[1-9][0-9]{0,15}$/.test(data.captureId)
    ||!Number.isInteger(data.totalBytes)||Number(data.totalBytes)<1||Number(data.totalBytes)>CAPTURE_MAX_BYTES
    ||data.chunkBytes!==CAPTURE_CHUNK_BYTES||data.chunkCount!==Math.ceil(Number(data.totalBytes)/CAPTURE_CHUNK_BYTES)
    ||data.encoding!=='base64')throw new Error('来源捕获分块信息无效');
}

export function parseCaptureStatus(input:unknown,expected:CaptureIdentity):CaptureStatus|null{
  validateIdentity(expected);
  if(input===null)return null;
  const data=record(input);sameIdentity(data,expected);
  const identity={version:1,operationId:expected.operationId,targetId:expected.targetId};
  if(data.status==='pending'||data.status==='cancelled')return {...identity,status:data.status};
  if(data.status==='failed'){
    if(data.code!=='response-too-large'&&data.code!=='capture-read-failed')throw new Error('来源捕获错误码无效');
    return {...identity,status:'failed',code:data.code};
  }
  if(data.status!=='ready')throw new Error('来源捕获状态无效');
  metadata(data);
  return {...identity,status:'ready',captureId:data.captureId as string,totalBytes:data.totalBytes as number,
    chunkBytes:CAPTURE_CHUNK_BYTES,chunkCount:data.chunkCount as number,encoding:'base64'};
}

export class CaptureAssembler {
  private readonly metadata:CaptureReady;
  private readonly bytes:Uint8Array;
  private next=0;
  constructor(ready:CaptureReady){
    this.metadata=parseCaptureStatus(ready,ready) as CaptureReady;
    if(this.metadata.status!=='ready')throw new Error('来源捕获尚未就绪');
    this.bytes=new Uint8Array(this.metadata.totalBytes);
  }
  get complete(){return this.next===this.metadata.chunkCount;}
  append(input:unknown):void{
    const data=record(input);sameIdentity(data,this.metadata);metadata(data);
    if(data.captureId!==this.metadata.captureId||data.totalBytes!==this.metadata.totalBytes
      ||data.chunkCount!==this.metadata.chunkCount||data.index!==this.next||this.complete)throw new Error('来源分块顺序或身份无效');
    if(typeof data.data!=='string'||!data.data.length||data.data.length>43692||data.data.length%4!==0
      ||!/^[A-Za-z0-9+/]*={0,2}$/.test(data.data))throw new Error('来源分块编码无效');
    const decoded=atob(data.data);
    const remaining=this.metadata.totalBytes-this.next*CAPTURE_CHUNK_BYTES;
    if(btoa(decoded)!==data.data||decoded.length!==Math.min(CAPTURE_CHUNK_BYTES,remaining))throw new Error('来源分块字节数或编码无效');
    this.bytes.set(Uint8Array.from(decoded,character=>character.charCodeAt(0)),this.next*CAPTURE_CHUNK_BYTES);this.next++;
  }
  finish():Uint8Array{
    if(!this.complete)throw new Error('来源分块尚未完整');
    return this.bytes.slice();
  }
}
