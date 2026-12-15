import type {ExportFile} from '../application/score-export';

/** Browser download only; callers finish and validate the complete export first. */
export function downloadFile(file:ExportFile):void{
 const url=URL.createObjectURL(new Blob([new Uint8Array(file.bytes)],{type:file.type}));
 const link=document.createElement('a');link.href=url;link.download=file.name;document.body.append(link);
 try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
