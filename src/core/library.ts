/** Local library presentation data; independent of storage, React and the score engine. */
export interface LibraryScore {id:string;title:string;artist?:string;status:'available'|'unavailable';reason?:string;}
export interface LibraryMetadata {artist?:string;}
export interface ScorePreview {width:number;height:number;svg:string;}

export function filterLibrary(scores:readonly LibraryScore[],query:string):LibraryScore[]{
 const needle=query.trim().toLocaleLowerCase();
 return scores.filter(score=>`${score.title}\n${score.artist??''}`.toLocaleLowerCase().includes(needle))
  .sort((a,b)=>a.title.localeCompare(b.title,'zh-CN')||a.id.localeCompare(b.id));
}
