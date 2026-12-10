import type {SourceResponse} from '../../core/contracts';

export interface YopuPackage {id:string;title:string;metadata:Record<string,unknown>;bytes:Uint8Array;}

/** Preserve the full authorized logical response; it remains readable without the source session. */
export function createYopuPackage(response:SourceResponse):Uint8Array {
  const {sourceId,metadata,score}=response;
  if(!/^[A-Za-z0-9]{8}$/.test(sourceId)||!metadata||typeof metadata!=='object'||Array.isArray(metadata)
    ||metadata.id!==sourceId||typeof metadata.title!=='string'||typeof metadata.format!=='string')throw new Error('曲谱元数据无效或来源 ID 不一致');
  if(!score.length||score.length>8*1024*1024)throw new Error('曲谱音符数据为空或过大');
  if(new TextEncoder().encode(JSON.stringify(metadata)).length>1024*1024)throw new Error('曲谱元数据过大');
  let raw='';
  for(let index=0;index<score.length;index+=32768)raw+=String.fromCharCode(...score.subarray(index,index+32768));
  return new TextEncoder().encode(JSON.stringify({schema:'youshengpu.source.yopu',version:1,
    source:{provider:'yopu',id:sourceId,url:`https://yopu.co/view/${sourceId}`},metadata,
    content:{format:'yopu-internal',encoding:'base64',data:btoa(raw)}}));
}

export function readYopuPackage(input:Uint8Array):YopuPackage {
  if(!input.length||input.length>20*1024*1024)throw new Error('有谱么文件为空或超过 20 MB');
  let data;
  try {data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(input));}
  catch {throw new Error('有谱么文件不是有效的 JSON 数据包');}
  if(data?.schema!=='youshengpu.source.yopu'||data.version!==1||data.source?.provider!=='yopu'
    ||typeof data.source.id!=='string'||!/^[a-zA-Z0-9]{8}$/.test(data.source.id)
    ||data.source.url!==`https://yopu.co/view/${data.source.id}`
    ||data.content?.format!=='yopu-internal'||data.content.encoding!=='base64'
    ||typeof data.content.data!=='string')throw new Error('有谱么数据包版本、来源或格式不受支持');
  const encoded=data.content.data;
  if(!encoded.length||encoded.length>12*1024*1024||encoded.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw new Error('有谱么音符数据缺失或编码损坏');
  const decoded=atob(encoded);
  if(btoa(decoded)!==encoded)throw new Error('有谱么音符数据编码损坏');
  const metadata=typeof data.metadata==='object'&&data.metadata!==null&&!Array.isArray(data.metadata)?data.metadata:{};
  return {id:data.source.id,title:typeof metadata.title==='string'?metadata.title:'有谱么曲谱',metadata,bytes:Uint8Array.from(decoded,c=>c.charCodeAt(0))};
}
