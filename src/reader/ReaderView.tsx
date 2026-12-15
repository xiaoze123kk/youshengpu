import React,{forwardRef,useRef,useState,useLayoutEffect,useEffect,useImperativeHandle,useMemo,useCallback,memo} from 'react';
import type {BeatGeometry,FollowMode,LayoutSnapshot,MusicPosition,ReaderPage,PerformanceStep} from '../core/contracts';
import {paginateSystems,visiblePages,unprojectPoint} from './pagination';
import {measureReaderLayout,measureSpread,hitTestPage,reconcileReaderPage,type ReaderDimensions,type ReaderHit} from './layout';
import type {ReaderLayoutRequest,ReaderMode} from './layout-scheduler';
import {startReaderAutoScroll} from './auto-scroll';
import {lineMotion,lineScrollTarget,moveReaderLine,type LinePosition} from './line-follow';
import {playbackCursorX} from './playback-cursor';
import {buildRowVisits,advanceRoute,type ScrollVisit,type ScrollRoutePosition} from './scroll-route';
import {startRouteScroll} from './route-scroll';
import './reader.css';
import {ReaderViewportSize} from './viewport-size';

export interface RouteReadingState {performanceIndex:number;progress:number|null;finished:boolean;}
export interface ReaderViewHandle {turn(direction:-1|1):void;returnToPosition():void;retryLayout():void;resetRoute(performanceIndex:number):void;preserveReadingAnchor():void;}
export interface ReaderPageInfo {pageCount:number;visiblePages:number[];columns:1|2;canPrevious:boolean;canNext:boolean;preparing:boolean;notice:string|null;}
export interface ReaderViewProps {
 layoutContext?:string;
 routeEnabled?:boolean;routeAudible?:boolean;routeRunning?:boolean;routeSpeed?:number;onRouteState?(state:RouteReadingState):void;onRouteError?(message:string):void;
 performanceOrder?:readonly PerformanceStep[];followPlaying?:boolean;
 sessionId:string;snapshot:LayoutSnapshot|null;position:MusicPosition|null;followMode:FollowMode;mode:ReaderMode;scale:number;scaleAdjusting?:boolean;preparing:boolean;layoutError?:string|null;continuous?:boolean;autoScroll?:boolean;autoScrollSpeed?:number;onAutoScrollStop?():void;lineFollow?:boolean;onInteractionStart?():void;layoutGeneration?:number;
 onLayoutRequest(request:ReaderLayoutRequest):void;onHit(hit:ReaderHit):void;onManualNavigation():void;onPageInfo?(info:ReaderPageInfo):void;
}
interface Committed {snapshot:LayoutSnapshot;pages:ReaderPage[];dimensions:ReaderDimensions;scale:number;}

