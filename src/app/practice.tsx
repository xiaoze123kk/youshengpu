import {BrandIcon} from '../ui/BrandIcon';
import React,{useEffect,useRef,useState,useMemo,useReducer} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal} from 'react-dom';
import {isTauri} from '@tauri-apps/api/core';
import {AudioLines,BookOpen,FolderOpen,LoaderCircle,Play,Pause,X,SlidersHorizontal,Music2,ArrowDown,Clock3,Maximize2,Minimize2,ArrowLeft} from 'lucide-react';
import type {ImportState,ScoreDocument,LayoutSnapshot} from '../core/contracts';
import {ScoreRepository,type LibraryEntry} from '../storage/score-repository';
import {LibraryCache} from '../storage/library-cache';
import {LibraryCatalog} from '../application/library-catalog';
import {defaultRecordMetadata,organizeLibrary,type LibraryLabel,type LibraryScore,type LibraryStateSnapshot,type LibraryQuickFilter,type LibrarySortKey,type LibrarySortDirection} from '../core/library';
import {describeLibraryScore,renderScorePreview} from '../engine/alphatab/score-preview';
import {LibraryView} from '../ui/LibraryView';
import {ImportView} from '../ui/ImportView';
import {ImportRegistry,yopuImportAdapter} from '../application/import-registry';
import {ImportCoordinator} from '../application/import-coordinator';
import {restoreDownloadedLibrary} from '../application/restore-downloaded-library';
import {SingAlongCountdown} from '../application/sing-along-countdown';
import {LayoutReadiness} from '../application/layout-readiness';
import {readingFollow,initialReadingFollow} from '../application/reading-follow';
import {createBrowserStorageGateway} from '../platform/browser-storage';
import {clearLegacyBrowserResources} from '../platform/browser-resources';
import {createAtomicStorageGateway} from '../platform/atomic-storage';
import {createSourceGateway} from '../platform/source-import';
import {createWebSourceGateway,type WebSourceGateway,type WebSourceSession} from '../platform/web-source-import';
import {createFileGateway} from '../platform/file-gateway';
import {PracticeEngine,type EngineState,type EngineSnapshot} from '../engine/alphatab/practice-engine';
import {prepareScore,type PreparedScore} from '../engine/alphatab/prepare-score';
import {ReaderView,type ReaderViewHandle,type ReaderPageInfo,type RouteReadingState} from '../reader/ReaderView';
import {SerialLayoutScheduler,type ReaderLayoutRequest,type ReaderMode} from '../reader/layout-scheduler';
import {paginateSystems} from '../reader/pagination';
import type {ReaderHit} from '../reader/layout';
import {ScoreScaleControl} from '../ui/ScoreScaleControl';
import {PracticeStatsView} from '../ui/PracticeStatsView';
import {PracticeTimer} from '../application/practice-timer';
import {PracticeStatsRepository} from '../storage/practice-stats-repository';
import {LibraryStateRepository} from '../storage/library-state-repository';
import {exportScores,checkExport,type ExportFormat,type ExportProgress} from '../application/score-export';
import {downloadFile} from '../platform/download-file';
import type {PracticeSummary} from '../core/practice-stats';
import './practice.css';
import './settings.css';

