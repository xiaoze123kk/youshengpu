import React,{forwardRef,useRef,useState,useLayoutEffect,useEffect,useImperativeHandle,useMemo,useCallback,memo} from 'react';
import type {BeatGeometry,FollowMode,LayoutSnapshot,MusicPosition,ReaderPage} from '../core/contracts';
import {paginateSystems,visiblePages,unprojectPoint} from './pagination';
import {measureReaderLayout,hitTestPage,reconcileReaderPage,type ReaderDimensions,type ReaderHit} from './layout';
import type {ReaderLayoutRequest,ReaderMode} from './layout-scheduler';
import './reader.css';

export interface ReaderViewHandle {turn(direction:-1|1):void;returnToPosition():void;retryLayout():void;}
export interface ReaderPageInfo {pageCount:number;visiblePages:number[];columns:1|2;canPrevious:boolean;canNext:boolean;preparing:boolean;notice:string|null;}
export interface ReaderViewProps {
 sessionId:string;snapshot:LayoutSnapshot|null;position:MusicPosition|null;followMode:FollowMode;mode:ReaderMode;scale:number;preparing:boolean;layoutError?:string|null;
 onLayoutRequest(request:ReaderLayoutRequest):void;onHit(hit:ReaderHit):void;onManualNavigation():void;onPageInfo?(info:ReaderPageInfo):void;
}
interface Committed {snapshot:LayoutSnapshot;pages:ReaderPage[];dimensions:ReaderDimensions;}

