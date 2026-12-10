export interface YopuResponse {metadata:Record<string,unknown>;score:Uint8Array|null;}

/** Decode an already authorized response. This function performs no requests or authentication. */
export function decodeYopuResponse(input:Uint8Array,expectedId:string,decompress:(bytes:Uint8Array)=>Uint8Array):YopuResponse {
  if(input.length>2*1024*1024)throw new Error('曲谱响应过大');
  if(input.length<4)throw new Error('曲谱响应容器损坏');
  // Buffer.slice() aliases its input; use the typed-array constructor so raw
  // downloaded responses remain byte-for-byte unchanged during validation.
  const bytes=new Uint8Array(input);
  // The public site's transport uses a deterministic byte permutation, then
  // a little-endian metadata length followed by two independent Brotli streams.
  let state=bytes.length%65536;
  for(let i=1;i<bytes.length;i++)state=(state*601+11)%65536;
  for(let i=1;i<bytes.length;i++){
    const other=Math.floor(state/65536*(i+1));
    [bytes[i],bytes[other]]=[bytes[other],bytes[i]];
    state=((state-11)*9705%65536+65536)%65536;
  }
  const metadataLength=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(0,true);
  const end=4+metadataLength;
  if(metadataLength===0||end>bytes.length)throw new Error('曲谱响应容器损坏');
  let metadata:unknown;
  let score:Uint8Array|null;
  try{
    metadata=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decompress(bytes.subarray(4,end))));
    score=end===bytes.length?null:decompress(bytes.subarray(end));
  }catch{throw new Error('曲谱响应解压或解析失败');}
  if(typeof metadata!=='object'||metadata===null||Array.isArray(metadata))throw new Error('曲谱元数据无效');
  const record=metadata as Record<string,unknown>;
  if(record.quotaExceeded===true)throw new Error('有谱么今日免费额度已用完');
  if(record.sheetGone===true)throw new Error('曲谱已不可用');
  if(record.id!==expectedId||typeof record.title!=='string'||typeof record.format!=='string')throw new Error('曲谱元数据无效或来源 ID 不一致');
  return {metadata:record,score};
}
