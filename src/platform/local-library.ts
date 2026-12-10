import type {PickedScore} from './pick-score';
export interface LocalScoreEntry {id:string;title:string;}

export async function listLocalScores(signal:AbortSignal):Promise<LocalScoreEntry[]>{
  const response=await fetch('/local-library/index.json',{signal});
  if(response.status===404)return [];
  if(!response.ok)throw new Error('本机曲谱目录读取失败');
  const data:unknown=await response.json();
  if(!Array.isArray(data)||data.length>1000||!data.every(e=>e&&typeof e.id==='string'&&/^[A-Za-z0-9]{8}$/.test(e.id)&&typeof e.title==='string'))throw new Error('本机曲谱目录损坏');
  return data;
}
export async function readLocalScore(id:string,signal:AbortSignal):Promise<PickedScore>{
  if(!/^[A-Za-z0-9]{8}$/.test(id))throw new Error('曲谱编号无效');
  return readBundledScore(`/local-library/${id}.yopu.json`,`${id}.yopu.json`,signal);
}
export async function readBundledScore(url:string,name:string,signal:AbortSignal):Promise<PickedScore>{
  const response=await fetch(url,{signal});
  if(!response.ok)throw new Error('本机曲谱文件不可用，请重新准备下载目录');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length>20*1024*1024)throw new Error('曲谱文件超过 20 MB');
  return {name,bytes};
}