const phases:Record<ImportState['phase'],string>={reading:'正在读取曲谱',validating:'正在校验曲谱',saving:'正在保存到本机',rendering:'正在排好谱面',preparingAudio:'正在准备本地音色',ready:'已保存，可以开始练习',cancelled:'已取消',failed:'打开失败'};
const clock=(time:number)=>`${Math.floor(time/60000)}:${String(Math.floor(time/1000)%60).padStart(2,'0')}`;
function PracticeApp(){
 const [exporting,setExporting]=useState(false);
 const host=useRef<HTMLDivElement>(null),measure=useRef<HTMLDivElement>(null);
 const engine=useRef<PracticeEngine|null>(null),flow=useRef<ImportCoordinator<PreparedScore,EngineSnapshot>|null>(null);
 const files=useRef(createFileGateway()),repository=useRef<ScoreRepository|null>(null);
 const reader=useRef<ReaderViewHandle>(null),scheduler=useRef<SerialLayoutScheduler|null>(null),requests=useRef(new Map<number,ReaderLayoutRequest>());
 const [layout,setLayout]=useState<LayoutSnapshot|null>(null),[layoutError,setLayoutError]=useState<string|null>(null),[requested,setRequested]=useState<ReaderLayoutRequest|null>(null);
 const [layoutGeneration,setLayoutGeneration]=useState(0);
 const [mode,setMode]=useState<ReaderMode>('single'),[scale,setScale]=useState(1),[scaleAdjusting,setScaleAdjusting]=useState(false),[pageInfo,setPageInfo]=useState<ReaderPageInfo>({pageCount:0,visiblePages:[],columns:1,canPrevious:false,canNext:false,preparing:false,notice:null});
 const [state,setState]=useState<EngineState>({sessionId:null,ready:false,playing:false,position:null,speed:1,transport:'audible',finished:false});
 const [follow,dispatchFollow]=useReducer(readingFollow,initialReadingFollow);
 const [importing,setImporting]=useState<ImportState|null>(null),[document,setDocument]=useState<ScoreDocument|null>(null);
 const [library,setLibrary]=useState<LibraryEntry[]>([]);
 const libraryStateRepo=useRef<LibraryStateRepository|null>(null),[libraryState,setLibraryState]=useState<LibraryStateSnapshot|null>(null);
 const catalog=useRef<LibraryCatalog|null>(null),indexController=useRef<AbortController|null>(null),refreshRevision=useRef(0),openingOrigin=useRef<'library'|'reader'|'import'>('library');
 const [view,setView]=useState<'library'|'reader'|'import'>(isTauri()?'reader':'library'),[scores,setScores]=useState<LibraryScore[]>([]),[libraryLoading,setLibraryLoading]=useState(true),[indexing,setIndexing]=useState(false);
 const [statsView,setStatsView]=useState(false),[practiceSummary,setPracticeSummary]=useState<PracticeSummary>({day:0,week:0,month:0,year:0});
 const practiceTimer=useRef<PracticeTimer|null>(null);
 const [panel,setPanel]=useState(true);
 const [focusReading,setFocusReading]=useState(false),[focusPanel,setFocusPanel]=useState(false);
 const panelOpen=focusReading?focusPanel:panel;
 const focusButton=useRef<HTMLButtonElement>(null);
 const [autoScrolling,setAutoScrolling]=useState(false),[scrollSpeeds,setScrollSpeeds]=useState<Record<string,number>>({});
 const scrollSpeed=scrollSpeeds[state.sessionId??'']??15;
 const [scrollModes,setScrollModes]=useState<Record<string,'singAlong'|'free'>>({}),[started,setStarted]=useState<Record<string,boolean>>({});
 const scrollMode=state.sessionId?scrollModes[state.sessionId]??'singAlong':'singAlong';
 const [singMotions,setSingMotions]=useState<Record<string,'line'|'continuous'>>({});
 const singMotion=state.sessionId?singMotions[state.sessionId]??'line':'line';
 const [routeRunning,setRouteRunning]=useState(false),[audibleReading,setAudibleReading]=useState(false);
 const [routeStates,setRouteStates]=useState<Record<string,RouteReadingState>>({}),[routeSpeeds,setRouteSpeeds]=useState<Record<string,number>>({});
 const [routeError,setRouteError]=useState('');
 const pixelMode=scrollMode==='singAlong'&&singMotion==='continuous';
 const routeState=routeStates[state.sessionId??''],routeSpeed=routeSpeeds[state.sessionId??'']??15;
 const [preparingSeconds,setPreparingSeconds]=useState<number|null>(null);
 const singCountdown=useMemo(()=>new SingAlongCountdown(setPreparingSeconds),[]);
 const singRunning=pixelMode?routeRunning:state.transport==='singAlong'&&state.playing;
 const singFinished=pixelMode?Boolean(routeState?.finished):state.finished;
 const singLabel=preparingSeconds!==null?`准备 ${preparingSeconds} 秒 · 取消`:singRunning?'暂停跟谱':singFinished?'开始跟谱':follow.mode==='freeReading'&&started[state.sessionId??'']?'回到暂停处继续':started[state.sessionId??'']?'继续跟谱':'开始跟谱';
 const [seekChoice,setSeekChoice]=useState<{hit:ReaderHit;occurrences:number[]}|null>(null);
 function pauseSing(){singCountdown.cancel();setRouteRunning(false);if(engine.current?.snapshot()?.transport==='singAlong')engine.current.pause();}
 function stopReadingMotion(){setAutoScrolling(false);pauseSing();}
 function changeFocus(value:boolean){
  if(busy||!document)return;
  reader.current?.preserveReadingAnchor();stopReadingMotion();setFocusPanel(false);setFocusReading(value);
  requestAnimationFrame(()=>focusButton.current?.focus({preventScroll:true}));
 }
 function togglePanel(){reader.current?.preserveReadingAnchor();stopReadingMotion();if(focusReading)setFocusPanel(value=>!value);else setPanel(value=>!value);}
 function manualNavigation(){stopReadingMotion();dispatchFollow({type:'manual',sessionId:state.sessionId});}
 function syncRoute(){if(pixelMode&&!audibleReading&&routeState){const step=engine.current?.performanceOrder()[routeState.performanceIndex];if(step)engine.current?.seekTick(step.startTick);}}
 function playAudible(){if(state.playing&&state.transport==='audible'){engine.current?.pause();return;}if(pixelMode){stopReadingMotion();syncRoute();}else pauseSing();setAudibleReading(true);engine.current?.play();}
 function changeScrollMode(value:'singAlong'|'free'){stopReadingMotion();syncRoute();setAudibleReading(false);setSeekChoice(null);if(state.sessionId)setScrollModes(values=>({...values,[state.sessionId!]:value}));}
 function toggleSing(){
  if(preparingSeconds!==null){singCountdown.cancel();return;}
  if(singRunning){pauseSing();return;}
  setAutoScrolling(false);setSeekChoice(null);setAudibleReading(false);engine.current?.pause();
  const sessionId=state.sessionId;
  if(pixelMode&&routeState?.finished)reader.current?.resetRoute(0);
  reader.current?.returnToPosition();dispatchFollow({type:'return',sessionId});
  singCountdown.start(()=>{
   if(!sessionId||engine.current?.snapshot()?.sessionId!==sessionId||window.document.hidden)return;
   setStarted(values=>({...values,[sessionId]:true}));if(pixelMode)setRouteRunning(true);else engine.current?.startSingAlong();
  });
 }
 function seekAt(hit:ReaderHit,occurrenceIndex:number){
  if(hit.sessionId!==state.sessionId||hit.revision!==layout?.revision||busy)return;
  stopReadingMotion();engine.current?.pause();dispatchFollow({type:'seek',sessionId:state.sessionId});engine.current?.seekBeat(hit.beatId,occurrenceIndex);const step=engine.current?.performances(hit.barIndex).find(step=>step.occurrenceIndex===occurrenceIndex);if(step)reader.current?.resetRoute(step.performanceIndex);setSeekChoice(null);
  if(state.sessionId)setStarted(values=>({...values,[state.sessionId!]:true}));
 }
 function chooseBeat(hit:ReaderHit){
  if(hit.sessionId!==state.sessionId||hit.revision!==layout?.revision||busy)return;
  stopReadingMotion();engine.current?.pause();const occurrences=engine.current?.performances(hit.barIndex).map(step=>step.occurrenceIndex)??[];
  if(occurrences.length>1)setSeekChoice({hit,occurrences});else seekAt(hit,occurrences[0]??0);
 }
 useEffect(()=>{
  const visibility=()=>{if(window.document.hidden)pauseSing();};window.document.addEventListener('visibilitychange',visibility);
  return()=>window.document.removeEventListener('visibilitychange',visibility);
 },[]);
 useEffect(()=>{setSeekChoice(null);},[state.sessionId,layout?.revision]);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[closing,setClosing]=useState(false);
 const [sourceSession,setSourceSession]=useState<WebSourceSession|null>(null),[sourceActionBusy,setSourceActionBusy]=useState(false);
 const sourceGateway=useMemo(()=>isTauri()?createSourceGateway({onNotice:setNotice}):createWebSourceGateway({onNotice:setNotice,onSession:setSourceSession}),[]);
 const importRegistry=useMemo(()=>new ImportRegistry(undefined,[yopuImportAdapter(sourceGateway)]),[sourceGateway]);
 const busy=closing||Boolean(importing&&!['ready','failed','cancelled'].includes(importing.phase));
 useEffect(()=>{setFocusReading(false);setFocusPanel(false);},[state.sessionId,view]);
 useEffect(()=>{
  if(!focusReading)return;
  const escape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape'||event.defaultPrevented||window.document.querySelector('[aria-modal="true"],select:open'))return;
   event.preventDefault();changeFocus(false);
  };
  window.document.addEventListener('keydown',escape);return()=>window.document.removeEventListener('keydown',escape);
 },[focusReading,busy,document]);
 useEffect(()=>{setAutoScrolling(false);setRouteRunning(false);singCountdown.cancel();},[view,state.sessionId,busy,singCountdown]);
 useEffect(()=>{setAudibleReading(false);},[state.sessionId]);
 useEffect(()=>()=>singCountdown.cancel(),[singCountdown]);
 const refresh=async()=>{
  if(!repository.current||!catalog.current)return;
  const revision=++refreshRevision.current;indexController.current?.abort();const controller=new AbortController();indexController.current=controller;setIndexing(true);
  try{const entries=await repository.current.list();if(controller.signal.aborted)return;setLibrary(entries);const meta=libraryStateRepo.current?await libraryStateRepo.current.load():null;if(meta)setLibraryState(meta);await catalog.current.index(entries,controller.signal,values=>{if(!controller.signal.aborted){const records=meta?.records??{};setScores(values.map(score=>({...score,...defaultRecordMetadata(),...(records[score.id]??{})})));}});return entries;}
  catch(error){if(!controller.signal.aborted)throw error;}
  finally{if(revision===refreshRevision.current)setIndexing(false);}
 };
 useEffect(()=>{
  let alive=true;
  if(!isTauri())void clearLegacyBrowserResources().catch(()=>{});
  let session:string|null=null;
  const gate=new LayoutReadiness();
  const player=new PracticeEngine(host.current!,measure.current!,value=>{if(!alive)return;if(value.sessionId!==session){scheduler.current?.cancel();session=value.sessionId;setLayoutError(null);if(!session)setLayout(null);}dispatchFollow({type:'session',sessionId:value.sessionId});setState(value);},snapshot=>{if(alive&&snapshot.revision===0)setLayout(snapshot);},message=>{if(alive)setError(message);});engine.current=player;
  const layouts=new SerialLayoutScheduler(request=>player.requestLayout(request),snapshot=>{if(alive){setLayout(snapshot);setLayoutError(null);gate.accept(snapshot);}},(reason,request)=>{gate.fail(request.sessionId,reason);if(alive)setLayoutError(reason instanceof Error?reason.message:String(reason));});scheduler.current=layouts;
  const withLayout=async(sessionId:string,signal:AbortSignal,start:()=>Promise<void>)=>{
   layouts.cancel();const readerReady=gate.begin(sessionId,signal);
   try{await Promise.all([start(),readerReady]);}catch(reason){gate.cancel();layouts.cancel();player.cancel();throw reason;}
  };
  const storage=isTauri()?createAtomicStorageGateway():createBrowserStorageGateway();
  const stateStore=new LibraryStateRepository(storage);libraryStateRepo.current=stateStore;void stateStore.load().then(setLibraryState).catch(error=>setError(String(error)));
  const timer=new PracticeTimer(new PracticeStatsRepository(storage));practiceTimer.current=timer;const unsubscribe=timer.subscribe(setPracticeSummary);void timer.initialize();
  const store=new ScoreRepository(storage,{parserVersion:'alphatab-1.9.0-yopu-1'});repository.current=store;
  catalog.current=new LibraryCatalog(store,new LibraryCache(storage),describeLibraryScore,renderScorePreview);
  const coordinator=new ImportCoordinator<PreparedScore,EngineSnapshot>({repository:store,files:files.current,sources:sourceGateway,registry:importRegistry,
   hooks:{prepare:async(bytes,name,metadata,signal)=>{if(signal.aborted)throw new Error('已取消');return prepareScore(bytes,name,metadata);},snapshot:()=>player.snapshot(),activate:(prepared,sessionId,signal,phase)=>{setView('reader');setMode('single');return withLayout(sessionId,signal,()=>player.activate(prepared,sessionId,signal,phase));},restore:(snapshot,signal)=>{setLayoutGeneration(value=>value+1);return withLayout(snapshot.sessionId,signal,()=>player.restore(snapshot,signal));},cancel:()=>{gate.cancel();layouts.cancel();player.cancel();}},
   publish:change=>{
    if(!alive)return;setImporting(change);setError(change.error??'');
    if(change.phase==='ready'){
     if(change.document&&!change.duplicate)void stateStore.markOpened(change.document.id).then(()=>stateStore.load()).then(setLibraryState).then(()=>refresh()).catch(e=>setError(String(e)));
     if(change.duplicate){setNotice(`曲库中已有《${change.document!.title}》，已跳过重复导入。`);setView(openingOrigin.current);}
     else{if(!change.batch){setDocument(change.document??null);setView('reader');}setNotice('');}
    }
    if(change.phase==='failed'||change.phase==='cancelled')setView(openingOrigin.current);
    if(['ready','failed','cancelled'].includes(change.phase))void refresh().catch(e=>setError(String(e)));
   },
  });flow.current=coordinator;
  const libraryController=new AbortController();
  void store.recover().then(async report=>{

   if(!alive)return;
   if(report.failedStaging.length)setNotice('部分未提交暂存文件未能清理，正式曲库仍可使用');
   const existing=await refresh();if(alive&&existing?.length)setLibraryLoading(false);
   const currentState=await stateStore.load();if(stateStore.warning)setNotice(stateStore.warning);
   let changed=false;
   if(!isTauri()){
    try{const restored=await restoreDownloadedLibrary(store,libraryController.signal,{existing,excludedSources:currentState.excludedSources,onSaved:()=>{changed=true;}});if(alive&&restored.failed.length)setNotice(`${restored.failed.length} 首已有曲谱未能恢复：${restored.failed.join('、')}`);}
    catch{if(alive)setNotice('已有下载目录暂不可用，已保存的曲库仍可打开。');}
   }
   if(alive&&changed)await refresh();
  }).catch(e=>{if(alive)setError(String(e));}).finally(()=>{if(alive)setLibraryLoading(false);});

  return()=>{alive=false;libraryController.abort();indexController.current?.abort();refreshRevision.current++;void timer.dispose();unsubscribe();coordinator.dispose();gate.dispose();layouts.dispose();player.dispose();flow.current=null;engine.current=null;scheduler.current=null;catalog.current=null;practiceTimer.current=null;libraryStateRepo.current=null;};
 },[]);
 useEffect(()=>{const update=()=>{const shouldRun=view==='reader'&&Boolean(state.sessionId)&&state.ready&&!window.document.hidden; if(shouldRun)practiceTimer.current?.start();else void practiceTimer.current?.pause();};update();const visibility=()=>update();window.document.addEventListener('visibilitychange',visibility);return()=>{window.document.removeEventListener('visibilitychange',visibility);void practiceTimer.current?.pause();};},[view,state.sessionId,state.ready]);
 function chooseFiles(selected:File[]){if(!selected.length||busy||exporting)return;singCountdown.cancel();openingOrigin.current=view;setNotice('');setError('');engine.current?.pause();const selections=files.current.offerMany(selected);void flow.current?.importFiles(selections).finally(()=>files.current.release(selections));}
 function showImport(){if(busy)return;stopReadingMotion();engine.current?.pause();setNotice('');setError('');setView('import');}
 function importSource(id:string,link:string){if(busy||exporting)return;singCountdown.cancel();openingOrigin.current=view;engine.current?.pause();setNotice(isTauri()?'请在独立来源窗口正常打开目标曲谱；如需登录，请在该窗口完成。':'正在从有谱么读取曲谱…');void flow.current?.importSource(id,link);}
 async function sourceAction(action:'login'|'target'){if(isTauri()||sourceActionBusy)return;setSourceActionBusy(true);setError('');try{const gateway=sourceGateway as WebSourceGateway;await (action==='login'?gateway.openLogin():gateway.openTarget());}catch(error){setError(error instanceof Error?error.message:String(error));}finally{setSourceActionBusy(false);}}
 function openSaved(id:string){if(busy)return;singCountdown.cancel();openingOrigin.current=view;engine.current?.pause();setNotice('');setError('');void flow.current?.openSaved(id);}
 function updateLibraryView(patch:Partial<LibraryStateSnapshot['view']>){void libraryStateRepo.current?.updateView(patch).then(setLibraryState).catch(e=>setError(String(e)));}
 function toggleLibrary(id:string,key:'favorite'|'practicing'){void libraryStateRepo.current?.toggle(id,key).then(setLibraryState).then(()=>refresh()).catch(e=>setError(String(e)));}
 async function deleteLibrary(ids:string[]){if(document&&ids.includes(document.id))throw new Error('请先关闭当前曲谱');for(const id of ids){const score=scores.find(x=>x.id===id);await repository.current?.remove(id);if(score?.source?.kind==='yopu'&&score.source.sourceId)await libraryStateRepo.current?.excludeSource(score.source.sourceId);await libraryStateRepo.current?.removeRecord(id);}await refresh();}
 async function exportSelection(ids:string[],format:ExportFormat,signal:AbortSignal,onProgress:(progress:ExportProgress)=>void,forceZip=false){
  const store=repository.current;if(!store)throw new Error('曲库尚未就绪，请稍后重试');
  const file=await exportScores({ids,scores:[...scores],format,signal,onProgress,forceZip,read:id=>store.read(id),pdf:async(stored,score,signal)=>{const {renderScorePdf}=await import('../engine/alphatab/score-pdf');checkExport(signal);return renderScorePdf(stored,score,signal);}});
  checkExport(signal);downloadFile(file);
 }
 async function exportLibrary(ids:string[]){await exportSelection(ids,'original',new AbortController().signal,()=>{},true);}
 async function batchLabels(ids:string[],kind:'tag'|'category',mode:'add'|'remove',labelIds:string[]){await libraryStateRepo.current?.batchLabels(ids,kind,mode,labelIds);await refresh();}
 async function addLabel(kind:'tag'|'category',name:string){await libraryStateRepo.current?.upsertLabel(kind,name);await libraryStateRepo.current?.load().then(setLibraryState);}
 async function renameLabel(id:string,name:string){await libraryStateRepo.current?.renameLabel(id,name);await libraryStateRepo.current?.load().then(setLibraryState);}
 async function deleteLabel(id:string){await libraryStateRepo.current?.deleteLabel(id);await libraryStateRepo.current?.load().then(setLibraryState);}
 function showLibrary(){if(busy)return;reader.current?.preserveReadingAnchor();stopReadingMotion();engine.current?.pause();setFocusReading(false);setFocusPanel(false);setView('library');}
 function showStats(){if(busy)return;singCountdown.cancel();engine.current?.pause();setStatsView(true);setView('library');}
 async function closeScore(){singCountdown.cancel();setClosing(true);flow.current?.cancel();/* pending activation must finish restoring before close */
  await flow.current?.whenIdle();scheduler.current?.cancel();engine.current?.close();setDocument(null);setImporting(null);setError('');setNotice('');setClosing(false);setView('library');
 }
 function requestLayout(request:ReaderLayoutRequest){stopReadingMotion();requests.current.set(request.revision,request);setRequested(request);setLayoutError(null);scheduler.current?.request(request);}
 const readingMotionControl=scrollMode==='singAlong'?<button className="action small auto-scroll-button sing-along-button" aria-label={singLabel} aria-pressed={singRunning||preparingSeconds!==null} disabled={!state.ready||busy||pageInfo.preparing||Boolean(layoutError)||Boolean(seekChoice)||pixelMode&&Boolean(routeError)} onClick={toggleSing}>{preparingSeconds!==null?<X size={15}/>:singRunning?<Pause size={15}/>:<Play size={15}/>}<span role="status" aria-live="polite">{singLabel}</span></button>:<button className="action small auto-scroll-button" aria-label={autoScrolling?'暂停滚动':'自动滚动'} aria-pressed={autoScrolling} disabled={busy||pageInfo.preparing||Boolean(layoutError)} onClick={()=>{if(!autoScrolling)dispatchFollow({type:'manual',sessionId:state.sessionId});setAutoScrolling(value=>!value);}}>{autoScrolling?<Pause size={15}/>:<ArrowDown size={15}/>}<span>{autoScrolling?'暂停滚动':'自动滚动'}</span></button>;
 const returnToPlaybackControl=<div className="follow-control" role="status" aria-hidden={follow.mode!=='freeReading'}><span>已暂停跟随</span><button className="action quiet small" disabled={busy||pageInfo.preparing} onClick={()=>{setAutoScrolling(false);setRouteRunning(false);dispatchFollow({type:'return',sessionId:state.sessionId});reader.current?.returnToPosition();}}>回到播放处</button></div>;
 const readerDiagnostics=useMemo(()=>({layout:layout?{sessionId:layout.sessionId,revision:layout.revision,width:layout.width,height:layout.height,systems:layout.systems,beatsCount:layout.beats.length,fragmentsCount:layout.fragments.length}:null,pages:layout?paginateSystems(layout.systems,requests.current.get(layout.revision)?.height??600,layout.height,pageInfo.columns):[],pageInfo,requestedRevision:requested?.revision??null,modelBarIndices:engine.current?.snapshot()?.prepared.score.masterBars.map(bar=>bar.index)??[]}),[layout,pageInfo,requested]);
 return <div className="practice-app" data-playing={state.playing} data-view={view} data-reading-focus={focusReading}>
  <input hidden id="score-file-input" className="score-file-input" aria-label="导入本地曲谱文件" type="file" multiple accept={importRegistry.accept} disabled={busy||exporting} onChange={event=>{chooseFiles(Array.from(event.target.files??[]));event.target.value='';}}/>
  <div ref={host} className="practice-engine practice-engine-projected"/><div ref={measure} className="practice-measure"/>
  <nav className="practice-rail" aria-label="主导航" hidden={focusReading}><a className="rail-brand" href="/" aria-label="有声谱首页"><BrandIcon size={25}/></a><button className="rail-button" aria-label="我的曲谱" aria-pressed={view==='library'&&!statsView} disabled={busy} onClick={()=>{setStatsView(false);showLibrary();}}><BookOpen size={21}/><span>我的曲谱</span></button><button className="rail-button" aria-label="导入导出曲谱" aria-pressed={view==='import'} disabled={busy} onClick={()=>{setStatsView(false);showImport();}}><FolderOpen size={21}/><span>导入导出曲谱</span></button><button className="rail-button" aria-label="练琴统计" aria-pressed={statsView} disabled={busy} onClick={showStats}><Clock3 size={21}/><span>练琴统计</span></button><button className="rail-button" aria-label="阅读设置" disabled={!document||busy} onClick={()=>{setStatsView(false);setView('reader');setPanel(true);requestAnimationFrame(()=>window.document.getElementById('reading-settings')?.scrollIntoView({block:'nearest'}));}}><SlidersHorizontal size={21}/><span>设置</span></button><span className="rail-caption">有声谱</span></nav>
  <LibraryView active={view==='library'&&!statsView} scores={scores} loading={libraryLoading} indexing={indexing} busy={busy} message={error||notice||(busy&&importing?phases[importing.phase]:'')} error={Boolean(error)} catalog={catalog.current} labels={libraryState?.labels??[]} view={libraryState?.view??{query:'',quickFilter:'all',tagIds:[],categoryIds:[],sortKey:'lastOpenedAt',sortDirection:'descending'}} currentTitle={document?.title} currentId={document?.id} onViewChange={updateLibraryView} onOpen={openSaved} onImport={showImport} onReturn={()=>setView('reader')} onCancel={()=>flow.current?.cancel()} onRetry={()=>{setError('');setLibraryLoading(true);void refresh().catch(e=>setError(String(e))).finally(()=>setLibraryLoading(false));}} onToggle={toggleLibrary} onBatchDelete={deleteLibrary} onBatchExport={exportLibrary} onBatchLabels={batchLabels} onLabelAdd={addLabel} onLabelRename={renameLabel} onLabelDelete={deleteLabel}/>
  <ImportView exportBusy={exporting} exportOptions={{scores,loading:libraryLoading||indexing,onBusyChange:setExporting,onExport:exportSelection}} sourceSession={sourceSession} sourceActionBusy={sourceActionBusy} onSourceLogin={()=>void sourceAction('login')} onSourceTarget={()=>void sourceAction('target')} active={view==='import'} busy={busy} state={importing} sources={importRegistry.sources} message={error||notice||(busy&&importing?phases[importing.phase]:'')} error={Boolean(error)} currentTitle={document?.title} onFiles={()=>window.document.getElementById('score-file-input')?.click()} onSource={importSource} onCancel={()=>flow.current?.cancel()} onLibrary={showLibrary} onReturn={()=>setView('reader')}/>
  <PracticeStatsView active={statsView} summary={practiceSummary} currentTitle={document?.title} onReturn={()=>{setStatsView(false);setView('reader');}}/>
  <div className="practice-workspace" data-panel-open={panelOpen} hidden={view!=='reader'}><div className="score-column">
  <header className={`practice-header ${document?'is-reading':''}`}><div className="practice-title">{document?<h1>{document.title}</h1>:<><a className="practice-brand" href="/">有声谱</a><span>吉他练习室</span></>}<div className="compact-playback" role="group" aria-label="播放控制"><output aria-label="播放时间">{clock(state.position?.milliseconds||0)} / {clock(state.position?.duration||0)}</output><button className="action play" disabled={!state.ready||busy} onClick={playAudible} aria-label={state.transport==='singAlong'?'播放曲谱':state.playing?'暂停':'播放'} title={state.transport==='singAlong'?'播放曲谱':state.playing?'暂停':'播放'}>{state.playing&&state.transport==='audible'?<Pause size={17} fill="currentColor"/>:<Play size={17} fill="currentColor"/>}</button></div></div><div className="score-actions">{document&&!focusReading&&<><div className="reading-mode-buttons" role="group" aria-label="阅读方式快捷切换"><button className="action small" aria-pressed={mode==='single'||mode==='auto'&&pageInfo.columns===1} disabled={busy} onClick={()=>{stopReadingMotion();setMode('single');}}>单页</button><button className="action small" aria-pressed={mode==='double'||mode==='auto'&&pageInfo.columns===2} disabled={busy} onClick={()=>{stopReadingMotion();setMode('double');}}>双页</button></div>{readingMotionControl}{returnToPlaybackControl}</>}{focusReading&&<button className="action quiet small" aria-label="返回我的曲谱" title="返回我的曲谱" disabled={busy} onClick={showLibrary}><ArrowLeft size={17}/><span className="header-action-label">返回</span></button>}
  <button className="action quiet small" aria-expanded={panelOpen} aria-controls="reader-settings" aria-label={focusReading?'设置':panel?'收起侧栏':'曲库与设置'} title={focusReading?'设置':panel?'收起侧栏':'曲库与设置'} onClick={togglePanel}>{focusReading?<SlidersHorizontal size={16}/>:<BookOpen size={16}/>}<span className="header-action-label">{focusReading?'设置':panel?'收起侧栏':'曲库与设置'}</span></button>
  {document&&<button ref={focusButton} className="action quiet small" aria-pressed={focusReading} aria-label={focusReading?'退出全屏阅读':'进入全屏阅读'} title={focusReading?'退出全屏阅读（Esc）':'进入全屏阅读'} disabled={busy||pageInfo.preparing} onClick={()=>changeFocus(!focusReading)}>{focusReading?<Minimize2 size={17}/>:<Maximize2 size={17}/>}<span className="header-action-label">{focusReading?'退出全屏':'全屏阅读'}</span></button>}
  {document&&!focusReading&&<button className="action quiet small close-score" aria-label="关闭曲谱" title="关闭曲谱" disabled={busy} onClick={()=>void closeScore()}><X size={17}/></button>}</div></header>
  {(busy||error||notice)&&<section className={`import-status ${error?'has-error':''}`} role={error?'alert':'status'}>{busy&&<LoaderCircle className="spin" size={16}/>}<span>{error||notice||(importing?phases[importing.phase]:'')}</span>{busy&&<button className="action small" onClick={()=>flow.current?.cancel()}>取消导入</button>}</section>}
  {pixelMode&&routeError&&<div className="import-status has-error" role="alert">{routeError}</div>}
  {layoutError&&<div className="import-status has-error" role="alert"><span>{layoutError}</span><button className="action small" onClick={()=>{setLayoutError(null);reader.current?.retryLayout();}}>重新排版</button></div>}
  {seekChoice&&createPortal(<div className="occurrence-backdrop" onClick={()=>setSeekChoice(null)}><section className="occurrence-dialog" role="dialog" aria-modal="true" aria-label="选择演奏轮次" onClick={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setSeekChoice(null);}if(event.key==='Tab'){const buttons=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button')),first=buttons[0],last=buttons.at(-1);if(event.shiftKey&&window.document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&window.document.activeElement===last){event.preventDefault();first?.focus();}}}}><h2>从第 {seekChoice.hit.barIndex+1} 小节的哪一遍开始？</h2><p>选好后暂停在对应位置，点击继续跟谱。</p><div>{seekChoice.occurrences.map((occurrence,index)=><button className="action" autoFocus={index===0} key={occurrence} onClick={()=>seekAt(seekChoice.hit,occurrence)}>第 {occurrence+1} 遍</button>)}</div><button className="action quiet" onClick={()=>setSeekChoice(null)}>取消</button></section></div>,window.document.body)}
  <main className="practice-score" aria-busy={busy}><ReaderView ref={reader} layoutContext={`${focusReading}:${panelOpen}`} routeEnabled={pixelMode} routeAudible={audibleReading} routeRunning={routeRunning&&view==='reader'} routeSpeed={routeSpeed} onRouteState={reading=>{setRouteError('');if(state.sessionId)setRouteStates(values=>({...values,[state.sessionId!]:reading}));if(reading.finished)setRouteRunning(false);}} onRouteError={message=>{setRouteRunning(false);singCountdown.cancel();setRouteError(message);}} performanceOrder={engine.current?.performanceOrder()} followPlaying={singRunning} layoutGeneration={layoutGeneration} autoScroll={autoScrolling&&view==='reader'} autoScrollSpeed={scrollSpeed} lineFollow={scrollMode==='singAlong'&&!pixelMode&&state.transport==='singAlong'} onAutoScrollStop={()=>setAutoScrolling(false)} continuous sessionId={state.sessionId??''} snapshot={layout} position={state.position} followMode={follow.mode} mode={mode} scale={scale} scaleAdjusting={scaleAdjusting} preparing={busy} layoutError={layoutError} onLayoutRequest={requestLayout} onHit={chooseBeat} onInteractionStart={stopReadingMotion} onManualNavigation={manualNavigation} onPageInfo={setPageInfo}/>{!state.sessionId&&!busy&&<div className="practice-welcome"><span className="welcome-icon"><Music2 size={38} strokeWidth={1.2}/></span><h2>谱在眼前，音乐在指间</h2><p>打开 Guitar Pro 或有谱么曲谱文件<br/>看清每个和弦，按自己的速度练习。</p><button className="action primary" onClick={()=>window.document.getElementById('score-file-input')?.click()}><FolderOpen size={17}/>打开本地曲谱</button><span className="welcome-formats">GP · GP3 / 4 / 5 · GPX · 有谱么 JSON</span></div>}</main>

  </div><aside id="reader-settings" className="practice-sidebar" aria-label="曲库与阅读设置" tabIndex={0} hidden={!panelOpen}>
   <section className="sidebar-intro" hidden={focusReading}><span className="sidebar-mark"><BrandIcon size={22}/></span><div><h2>我的曲库</h2><p>{isTauri()?'曲谱保存在这台电脑':'本地 SQLite 曲库'}</p></div></section>
   <section className="sidebar-section"><h2><Music2 size={16}/>播放设置</h2><div className="playback-settings"><label className="speed-control">{scrollMode==='singAlong'&&!pixelMode?'演奏速度':'播放速度'}{scrollMode==='singAlong'&&!pixelMode?<><input aria-label="演奏速度" style={{'--range-progress':`${(Math.round(state.speed*100)-25)/175*100}%`} as React.CSSProperties} type="range" min="25" max="200" step="5" value={Math.round(state.speed*100)} disabled={!state.ready||busy} onInput={event=>engine.current?.speed(Number(event.currentTarget.value)/100)}/><output>{Math.round(state.speed*100)}%</output></>:<select aria-label="播放速度" value={state.speed} disabled={!state.ready||busy} onChange={event=>engine.current?.speed(Number(event.target.value))}>{[.5,.75,1,1.25,1.5,2].map(speed=><option key={speed} value={speed}>{speed*100}%</option>)}</select>}</label><div className="practice-progress"><input aria-label="播放进度" style={{'--range-progress':`${Math.max(0,Math.min(100,(state.position?.milliseconds||0)/(state.position?.duration||1)*100))}%`} as React.CSSProperties} type="range" min="0" max={state.position?.duration||1} value={Math.min(state.position?.milliseconds||0,state.position?.duration||1)} disabled={!state.ready||busy} onInput={event=>{stopReadingMotion();engine.current?.pause();dispatchFollow({type:'seek',sessionId:state.sessionId});engine.current?.seekTime(Number(event.currentTarget.value));}}/><output><span>{clock(state.position?.milliseconds||0)}</span><span>{clock(state.position?.duration||0)}</span></output></div><div className="playback-position"><b>{pixelMode&&!audibleReading?(routeState?.finished?'滚动跟谱已结束':routeRunning?'滚动跟谱中':'滚动跟谱已暂停'):state.transport==='singAlong'?(state.finished?'跟谱已结束':state.playing?'跟谱中':'跟谱已暂停'):state.playing?'正在播放':document?'已暂停':'等待曲谱'}</b><span>{pixelMode&&!audibleReading&&routeState?`第 ${(engine.current?.performanceOrder()[routeState.performanceIndex]?.barIndex??0)+1} 小节起 · 第 ${(engine.current?.performanceOrder()[routeState.performanceIndex]?.occurrenceIndex??0)+1} 遍`:state.position?`第 ${state.position.barIndex+1} 小节 · 本小节第 ${state.position.occurrenceIndex+1} 遍`:'尚未播放'}</span></div></div></section>
   <section className="sidebar-section" id="reading-settings"><h2><SlidersHorizontal size={16}/>阅读设置</h2>  <nav className="reading-tools" aria-label="曲谱阅读设置">{focusReading&&<>{readingMotionControl}{follow.mode==='freeReading'&&returnToPlaybackControl}</>}<label>滚动方式<select aria-label="滚动方式" value={scrollMode} disabled={busy} onChange={event=>changeScrollMode(event.target.value as 'singAlong'|'free')}><option value="singAlong">弹唱跟谱</option><option value="free">自由滚动</option></select></label>{scrollMode==='singAlong'&&<label>画面移动<select aria-label="画面移动" value={singMotion} disabled={busy} onChange={event=>{stopReadingMotion();syncRoute();setAudibleReading(false);if(state.sessionId)setSingMotions(values=>({...values,[state.sessionId!]:event.target.value as 'line'|'continuous'}));}}><option value="line">按行</option><option value="continuous">连续</option></select></label>}<label>阅读方式<select aria-label="阅读方式" value={mode} onChange={event=>{stopReadingMotion();setMode(event.target.value as ReaderMode);}}><option value="auto">自动单双页</option><option value="single">单页</option><option value="double">双页</option></select></label><ScoreScaleControl value={scale} disabled={busy} onChange={value=>{stopReadingMotion();setScale(value);}} onAdjustingChange={setScaleAdjusting}/>{pixelMode&&<div className="auto-scroll-settings"><label htmlFor="route-scroll-speed"><span>连续滚动速度</span><output>{routeSpeed} 像素/秒</output></label><input id="route-scroll-speed" aria-label="连续滚动速度" type="range" min="5" max="80" step="1" value={routeSpeed} disabled={busy} onInput={event=>{const value=Number(event.currentTarget.value);if(state.sessionId)setRouteSpeeds(values=>({...values,[state.sessionId!]:value}));}}/></div>}{scrollMode==='free'&&<div className="auto-scroll-settings"><label htmlFor="auto-scroll-speed"><span>自动滚动速度</span><output aria-label="当前自动滚动速度">{scrollSpeed} 像素/秒</output></label><input id="auto-scroll-speed" aria-label="自动滚动速度" style={{'--range-progress':`${(scrollSpeed-5)/75*100}%`} as React.CSSProperties} type="range" min="5" max="80" step="1" value={scrollSpeed} disabled={busy} onInput={event=>{const value=Number(event.currentTarget.value);if(state.sessionId)setScrollSpeeds(values=>({...values,[state.sessionId!]:value}));}}/><div className="auto-scroll-speed-ends" aria-hidden="true"><span>慢</span><span>快</span></div></div>}<div className="page-controls"><button className="action quiet small" aria-label="上一页" disabled={!pageInfo.canPrevious||busy} onClick={()=>{stopReadingMotion();reader.current?.turn(-1);}}>上一页</button><output aria-label="当前页码">{pageInfo.pageCount?`${pageInfo.visiblePages.map(page=>page+1).join('—')} / ${pageInfo.pageCount}`:'尚未打开'}</output><button className="action quiet small" aria-label="下一页" disabled={!pageInfo.canNext||busy} onClick={()=>{stopReadingMotion();reader.current?.turn(1);}}>下一页</button></div></nav>
</section>
  <details className="practice-diagnostics" hidden aria-hidden="true"><pre>{JSON.stringify({document,state,routeReading:routeState,routeRunning,importing,followMode:follow.mode,library:library.map(entry=>({id:entry.id,status:entry.status})),reader:readerDiagnostics,layoutSessionId:layout?.sessionId??null},null,2)}</pre></details>
  </aside></div>
 </div>;
}
createRoot(window.document.getElementById('root')!).render(<PracticeApp/>);
