import type {LibraryScore,LibraryMetadata,ScorePreview} from '../core/library';
import type {LibraryEntry,ScoreRepository,StoredScore} from '../storage/score-repository';
import type {LibraryCache} from '../storage/library-cache';

const check=(signal:AbortSignal)=>{if(signal.aborted)throw new Error('曲库任务已取消');};
/** Orchestrates indexing and one silent preview renderer, without UI or platform dependencies. */
export class LibraryCatalog {
 private tail:Promise<unknown>=Promise.resolve();
 constructor(private repository:Pick<ScoreRepository,'read'>,private cache:Pick<LibraryCache,'readMetadata'|'writeMetadata'|'readPreview'|'writePreview'>,
  private describe:(stored:StoredScore)=>LibraryMetadata,private render:(stored:StoredScore,width:number,signal:AbortSignal)=>Promise<ScorePreview>){}
 async index(entries:LibraryEntry[],signal:AbortSignal,publish:(scores:LibraryScore[])=>void):Promise<LibraryScore[]>{
  check(signal);
  const scores:LibraryScore[]=entries.map(entry=>entry.status==='available'?{id:entry.id,title:entry.document.title,status:'available',format:entry.document.format,source:entry.document.source,importedAt:entry.document.importedAt}:{id:entry.id,title:`不可用曲谱 · ${entry.id.slice(0,11)}`,status:'unavailable',reason:entry.reason});
  publish([...scores]);
  for(let index=0;index<entries.length;index++){
   check(signal);const entry=entries[index];if(entry.status==='unavailable')continue;
   try{
    let metadata=await this.cache.readMetadata(entry.id);check(signal);
    if(!metadata){const stored=await this.repository.read(entry.id);check(signal);metadata=this.describe(stored);await this.cache.writeMetadata(entry.id,metadata).catch(()=>{});}
    check(signal);scores[index]={...scores[index],...metadata};
   }catch(error){check(signal);scores[index]={...scores[index],status:'unavailable',reason:error instanceof Error?error.message:'曲谱读取失败'};}
   publish([...scores]);
  }
  return scores;
 }
 preview(id:string,width:number,signal:AbortSignal):Promise<ScorePreview>{
  const work=async()=>{
   check(signal);const cached=await this.cache.readPreview(id,width);check(signal);if(cached)return cached;
   const stored=await this.repository.read(id);check(signal);
   const preview=await this.render(stored,width,signal);check(signal);
   await this.cache.writePreview(id,width,preview).catch(()=>{});check(signal);return preview;
  };
  const next=this.tail.then(work);this.tail=next.catch(()=>{});return next;
 }
}
