import type {LibraryScore} from '../core/library';
import type {StoredScore} from '../storage/score-repository';
import {buildLibraryZip,buildZip,safeName,type LibraryExportItem,type ZipFile} from './library-export';

export type ExportFormat='original'|'pdf';
export interface ExportFile {name:string;type:string;bytes:Uint8Array;}
export interface ExportProgress {completed:number;total:number;title:string;}
interface Options {
 ids:readonly string[];scores:readonly LibraryScore[];format:ExportFormat;signal:AbortSignal;forceZip?:boolean;
 read(id:string):Promise<StoredScore>;
 pdf(stored:StoredScore,score:LibraryScore,signal:AbortSignal):Promise<Uint8Array>;
 onProgress(progress:ExportProgress):void;
}
export function checkExport(signal:AbortSignal):void{if(signal.aborted)throw new Error('导出已取消');}
/** No platform or engine dependencies: immutable originals in, one complete download out. */
export async function exportScores(options:Options):Promise<ExportFile>{
 const {scores,signal,format,onProgress}=options;checkExport(signal);
 const ids=[...new Set(options.ids)];if(!ids.length)throw new Error('请先选择要导出的曲谱');
 const selected=ids.map(id=>{const score=scores.find(item=>item.id===id);if(!score||score.status!=='available')throw new Error(`曲谱“${score?.title??id}”不可用，请刷新曲库后重试`);return score;});
 const originals:LibraryExportItem[]=[],pdfs:ZipFile[]=[],used=new Set<string>();
 for(const [index,score] of selected.entries()){
  checkExport(signal);onProgress({completed:index,total:selected.length,title:score.title});
  try{
   const stored=await options.read(score.id);checkExport(signal);
   if(format==='original')originals.push({score,stored});
   else{
    const bytes=await options.pdf(stored,score,signal);checkExport(signal);
    const base=safeName(score.title);let name=`${base}.pdf`,suffix=2;
    while(used.has(name.toLocaleLowerCase()))name=`${base} (${suffix++}).pdf`;
    used.add(name.toLocaleLowerCase());pdfs.push({name,bytes});
   }
  }catch(error){checkExport(signal);throw new Error(`《${score.title}》导出失败：${error instanceof Error?error.message:'无法生成文件，请重试'}`);}
  onProgress({completed:index+1,total:selected.length,title:score.title});
 }
 checkExport(signal);
 if(format==='original'&&originals.length===1&&!options.forceZip)return {name:safeName(originals[0].stored.document.originalName),type:'application/octet-stream',bytes:originals[0].stored.bytes};
 if(format==='pdf'&&pdfs.length===1&&!options.forceZip)return {...pdfs[0],type:'application/pdf'};
 return {name:format==='pdf'?'我的曲谱-PDF.zip':'我的曲谱.zip',type:'application/zip',bytes:format==='pdf'?buildZip(pdfs):buildLibraryZip(originals)};
}