/** Projects public engine output; owns no parser, audio device, player or music clock. */
export const ReaderView=forwardRef<ReaderViewHandle,ReaderViewProps>(function ReaderView(props,ref){
 const viewport=useRef<HTMLDivElement>(null),callbacks=useRef(props);callbacks.current=props;
 const revision=useRef(0),requested=useRef<ReaderLayoutRequest|null>(null),requestKey=useRef('');
 const requests=useRef(new Map<number,ReaderDimensions>()),accepted=useRef<Committed|null>(null),anchor=useRef<number|null>(null);
 const [size,setSize]=useState({width:0,height:0}),[desired,setDesired]=useState<ReaderLayoutRequest|null>(null),[committed,setCommitted]=useState<Committed|null>(null),[first,setFirst]=useState(0);
 const dimensions=useMemo(()=>measureReaderLayout(size.width,size.height,props.mode,props.scale),[size.width,size.height,props.mode,props.scale]);
 function issueLayout(format:ReaderDimensions,force=false){
  const current=callbacks.current;if(!current.sessionId)return;
  const key=JSON.stringify([current.sessionId,format.width,format.height,current.mode,current.scale]);if(!force&&key===requestKey.current)return;
  requestKey.current=key;revision.current=Math.max(revision.current,current.snapshot?.sessionId===current.sessionId?current.snapshot.revision:0)+1;
  const request:ReaderLayoutRequest={sessionId:current.sessionId,revision:revision.current,width:format.width,height:format.height,scale:current.scale,mode:current.mode};
  requests.current.set(request.revision,format);requested.current=request;setDesired(request);current.onLayoutRequest(request);
 }
 useLayoutEffect(()=>{
  const node=viewport.current!;
  const update=(width:number,height:number)=>setSize(previous=>previous.width===width&&previous.height===height?previous:{width,height});
  const measure=()=>{const bounds=node.getBoundingClientRect();update(bounds.width,bounds.height);};
  if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(entries=>{const rect=entries[0]?.contentRect;if(rect)update(rect.width,rect.height);});observer.observe(node);return()=>observer.disconnect();}
  measure();window.addEventListener('resize',measure);return()=>window.removeEventListener('resize',measure);
 },[]);
 useLayoutEffect(()=>{
  if(!props.sessionId){requested.current=null;requestKey.current='';requests.current.clear();accepted.current=null;anchor.current=null;setCommitted(null);setDesired(null);setFirst(0);return;}
  if(!dimensions)return;
  issueLayout(dimensions);
 },[props.sessionId,props.mode,props.scale,dimensions]);
 useLayoutEffect(()=>{
  const snapshot=props.snapshot,wanted=requested.current;
  if(!snapshot||snapshot.sessionId!==props.sessionId||wanted&&(snapshot.sessionId!==wanted.sessionId||snapshot.revision!==wanted.revision))return;
  if(accepted.current?.snapshot.sessionId===snapshot.sessionId&&accepted.current.snapshot.revision>=snapshot.revision)return;
  const format=requests.current.get(snapshot.revision)||dimensions;if(!format)return;
  const pages=paginateSystems(snapshot.systems,format.height,snapshot.height),position=callbacks.current.position;
  const next={snapshot,pages,dimensions:format};accepted.current=next;setCommitted(next);
  setFirst(reconcileReaderPage(pages,format.columns,callbacks.current.followMode,position?.sessionId===snapshot.sessionId?position.barIndex:null,anchor.current));
  for(const key of requests.current.keys())if(key<snapshot.revision)requests.current.delete(key);
 },[props.snapshot,props.sessionId]);
 const busy=Boolean(props.sessionId)&&(props.preparing||!committed||committed.snapshot.sessionId!==props.sessionId||Boolean(desired&&committed.snapshot.revision!==desired.revision));
 const blocked=busy||Boolean(props.layoutError),pending=busy&&!props.layoutError;
 const currentPosition=props.position?.sessionId===committed?.snapshot.sessionId?props.position:null;
 useEffect(()=>{
  if(!committed||props.followMode!=='following'||!currentPosition)return;
  setFirst(reconcileReaderPage(committed.pages,committed.dimensions.columns,'following',currentPosition.barIndex,null));
 },[committed,props.followMode,currentPosition?.barIndex]);
 // A free-reading anchor is chosen by manual navigation. Reflow may put earlier
 // bars in the same spread; adopting that spread's first bar would drift on each render.
 useImperativeHandle(ref,()=>({
  turn(direction){
   if(!committed||blocked)return;
   const target=visiblePages(first+direction*committed.dimensions.columns,committed.dimensions.columns,committed.pages.length)[0]??0;
   if(target===first)return;anchor.current=committed.pages[target].barIndices[0]??null;setFirst(target);callbacks.current.onManualNavigation();
  },
  returnToPosition(){if(committed&&!blocked&&currentPosition)setFirst(reconcileReaderPage(committed.pages,committed.dimensions.columns,'following',currentPosition.barIndex,null));},
  retryLayout(){if(dimensions)issueLayout(dimensions,true);},
 }),[committed,blocked,first,currentPosition,dimensions]);
 const visible=committed?visiblePages(first,committed.dimensions.columns,committed.pages.length):[];
 const info:ReaderPageInfo={pageCount:committed?.pages.length??0,visiblePages:visible,columns:committed?.dimensions.columns??dimensions?.columns??1,canPrevious:!blocked&&first>0,canNext:Boolean(!blocked&&committed&&committed.pages.length>0&&visible.at(-1)!==committed.pages.length-1),preparing:pending,notice:committed?.dimensions.notice??dimensions?.notice??null};
 const infoKey=JSON.stringify(info),publishedInfo=useRef('');
 useEffect(()=>{if(infoKey!==publishedInfo.current){publishedInfo.current=infoKey;callbacks.current.onPageInfo?.(info);}},[infoKey]);
 const activeBeat=committed?.snapshot.beats.find(beat=>currentPosition&&(beat.trackIndex===undefined||beat.trackIndex===currentPosition.trackIndex)&&(beat.staffIndex===undefined||beat.staffIndex===currentPosition.staffIndex)&&beat.barIndex===currentPosition.barIndex&&beat.voiceIndex===currentPosition.voiceIndex&&beat.beatIndex===currentPosition.beatIndex)??null;
 useEffect(()=>{
  const node=viewport.current!;node.querySelectorAll('.reader-note-current').forEach(group=>group.classList.remove('reader-note-current'));
  if(!activeBeat)return;
  for(const group of node.querySelectorAll('svg g[class]'))if(group.classList.contains(`b${activeBeat.id}`))group.classList.add('reader-note-current');
  if(props.followMode!=='following')return;
  const marker=node.querySelector<HTMLElement>('.reader-current-beat'),paper=marker?.closest<HTMLElement>('.reader-paper');
  if(marker&&paper){const top=marker.offsetTop;if(top<paper.scrollTop)paper.scrollTop=top;else if(top+marker.offsetHeight>paper.scrollTop+paper.clientHeight)paper.scrollTop=top+marker.offsetHeight-paper.clientHeight;}
 },[activeBeat,committed,first,props.followMode]);
 const submitHit=useCallback((hit:ReaderHit)=>callbacks.current.onHit(hit),[]);
 return <div ref={viewport} className="reader-view" role="region" aria-label="曲谱阅读区" aria-busy={pending} data-reader-preparing={pending} data-reader-interaction-disabled={blocked}>
  {pending&&committed&&<div className="reader-layout-status" role="status">正在重新排版…</div>}
  {!committed&&<div className="reader-empty" role="status">{props.layoutError?'曲谱暂时无法排版，请重试':props.sessionId?'正在准备曲谱…':'打开一首曲谱，开始练习'}</div>}
  <div className="reader-spread" data-columns={info.columns}>
   {committed&&visible.map(index=><Paper key={`${committed.snapshot.sessionId}:${committed.snapshot.revision}:${index}`} snapshot={committed.snapshot} page={committed.pages[index]} height={committed.dimensions.height} activeBeat={activeBeat} disabled={blocked} onHit={submitHit}/>)}
  </div>
  {info.notice&&<p className="reader-layout-notice" role="status">{info.notice}</p>}
 </div>;
});