/** Projects public engine output; owns no parser, audio device, player or music clock. */
export const ReaderView=forwardRef<ReaderViewHandle,ReaderViewProps>(function ReaderView(props,ref){
 const routeVisual=props.routeEnabled&&!props.routeAudible;
 const viewport=useRef<HTMLDivElement>(null),callbacks=useRef(props);callbacks.current=props;
 const revision=useRef(0),requested=useRef<ReaderLayoutRequest|null>(null),requestKey=useRef('');
 const requests=useRef(new Map<number,ReaderDimensions & {scale:number}>()),accepted=useRef<Committed|null>(null),anchor=useRef<number|null>(null);
 const expectedScroll=useRef(0),manualScroll=useRef(false);
 const reflowAnchor=useRef<{sessionId:string;beatId:string;offset:number;left:number;revision:number}|null>(null);
 const routeRecords=useRef(new Map<string,RouteReadingState>()),routeVisits=useRef<ScrollVisit[]>([]),routePosition=useRef<ScrollRoutePosition>({visit:0,top:0,finished:false}),cancelRoute=useRef<()=>void>(()=>{});
 function publishRoute(position:ScrollRoutePosition,notify=false){
  const row=routeVisits.current[position.visit];if(!row)return;
  const reading={performanceIndex:row.start,progress:(position.top-row.top+24)/(row.bottom-row.top),finished:position.finished};
  routeRecords.current.set(callbacks.current.sessionId,reading);if(notify)callbacks.current.onRouteState?.(reading);
 }
 function restoreRoute(performanceIndex?:number){
  cancelRoute.current();const rows=routeVisits.current;if(!rows.length)return;
  const saved=routeRecords.current.get(callbacks.current.sessionId),index=performanceIndex??saved?.performanceIndex??callbacks.current.position?.performanceIndex??0;
  const visit=Math.max(0,rows.findIndex(row=>index>=row.start&&index<=row.end)),row=rows[visit];
  const progress=performanceIndex===undefined?saved?.progress:null;
  const top=Math.max(0,progress!=null?row.top-24+progress*(row.bottom-row.top):index===0?0:row.top-24);
  routePosition.current={visit,top,finished:performanceIndex===undefined?Boolean(saved?.finished):false};
  viewport.current!.scrollTop=top;viewport.current!.scrollLeft=row.left;expectedScroll.current=viewport.current!.scrollTop;
  publishRoute(routePosition.current,true);
 }
 const previousLine=useRef<LinePosition|null>(null),cancelLine=useRef<()=>void>(()=>{});
 const [size,setSize]=useState({width:0,height:0}),[layoutSize,setLayoutSize]=useState({width:0,height:0}),[desired,setDesired]=useState<ReaderLayoutRequest|null>(null),[committed,setCommitted]=useState<Committed|null>(null),[first,setFirst]=useState(0);
 // Keep score zoom independent of engine reflow and row justification.
 const layoutScale=1;
 const dimensions=useMemo(()=>measureReaderLayout(layoutSize.width,layoutSize.height,props.mode,layoutScale),[layoutSize.width,layoutSize.height,props.mode,layoutScale]);
 function issueLayout(format:ReaderDimensions,force=false){
  const current=callbacks.current;if(!current.sessionId)return;
  const key=JSON.stringify([current.sessionId,format.width,format.height,current.mode,layoutScale,current.layoutGeneration??0,Boolean(current.routeEnabled)]);if(!force&&key===requestKey.current)return;
  requestKey.current=key;revision.current=Math.max(revision.current,current.snapshot?.sessionId===current.sessionId?current.snapshot.revision:0)+1;
  const request:ReaderLayoutRequest={sessionId:current.sessionId,revision:revision.current,width:format.width,height:format.height,scale:layoutScale,mode:current.mode,flow:current.routeEnabled?'scroll-route':'normal'};
  requests.current.set(request.revision,{...format,scale:layoutScale});requested.current=request;setDesired(request);current.onLayoutRequest(request);
 }
 useLayoutEffect(()=>{
  const node=viewport.current!,sizing=new ReaderViewportSize();let dpr=window.devicePixelRatio;
  const update=(width:number,height:number)=>{
   if(width<=0||height<=0)return;
   const nextDpr=window.devicePixelRatio;
   if(nextDpr!==dpr){dpr=nextDpr;callbacks.current.onInteractionStart?.();}
   setSize(previous=>previous.width===width&&previous.height===height?previous:{width,height});
   const next=sizing.measure({width,height},{width:window.innerWidth,height:window.innerHeight,dpr:nextDpr});
   if(next)setLayoutSize(previous=>previous.width===next.width&&previous.height===next.height?previous:next);
  };
  const measure=()=>{const bounds=node.getBoundingClientRect();update(bounds.width,bounds.height);};
  if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(entries=>{const rect=entries[0]?.contentRect;if(rect)update(rect.width,rect.height);});observer.observe(node);return()=>observer.disconnect();}
  measure();window.addEventListener('resize',measure);return()=>window.removeEventListener('resize',measure);
 },[props.sessionId,props.layoutContext]);
 useLayoutEffect(()=>{
  if(!props.sessionId){requested.current=null;requestKey.current='';requests.current.clear();accepted.current=null;anchor.current=null;reflowAnchor.current=null;setCommitted(null);setDesired(null);setFirst(0);return;}
  if(!dimensions||props.scaleAdjusting)return;
  issueLayout(dimensions);
 },[props.sessionId,props.mode,props.scale,props.scaleAdjusting,props.layoutGeneration,props.routeEnabled,layoutScale,dimensions]);
 useLayoutEffect(()=>{
  const snapshot=props.snapshot,wanted=requested.current;
  if(!snapshot||snapshot.sessionId!==props.sessionId||wanted&&(snapshot.sessionId!==wanted.sessionId||snapshot.revision!==wanted.revision))return;
  if(accepted.current?.snapshot.sessionId===snapshot.sessionId&&accepted.current.snapshot.revision>=snapshot.revision)return;
  const format=requests.current.get(snapshot.revision)||dimensions;if(!format)return;
  const pages=paginateSystems(snapshot.systems,format.height,snapshot.height,format.columns),position=callbacks.current.position;
  const next={snapshot,pages,dimensions:format,scale:requests.current.get(snapshot.revision)?.scale??layoutScale};accepted.current=next;setCommitted(next);
  setFirst(reconcileReaderPage(pages,format.columns,callbacks.current.followMode,position?.sessionId===snapshot.sessionId?position.barIndex:null,anchor.current));
  for(const key of requests.current.keys())if(key<snapshot.revision)requests.current.delete(key);
 },[props.snapshot,props.sessionId]);
 const previousScale=useRef(props.scale),quietScale=useRef(false);
 if(previousScale.current!==props.scale){previousScale.current=props.scale;quietScale.current=true;}
 const previewRatio=props.scale/(committed?.scale??props.scale);
 const busy=Boolean(props.sessionId)&&(props.preparing||!committed||committed.snapshot.sessionId!==props.sessionId||Boolean(desired&&committed.snapshot.revision!==desired.revision));
 if(!busy&&!props.scaleAdjusting)quietScale.current=false;
 const scaling=quietScale.current||Boolean(props.scaleAdjusting)||previewRatio!==1;
 const blocked=busy||Boolean(props.layoutError),pending=busy&&!props.layoutError;
 useEffect(()=>{
  if(!props.autoScroll)return;
  if(blocked||!props.continuous||props.scaleAdjusting){callbacks.current.onAutoScrollStop?.();return;}
  return startReaderAutoScroll(viewport.current!,()=>callbacks.current.autoScrollSpeed??15,()=>callbacks.current.onAutoScrollStop?.());
 },[props.autoScroll,blocked,props.continuous,props.scaleAdjusting,props.sessionId]);
 const currentPosition=props.position?.sessionId===committed?.snapshot.sessionId?props.position:null;
 function scrollToSpread(index:number,manual=false){
  if(!props.continuous||(props.lineFollow||props.routeEnabled)&&!manual)return;
  const node=viewport.current!,spread=node.querySelector<HTMLElement>(`[data-first-page="${index}"]`);
  node.scrollTop=spread?.offsetTop??0;expectedScroll.current=node.scrollTop;
 }
 useLayoutEffect(()=>{
  if(manualScroll.current){manualScroll.current=false;return;}
  scrollToSpread(first);
 },[committed,first,props.continuous]);
 const previewState=useRef({snapshot:committed?.snapshot,ratio:previewRatio});
 useLayoutEffect(()=>{
  const previous=previewState.current,node=viewport.current!;
  if(props.continuous&&previous.snapshot===committed?.snapshot&&previous.ratio!==previewRatio){node.scrollTop*=previewRatio/previous.ratio;expectedScroll.current=node.scrollTop;}
  previewState.current={snapshot:committed?.snapshot,ratio:previewRatio};
 },[previewRatio,committed,props.continuous]);
 function onScroll(){
  const node=viewport.current!;
  if(!props.continuous||blocked||!committed||Math.abs(node.scrollTop-expectedScroll.current)<1)return;
  expectedScroll.current=node.scrollTop;
  const spreads=Array.from(node.querySelectorAll<HTMLElement>('[data-first-page]'));
  const target=spreads.filter(spread=>spread.offsetTop<=node.scrollTop+Math.min(80,node.clientHeight/4)).at(-1);
  const index=Number(target?.dataset.firstPage??0);
  anchor.current=committed.pages[index]?.barIndices[0]??null;
  if(index!==first){manualScroll.current=true;setFirst(index);}
  if(!callbacks.current.autoScroll)callbacks.current.onManualNavigation();
 }
 useEffect(()=>{
  if(routeVisual||!committed||props.followMode!=='following'||!currentPosition)return;
  setFirst(reconcileReaderPage(committed.pages,committed.dimensions.columns,'following',currentPosition.barIndex,null));
 },[committed,props.followMode,currentPosition?.barIndex,routeVisual]);
 useEffect(()=>{
  const node=viewport.current!;
  const manual=(event:Event)=>{cancelLine.current();cancelRoute.current();previousLine.current=null;
   if((event.type==='pointerdown'||event.type==='touchstart')&&callbacks.current.onInteractionStart)callbacks.current.onInteractionStart();
   else callbacks.current.onManualNavigation();
  };
  const key=(event:KeyboardEvent)=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','PageUp','PageDown','Home','End',' '].includes(event.key))manual(event);};
  if(!props.lineFollow&&!props.routeEnabled)return;
  for(const event of ['wheel','touchstart','pointerdown'])node.addEventListener(event,manual,{passive:true});node.addEventListener('keydown',key);
  return()=>{for(const event of ['wheel','touchstart','pointerdown'])node.removeEventListener(event,manual);node.removeEventListener('keydown',key);};
 },[props.lineFollow,props.routeEnabled]);
 useLayoutEffect(()=>{
  if(!props.routeEnabled||blocked||!committed||requested.current&&committed.snapshot.revision!==requested.current.revision)return;
  try{
   const node=viewport.current!,bounds=node.getBoundingClientRect();
   routeVisits.current=buildRowVisits(props.performanceOrder??[],committed.snapshot.systems).map(visit=>{
    const system=committed.snapshot.systems.find(row=>row.index===visit.systemIndex)!;
    const page=committed.pages.find(page=>page.systemIndices.includes(system.index))!;
    const paper=node.querySelector<HTMLElement>(`[data-page-index="${page.index}"]`)!,content=paper.querySelector<HTMLElement>('.reader-page-content')!.getBoundingClientRect();
    const ratio=paper.getBoundingClientRect().width/committed.snapshot.width,base=node.scrollTop+content.top-bounds.top;
    return {...visit,top:base+(system.top-page.top)*ratio,bottom:base+(system.bottom-page.top)*ratio,left:Math.max(0,node.scrollLeft+content.left-bounds.left-12),column:page.index%committed.dimensions.columns};
   });
   restoreRoute();
  }catch(error){routeVisits.current=[];callbacks.current.onRouteError?.(error instanceof Error?error.message:String(error));}
 },[committed,props.routeEnabled,props.sessionId,previewRatio,blocked]);
 useEffect(()=>{
  if(!props.routeRunning||!props.routeEnabled||blocked||!routeVisits.current.length)return;
  cancelRoute.current=startRouteScroll(()=>callbacks.current.routeSpeed??15,distance=>{
   const before=routePosition.current,next=advanceRoute(routeVisits.current,before,distance),node=viewport.current!;
   routePosition.current=next;node.scrollTop=next.top;expectedScroll.current=node.scrollTop;
   const row=routeVisits.current[next.visit];if(next.visit!==before.visit){
    node.scrollLeft=row.left;
    const page=committed!.pages.find(page=>page.systemIndices.includes(row.systemIndex))!;
    setFirst(Math.floor(page.index/committed!.dimensions.columns)*committed!.dimensions.columns);
   }
   publishRoute(next,next.visit!==before.visit||next.finished);
   return next.finished;
  });
  return()=>cancelRoute.current();
 },[props.routeRunning,props.routeEnabled,committed,previewRatio,blocked,props.sessionId]);
 useEffect(()=>{cancelLine.current();previousLine.current=null;return()=>cancelLine.current();},[committed,props.lineFollow,props.followPlaying,props.followMode,props.scale,blocked]);
 // A free-reading anchor is chosen by manual navigation. Reflow may put earlier
 // bars in the same spread; adopting that spread's first bar would drift on each render.
 useImperativeHandle(ref,()=>({
  preserveReadingAnchor(){
   if(!committed||blocked||routeVisual||callbacks.current.followMode!=='freeReading')return;
   const node=viewport.current!,bounds=node.getBoundingClientRect();
   const beats=Array.from(node.querySelectorAll<HTMLElement>('.reader-beat-hit'));
   const beat=beats.find(beat=>{const r=beat.getBoundingClientRect();return r.top<bounds.bottom&&r.bottom>bounds.top&&r.right>bounds.left&&r.left<bounds.right;});
   if(beat){
    anchor.current=committed.snapshot.beats.find(item=>item.id===beat.dataset.beatId)!.barIndex;
    reflowAnchor.current={sessionId:props.sessionId,beatId:beat.dataset.beatId!,offset:beat.getBoundingClientRect().top-bounds.top,left:beat.getBoundingClientRect().left-bounds.left,revision:committed.snapshot.revision};
   }
  },
  turn(direction){
   if(!committed||blocked)return;
   const target=visiblePages(first+direction*committed.dimensions.columns,committed.dimensions.columns,committed.pages.length)[0]??0;
   if(target===first)return;cancelLine.current();anchor.current=committed.pages[target].barIndices[0]??null;scrollToSpread(target,true);setFirst(target);callbacks.current.onManualNavigation();
  },
  returnToPosition(){if(props.routeEnabled){restoreRoute();return;}previousLine.current=null;if(committed&&!blocked&&currentPosition){const index=reconcileReaderPage(committed.pages,committed.dimensions.columns,'following',currentPosition.barIndex,null);scrollToSpread(index);setFirst(index);}},
  resetRoute(index){routeRecords.current.set(props.sessionId,{performanceIndex:index,progress:null,finished:false});if(props.routeEnabled)restoreRoute(index);},
  retryLayout(){if(dimensions)issueLayout(dimensions,true);},
 }),[committed,blocked,first,currentPosition,dimensions,props.continuous,props.routeEnabled,routeVisual]);
 const visible=committed?visiblePages(first,committed.dimensions.columns,committed.pages.length):[];
 const info:ReaderPageInfo={pageCount:committed?.pages.length??0,visiblePages:visible,columns:committed?.dimensions.columns??dimensions?.columns??1,canPrevious:!blocked&&first>0,canNext:Boolean(!blocked&&committed&&committed.pages.length>0&&visible.at(-1)!==committed.pages.length-1),preparing:pending,notice:committed?.dimensions.notice??dimensions?.notice??null};
 const infoKey=JSON.stringify(info),publishedInfo=useRef('');
 useEffect(()=>{if(infoKey!==publishedInfo.current){publishedInfo.current=infoKey;callbacks.current.onPageInfo?.(info);}},[infoKey]);
 const activeBeat=committed?.snapshot.beats.find(beat=>currentPosition&&(beat.trackIndex===undefined||beat.trackIndex===currentPosition.trackIndex)&&(beat.staffIndex===undefined||beat.staffIndex===currentPosition.staffIndex)&&beat.barIndex===currentPosition.barIndex&&beat.voiceIndex===currentPosition.voiceIndex&&beat.beatIndex===currentPosition.beatIndex)??null;
 // Move only the overlay on position events. SVG fragments and hit targets stay memoized.
 useLayoutEffect(()=>{
  const node=viewport.current!,marker=node.querySelector<HTMLElement>('.reader-current-beat');
  if(!marker||!activeBeat||!committed)return;
  const reduced=Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  marker.style.left=`${playbackCursorX(committed.snapshot,activeBeat,currentPosition,reduced)}px`;
  marker.style.width=currentPosition?.playbackCursor?'2px':`${(activeBeat.cursorBounds??activeBeat.bounds).width}px`;
  if(props.followMode==='following'&&!blocked&&props.continuous){
   const rect=marker.getBoundingClientRect(),bounds=node.getBoundingClientRect();
   if(rect.left<bounds.left)node.scrollLeft+=rect.left-bounds.left;else if(rect.right>bounds.right)node.scrollLeft+=rect.right-bounds.right;
  }
 },[currentPosition,activeBeat,committed,first,previewRatio,props.followMode,props.continuous,blocked]);
 useEffect(()=>{
  const node=viewport.current!;node.querySelectorAll('.reader-note-current').forEach(group=>group.classList.remove('reader-note-current'));
  if(!activeBeat||routeVisual)return;
  const marker=node.querySelector<HTMLElement>('.reader-current-beat'),paper=marker?.closest<HTMLElement>('.reader-paper');
  // Continuous reading keeps later pages mounted; update SVG notes only on the active page.
  for(const group of paper?.querySelectorAll('svg g[class]')??[])if(group.classList.contains(`b${activeBeat.id}`))group.classList.add('reader-note-current');
  if(props.followMode!=='following'||blocked)return;
  if(marker&&paper){
   if(props.continuous&&props.lineFollow&&currentPosition){
    const system=committed!.snapshot.systems.find(system=>system.barIndices.includes(currentPosition.barIndex));if(!system)return;
    const next={performanceIndex:currentPosition.performanceIndex,barIndex:currentPosition.barIndex,systemIndex:system.index};
    const motion=lineMotion(previousLine.current,next);previousLine.current=next;
    const rect=marker.getBoundingClientRect(),bounds=node.getBoundingClientRect(),paperRect=paper.getBoundingClientRect();
    const page=committed!.pages[Number(paper.dataset.pageIndex)],ratio=paperRect.width/committed!.snapshot.width;
    const content=paper.querySelector<HTMLElement>('.reader-page-content')!.getBoundingClientRect();
    const base=node.scrollTop+content.top-bounds.top;
    const top=base+(system.top-page.top)*ratio,bottom=base+(system.bottom-page.top)*ratio;
    const oversized=bottom-top>node.clientHeight;
    const reduced=Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if(motion!=='none'||oversized){
     const beatTop=node.scrollTop+rect.top-bounds.top,beatBottom=node.scrollTop+rect.bottom-bounds.top,maxScroll=Math.max(0,node.scrollHeight-node.clientHeight);
     const target=lineScrollTarget(top,bottom,beatTop,beatBottom,node.clientHeight,maxScroll);
     const instant=reduced||motion!=='smooth'||props.followPlaying===false;
     cancelLine.current();cancelLine.current=moveReaderLine(node,target,instant,value=>{expectedScroll.current=value;});
    }
    if(rect.left<bounds.left)node.scrollLeft+=rect.left-bounds.left;else if(rect.right>bounds.right)node.scrollLeft+=rect.right-bounds.right;
   }
   else if(props.continuous){const rect=marker.getBoundingClientRect(),bounds=node.getBoundingClientRect();if(rect.top<bounds.top)node.scrollTop+=rect.top-bounds.top;else if(rect.bottom>bounds.bottom)node.scrollTop+=rect.bottom-bounds.bottom;expectedScroll.current=node.scrollTop;}
   else{const top=marker.offsetTop;if(top<paper.scrollTop)paper.scrollTop=top;else if(top+marker.offsetHeight>paper.scrollTop+paper.clientHeight)paper.scrollTop=top+marker.offsetHeight-paper.clientHeight;}
  }
 },[activeBeat,committed,first,props.followMode,props.lineFollow,props.followPlaying,props.performanceOrder,currentPosition?.performanceIndex,props.scale,blocked,routeVisual]);
 // Restore the visible musical anchor after the new projection has mounted.
 // Pixel scrollTop cannot identify a score location when the number of bars per row changes.
 useLayoutEffect(()=>{
  const saved=reflowAnchor.current;if(!saved||!committed||blocked||saved.revision===committed.snapshot.revision)return;
  reflowAnchor.current=null;if(saved.sessionId!==props.sessionId)return;
  const node=viewport.current!,beat=Array.from(node.querySelectorAll<HTMLElement>('.reader-beat-hit')).find(beat=>beat.dataset.beatId===saved.beatId);
  if(!beat)return;
  node.scrollLeft+=beat.getBoundingClientRect().left-node.getBoundingClientRect().left-saved.left;
  node.scrollTop+=beat.getBoundingClientRect().top-node.getBoundingClientRect().top-saved.offset;expectedScroll.current=node.scrollTop;
 },[committed,blocked,props.sessionId]);
 const submitHit=useCallback((hit:ReaderHit)=>callbacks.current.onHit(hit),[]);
 const groups=committed&&props.continuous?Array.from({length:Math.ceil(committed.pages.length/committed.dimensions.columns)},(_,index)=>visiblePages(index*committed.dimensions.columns,committed.dimensions.columns,committed.pages.length)):[visible];
 return <div ref={viewport} className="reader-view" role="region" aria-label="曲谱阅读区" tabIndex={props.continuous?0:undefined} onScroll={onScroll} aria-busy={pending} data-continuous={Boolean(props.continuous)} data-reader-preparing={pending} data-reader-interaction-disabled={blocked}>
  {pending&&committed&&!scaling&&<div className="reader-layout-status" role="status">正在重新排版…</div>}
  {!committed&&<div className="reader-empty" role="status">{props.layoutError?'曲谱暂时无法排版，请重试':props.sessionId?'正在准备曲谱…':'打开一首曲谱，开始练习'}</div>}
  <div className="reader-pages" style={{zoom:previewRatio}}>{groups.map((group,index)=>{
   const geometry=measureSpread(group.map(index=>committed!.pages[index]),committed?.snapshot.beats??[]);
   return <div key={index} className="reader-spread" data-first-page={group[0]??0} data-columns={info.columns} data-page-count={group.length} style={{'--reader-paper-width':`${committed?.snapshot.width??0}px`} as React.CSSProperties}>
   {committed&&group.map((index,column)=><Paper key={`${committed.snapshot.sessionId}:${committed.snapshot.revision}:${index}`} snapshot={committed.snapshot} page={committed.pages[index]} height={props.continuous?geometry.height:committed.dimensions.height} contentOffset={props.continuous?geometry.offsets[column]:0} continuous={props.continuous} activeBeat={!routeVisual&&activeBeat&&committed.pages[index].barIndices.includes(activeBeat.barIndex)?activeBeat:null} activeBarIndex={routeVisual?null:currentPosition?.barIndex??null} disabled={blocked} onHit={submitHit}/>)}
   </div>;
  })}</div>
  {props.routeEnabled&&<div className="reader-route-tail" aria-hidden="true" style={{height:Math.max(0,size.height-24)}}/>}
  {info.notice&&<p className="reader-layout-notice" role="status">{info.notice}</p>}
 </div>;
});

