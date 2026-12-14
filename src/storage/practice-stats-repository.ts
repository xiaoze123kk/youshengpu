import type {AtomicStorageGateway} from '../core/contracts';
import {emptyPracticeStats,type DailyPracticeStats} from '../core/practice-stats';

const path='practice/stats.json';
const encoder=new TextEncoder(),decoder=new TextDecoder();

export class PracticeStatsRepository {
 constructor(private storage:AtomicStorageGateway) {}
 async load():Promise<DailyPracticeStats>{
  try{
   const value=JSON.parse(decoder.decode(await this.storage.readBytes(path))) as Partial<DailyPracticeStats>;
   if(value.version!==1||!value.days||typeof value.days!=='object')throw new Error('invalid stats');
   return {version:1,days:Object.fromEntries(Object.entries(value.days).filter(([key,seconds])=>/^\d{4}-\d{2}-\d{2}$/.test(key)&&Number.isFinite(seconds)&&Number(seconds)>0).map(([key,seconds])=>[key,Number(seconds)]))};
  }catch{return emptyPracticeStats();}
 }
 async save(stats:DailyPracticeStats){
  const work=async()=>{try{await this.storage.createDirectory('practice');}catch{/* already exists */}await this.storage.writeBytes(path,encoder.encode(JSON.stringify(stats)));};
  return this.storage.withExclusiveAccess?this.storage.withExclusiveAccess(work):work();
 }
}
