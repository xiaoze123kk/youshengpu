export interface YopuPackage {id:string;title:string;bytes:Uint8Array;}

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
  return {id:data.source.id,title:typeof data.metadata?.title==='string'?data.metadata.title:'有谱么曲谱',bytes:Uint8Array.from(decoded,c=>c.charCodeAt(0))};
}