interface PaperProps {snapshot:LayoutSnapshot;page:ReaderPage;height:number;contentOffset:number;continuous?:boolean;activeBeat:BeatGeometry|null;activeBarIndex:number|null;disabled:boolean;onHit(hit:ReaderHit):void;}
const Paper=memo(function Paper({snapshot,page,height,contentOffset,continuous,activeBeat,activeBarIndex,disabled,onHit}:PaperProps){
 const content=useRef<HTMLDivElement>(null),rangeHeight=page.bottom-page.top;
 const fragments=useMemo(()=>snapshot.fragments.filter(fragment=>fragment.bounds.y<page.bottom&&fragment.bounds.y+fragment.bounds.height>page.top),[snapshot,page]);
 const beats=useMemo(()=>snapshot.beats.filter(beat=>page.barIndices.includes(beat.barIndex)&&beat.bounds.width>0&&beat.bounds.height>0),[snapshot,page]);
 const pointer=(event:React.MouseEvent,beatId?:string)=>{
  if(disabled)return;const rect=content.current!.getBoundingClientRect();if(rect.width<=0)return;
  const point=unprojectPoint({x:event.clientX,y:event.clientY},{left:rect.left,top:rect.top,scale:rect.width/snapshot.width,sourceTop:page.top,scrollTop:0});
  const hit=hitTestPage(snapshot,page,point,beatId);if(hit)onHit(hit);
 };
 const selected=activeBeat&&page.barIndices.includes(activeBeat.barIndex)?activeBeat:null;
 const currentBar=activeBarIndex!==null&&page.barIndices.includes(activeBarIndex)?snapshot.beats.find(beat=>beat.barIndex===activeBarIndex&&beat.barBounds)?.barBounds:null;
 const cursor=selected?.cursorBounds??selected?.bounds;
 return <article className="reader-paper" aria-label={`第 ${page.index+1} 页曲谱`} style={{width:snapshot.width,height}} onClick={event=>pointer(event)} data-page-index={page.index}>
  <div ref={content} className="reader-page-content" style={{width:snapshot.width,top:contentOffset,minHeight:continuous?rangeHeight:height}}>
   <div className="reader-page-slice at-surface at" style={{height:rangeHeight}}>
    {fragments.map(fragment=><div key={fragment.id} className="reader-fragment" style={{left:fragment.bounds.x,top:fragment.bounds.y-page.top,width:fragment.bounds.width,height:fragment.bounds.height}} dangerouslySetInnerHTML={{__html:fragment.svg}}/>)}
    {currentBar&&<div className="reader-current-bar" aria-hidden="true" style={{left:currentBar.x,top:currentBar.y-page.top,width:currentBar.width,height:currentBar.height}}/>}
    {selected&&cursor&&<div className="reader-current-beat" aria-hidden="true" data-beat-id={selected.id} style={{left:cursor.x,top:cursor.y-page.top,width:cursor.width,height:cursor.height}}/>}
    {beats.map(beat=><button key={beat.id} type="button" className="reader-beat-hit" aria-label={`跳到第 ${beat.barIndex+1} 小节${beat.notation==='numbered'?'简谱':''}第 ${beat.beatIndex+1} 拍`} disabled={disabled} data-beat-id={beat.id} data-current-beat={selected?.id===beat.id} style={{left:beat.bounds.x,top:beat.bounds.y-page.top,width:beat.bounds.width,height:beat.bounds.height}} onClick={event=>{event.stopPropagation();if(disabled)return;if(event.detail!==0){pointer(event,beat.id);return;}const point={x:beat.bounds.x+beat.bounds.width/2,y:beat.bounds.y+beat.bounds.height/2};const hit=hitTestPage(snapshot,page,point,beat.id);if(hit)onHit(hit);}}/>)}
   </div>
  </div>
 </article>;
});