interface PaperProps {snapshot:LayoutSnapshot;page:ReaderPage;height:number;activeBeat:BeatGeometry|null;disabled:boolean;onHit(hit:ReaderHit):void;}
const Paper=memo(function Paper({snapshot,page,height,activeBeat,disabled,onHit}:PaperProps){
 const content=useRef<HTMLDivElement>(null),rangeHeight=page.bottom-page.top;
 const fragments=useMemo(()=>snapshot.fragments.filter(fragment=>fragment.bounds.y<page.bottom&&fragment.bounds.y+fragment.bounds.height>page.top),[snapshot,page]);
 const beats=useMemo(()=>snapshot.beats.filter(beat=>page.barIndices.includes(beat.barIndex)&&beat.bounds.width>0&&beat.bounds.height>0),[snapshot,page]);
 const pointer=(event:React.MouseEvent,beatId?:string)=>{
  if(disabled)return;const rect=content.current!.getBoundingClientRect();if(rect.width<=0)return;
  const point=unprojectPoint({x:event.clientX,y:event.clientY},{left:rect.left,top:rect.top,scale:rect.width/snapshot.width,sourceTop:page.top,scrollTop:0});
  const hit=hitTestPage(snapshot,page,point,beatId);if(hit)onHit(hit);
 };
 const selected=activeBeat&&page.barIndices.includes(activeBeat.barIndex)?activeBeat:null;
 const cursor=selected?.cursorBounds??selected?.bounds;
 return <article className="reader-paper" aria-label={`第 ${page.index+1} 页曲谱`} style={{width:snapshot.width,height}} onClick={event=>pointer(event)} data-page-index={page.index}>
  <div ref={content} className="reader-page-content" style={{width:snapshot.width,minHeight:height}}>
   <div className="reader-page-slice at-surface at" style={{height:rangeHeight}}>
    {fragments.map(fragment=><div key={fragment.id} className="reader-fragment" style={{left:fragment.bounds.x,top:fragment.bounds.y-page.top,width:fragment.bounds.width,height:fragment.bounds.height}} dangerouslySetInnerHTML={{__html:fragment.svg}}/>)}
    {selected&&cursor&&<div className="reader-current-beat" aria-hidden="true" data-beat-id={selected.id} style={{left:cursor.x,top:cursor.y-page.top,width:cursor.width,height:cursor.height}}/>}
    {beats.map(beat=><button key={beat.id} type="button" className="reader-beat-hit" aria-label={`跳到第 ${beat.barIndex+1} 小节第 ${beat.beatIndex+1} 拍`} disabled={disabled} data-beat-id={beat.id} data-current-beat={selected?.id===beat.id} style={{left:beat.bounds.x,top:beat.bounds.y-page.top,width:beat.bounds.width,height:beat.bounds.height}} onClick={event=>{event.stopPropagation();if(disabled)return;if(event.detail!==0){pointer(event,beat.id);return;}const point={x:beat.bounds.x+beat.bounds.width/2,y:beat.bounds.y+beat.bounds.height/2};const hit=hitTestPage(snapshot,page,point,beat.id);if(hit)onHit(hit);}}/>)}
   </div>
  </div>
 </article>;
});
