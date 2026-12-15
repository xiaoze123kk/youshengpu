/** Local library presentation data; independent of storage, React and the score engine. */
import type {ScoreFormat,ScoreSource} from './contracts';

export type LibraryQuickFilter='all'|'favorite'|'recent'|'practicing';
export type LibrarySortKey='title'|'artist'|'lastOpenedAt'|'importedAt'|'source'|'format';
export type LibrarySortDirection='ascending'|'descending';
export type LibraryLabelKind='tag'|'category';
export interface LibraryLabel {id:string;kind:LibraryLabelKind;name:string;}
export interface LibraryRecordMetadata {favorite:boolean;practicing:boolean;lastOpenedAt?:string;tags:string[];categories:string[];}
export interface LibraryViewPreferences {query:string;quickFilter:LibraryQuickFilter;tagIds:string[];categoryIds:string[];sortKey:LibrarySortKey;sortDirection:LibrarySortDirection;anchor?:{id:string;offset:number};}
export interface LibraryStateSnapshot {schemaVersion:1;labels:LibraryLabel[];records:Record<string,LibraryRecordMetadata>;view:LibraryViewPreferences;excludedSources?:string[];}
export interface LibraryScore extends Partial<LibraryRecordMetadata> {id:string;title:string;artist?:string;status:'available'|'unavailable';reason?:string;format?:ScoreFormat;source?:ScoreSource;importedAt?:string;}
export interface LibraryMetadata {artist?:string;}
export interface ScorePreview {width:number;height:number;svg:string;}

export const DEFAULT_LIBRARY_TAGS=['民谣','扫弦','指弹','待练','已掌握'] as const;
export const defaultLibraryView=():LibraryViewPreferences=>({query:'',quickFilter:'all',tagIds:[],categoryIds:[],sortKey:'lastOpenedAt',sortDirection:'descending'});
export const defaultRecordMetadata=():LibraryRecordMetadata=>({favorite:false,practicing:false,tags:[],categories:[]});
export function createDefaultLibraryState():LibraryStateSnapshot{
 return {schemaVersion:1,labels:DEFAULT_LIBRARY_TAGS.map((name,index)=>({id:`tag-default-${index+1}`,kind:'tag' as const,name})),records:{},view:defaultLibraryView()};
}
const dateValue=(value:string|undefined)=>value?Date.parse(value):NaN;
export function organizeLibrary(scores:readonly LibraryScore[],options:Pick<LibraryViewPreferences,'query'|'quickFilter'|'tagIds'|'categoryIds'|'sortKey'|'sortDirection'>,now=new Date()):LibraryScore[]{
 const needle=options.query.trim().toLocaleLowerCase();const cutoff=new Date(now);cutoff.setHours(0,0,0,0);cutoff.setDate(cutoff.getDate()-29);const cutoffValue=cutoff.getTime();
 const filtered=scores.filter(score=>{
  if(needle&&!`${score.title}\n${score.artist??''}`.toLocaleLowerCase().includes(needle))return false;
  if(options.quickFilter==='favorite'&&!score.favorite)return false;
  if(options.quickFilter==='practicing'&&!score.practicing)return false;
  if(options.quickFilter==='recent'&&(!score.lastOpenedAt||!Number.isFinite(dateValue(score.lastOpenedAt))||dateValue(score.lastOpenedAt)<cutoffValue||dateValue(score.lastOpenedAt)>now.getTime()))return false;
  if(options.tagIds.length&&!options.tagIds.some(id=>(score.tags??[]).includes(id)))return false;
  if(options.categoryIds.length&&!options.categoryIds.some(id=>(score.categories??[]).includes(id)))return false;
  return true;
 });
 const direction=options.sortDirection==='ascending'?1:-1;const value=(score:LibraryScore)=>{
  switch(options.sortKey){case'title':return score.title;case'artist':return score.artist??'';case'source':return score.source?.kind==='yopu'?'有谱么':'本地';case'format':return score.format==='yopu'?'有谱么':'Guitar Pro';case'lastOpenedAt':return score.lastOpenedAt;case'importedAt':return score.importedAt;}
 };
 return [...filtered].sort((a,b)=>{const av=value(a),bv=value(b);if(options.sortKey==='lastOpenedAt'||options.sortKey==='importedAt'){const an=dateValue(av as string|undefined),bn=dateValue(bv as string|undefined);if(Number.isNaN(an)!==Number.isNaN(bn))return Number.isNaN(an)?1:-1;if(!Number.isNaN(an)&&an!==bn)return (an-bn)*direction;if(options.sortKey==='lastOpenedAt'&&Number.isNaN(an)){const ai=dateValue(a.importedAt),bi=dateValue(b.importedAt);if(Number.isNaN(ai)!==Number.isNaN(bi))return Number.isNaN(ai)?1:-1;if(Number.isFinite(ai)&&ai!==bi)return bi-ai;}}else{const result=String(av??'').localeCompare(String(bv??''),'zh-CN',{sensitivity:'base'});if(result)return result*direction;}return a.title.localeCompare(b.title,'zh-CN')||a.id.localeCompare(b.id);});
}

export function filterLibrary(scores:readonly LibraryScore[],query:string):LibraryScore[]{
 return organizeLibrary(scores,{query,quickFilter:'all',tagIds:[],categoryIds:[],sortKey:'title',sortDirection:'ascending'});
}
