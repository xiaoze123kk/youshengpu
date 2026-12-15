import {listLocalScores,readLocalScore} from '../platform/local-library';
import {prepareScore} from '../engine/alphatab/prepare-score';
import type {ScoreRepository,LibraryEntry} from '../storage/score-repository';

/** Local development downloads are copied into SQLite; original packages stay intact. */
export async function restoreDownloadedLibrary(repository:ScoreRepository,signal:AbortSignal,options:{existing?:LibraryEntry[];excludedSources?:string[];onSaved?:()=>void}={}){
 const entries=await listLocalScores(signal),saved=options.existing??await repository.list();
 const known=new Set(saved.flatMap(entry=>entry.status==='available'&&entry.document.source.kind==='yopu'?[entry.document.source.sourceId]:[]));
 const failed:string[]=[];
 for(const entry of entries){
  if(signal.aborted)throw new Error('曲库恢复已取消');
  if(known.has(entry.id)||options.excludedSources?.includes(entry.id))continue;
  try{
   const file=await readLocalScore(entry.id,signal),result=prepareScore(file.bytes,file.name);
   await repository.save({bytes:file.bytes,name:file.name,format:'yopu',source:{kind:'yopu',originalName:file.name,sourceId:entry.id,sourceUrl:`https://yopu.co/view/${entry.id}`}},{title:result.title,capabilities:result.capabilities},signal);
   options.onSaved?.();
  }catch(error){if(signal.aborted)throw error;failed.push(entry.title);}
 }
 return {total:entries.length,failed};
}
