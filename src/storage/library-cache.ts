import type {AtomicStorageGateway} from '../core/contracts';
import type {LibraryMetadata,ScorePreview} from '../core/library';

const validId=(id:string)=>/^(gp|yp)-[a-f0-9]{64}$/.test(id);
const object=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value);
const version=5;
/** Derived, replaceable data. Original score documents and bytes remain immutable. */
export class LibraryCache {
 constructor(private storage:AtomicStorageGateway){}
 private async read(id:string,name:string):Promise<Record<string,unknown>|null>{
  if(!validId(id))return null;
  try{const value:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await this.storage.readBytes(`library-cache/${id}/${name}.json`)));return object(value)&&value.version===version?value:null;}catch{return null;}
 }
 private async write(id:string,name:string,value:object){
  if(!validId(id))throw new Error('曲谱缓存标识无效');
  const path=`library-cache/${id}`;
  try{await this.storage.createDirectory(path);}catch{/* Existing derived directory is reusable; write still reports storage errors. */}
  await this.storage.writeBytes(`${path}/${name}.json`,new TextEncoder().encode(JSON.stringify({...value,version})));
 }
 async readMetadata(id:string):Promise<LibraryMetadata|null>{
  const value=await this.read(id,'metadata');
  return value&&(value.artist===undefined||typeof value.artist==='string')?{...(value.artist===undefined?{}:{artist:value.artist})}:null;
 }
 writeMetadata(id:string,value:LibraryMetadata){return this.write(id,'metadata',value);}
 async readPreview(id:string,renderWidth:number):Promise<ScorePreview|null>{
  const value=await this.read(id,'preview');
  return value&&value.renderWidth===renderWidth&&typeof value.width==='number'&&Number.isFinite(value.width)&&value.width>0&&typeof value.height==='number'&&Number.isFinite(value.height)&&value.height>0&&typeof value.svg==='string'&&value.svg.startsWith('<svg')
   ?{width:value.width,height:value.height,svg:value.svg}:null;
 }
 writePreview(id:string,renderWidth:number,value:ScorePreview){return this.write(id,'preview',{...value,renderWidth});}
}
