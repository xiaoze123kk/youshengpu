import type {FileGateway,SelectedFile} from '../core/contracts';

/** File objects belong to the platform boundary; the application receives an opaque reference. */
export function createFileGateway():FileGateway&{offer(file:File):void;offerMany(files:File[]):SelectedFile[];release(files?:SelectedFile[]):void} {
 let current=new Map<string,File>();
 const offerMany=(files:File[])=>{current=new Map();return files.map(file=>{const ref=crypto.randomUUID();current.set(ref,file);return {ref,displayName:file.name,size:file.size};});};
 return {
  offer(file){if(file.size>20*1024*1024)throw new Error('文件超过 20 MB');offerMany([file]);},
  offerMany,release(files){if(files)for(const file of files)current.delete(file.ref);else current.clear();},
  async selectScore():Promise<SelectedFile|null>{const selected=current.entries().next().value;return selected?{ref:selected[0],displayName:selected[1].name,size:selected[1].size}:null;},
  async readBytes(selection,signal){
   if(signal.aborted)throw new Error('读取已取消');
   const selected=current,file=selected.get(selection.ref);if(!file)throw new Error('文件选择已过期');
   const buffer=await file.arrayBuffer();
   if(signal.aborted)throw new Error('读取已取消');
   if(current!==selected||!current.has(selection.ref))throw new Error('文件选择已过期');
   current.delete(selection.ref);return new Uint8Array(buffer);
  },
 };
}
