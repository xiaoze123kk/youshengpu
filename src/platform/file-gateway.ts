import type {FileGateway,SelectedFile} from '../core/contracts';

/** File objects belong to the platform boundary; the application receives an opaque reference. */
export function createFileGateway():FileGateway&{offer(file:File):void} {
 let current:{ref:string;file:File}|null=null;
 return {
  offer(file){if(file.size>20*1024*1024)throw new Error('文件超过 20 MB');current={ref:crypto.randomUUID(),file};},
  async selectScore():Promise<SelectedFile|null>{return current?{ref:current.ref,displayName:current.file.name,size:current.file.size}:null;},
  async readBytes(selection,signal){
   if(signal.aborted)throw new Error('读取已取消');
   const selected=current;if(!selected||selected.ref!==selection.ref)throw new Error('文件选择已过期');
   const buffer=await selected.file.arrayBuffer();
   if(signal.aborted)throw new Error('读取已取消');
   if(current!==selected)throw new Error('文件选择已过期');
   current=null;return new Uint8Array(buffer);
  },
 };
}
