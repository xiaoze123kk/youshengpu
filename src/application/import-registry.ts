import type {ScoreFormat,SourceGateway} from '../core/contracts';
import type {ScoreOriginal} from '../storage/score-repository';
import {readYopuPackage,createYopuPackage} from '../sources/yopu/package';
import {parseYopuLink} from '../sources/yopu/link';
import {validateYopuCompleteness} from '../sources/yopu/completeness';

export interface ImportInput extends ScoreOriginal {metadata?:Record<string,unknown>;validate?:(barCount:number)=>void;}
/** Adapters preserve original bytes and own format-specific validation. */
export interface FileImportAdapter {
 id:string;extensions:string[];format?:ScoreFormat;
 decode(bytes:Uint8Array,name:string,signal:AbortSignal):Promise<ImportInput>;
}
export interface SourceImportAdapter {
 id:string;label:string;placeholder:string;unavailableReason?:string;
 load(link:string,operationId:string,signal:AbortSignal):Promise<{bytes:Uint8Array;name:string}>;
 cancel?(operationId:string):Promise<void>;
}
export const defaultFileAdapters:FileImportAdapter[]=[
 {id:'guitar-pro',format:'guitar-pro',extensions:['gp','gp3','gp4','gp5','gpx'],async decode(bytes,name){return {bytes,name,format:'guitar-pro',source:{kind:'local',originalName:name}};}},
 {id:'yopu',format:'yopu',extensions:['json'],async decode(bytes,name){
  const data=readYopuPackage(bytes);
  return {bytes,name,format:'yopu',metadata:data.metadata,source:{kind:'yopu',originalName:name,sourceId:data.id,sourceUrl:`https://yopu.co/view/${data.id}`},validate:count=>validateYopuCompleteness(data.metadata,count)};
 }},
];
/** Static application registration; external score data cannot register executable code. */
export class ImportRegistry {
 constructor(private adapters:FileImportAdapter[]=defaultFileAdapters,readonly sources:SourceImportAdapter[]=[]){
  for(const entries of [adapters,sources])if(new Set(entries.map(entry=>entry.id)).size!==entries.length)throw new Error('导入适配器标识重复');
 }
 get accept(){return this.adapters.flatMap(adapter=>adapter.extensions.map(extension=>`.${extension}`)).join(',');}
 async file(bytes:Uint8Array,name:string,signal:AbortSignal,format?:ScoreFormat):Promise<ImportInput>{
  if(signal.aborted)throw new Error('导入已取消');
  if(!bytes.length||bytes.length>20*1024*1024)throw new Error('文件为空或超过 20 MB');
  const extension=name.split('.').at(-1)!.toLowerCase();
  const adapter=this.adapters.find(adapter=>format?adapter.format===format:adapter.extensions.includes(extension));
  if(!adapter)throw new Error('不支持此曲谱格式，请选择 Guitar Pro 或有谱么版本包');
  return adapter.decode(bytes,name,signal);
 }
 async source(id:string,link:string,operationId:string,signal:AbortSignal){
  const source=this.sources.find(source=>source.id===id);if(!source)throw new Error('不支持此曲谱来源');
  if(source.unavailableReason)throw new Error(source.unavailableReason);
  return source.load(link,operationId,signal);
 }
 async cancel(id:string,operationId:string){await this.sources.find(source=>source.id===id)?.cancel?.(operationId);}
}
export function yopuImportAdapter(gateway:SourceGateway,available=true):SourceImportAdapter {
 return {id:'yopu',label:'有谱么',placeholder:'粘贴有谱么单首曲谱链接',...(!available?{unavailableReason:'有谱么链接抓取暂需桌面端；Web 端可导入已下载的 JSON 曲谱文件。'}:{}),
  async load(link,operationId,signal){
   const {id,url}=parseYopuLink(link),response=await gateway.importScore({operationId,sourceId:id,url},signal);
   if(response.sourceId!==id)throw new Error('曲谱来源 ID 不一致');
   return {bytes:createYopuPackage(response),name:`${id}.yopu.json`};
  },cancel:operationId=>gateway.cancel(operationId)};
}
