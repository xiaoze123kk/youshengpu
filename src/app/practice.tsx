import React,{useEffect,useRef,useState,useMemo,useReducer} from 'react';
import {createRoot} from 'react-dom/client';
import {isTauri} from '@tauri-apps/api/core';
import {AudioLines,BookOpen,FolderOpen,Link,LoaderCircle,Play,Pause,X} from 'lucide-react';
import type {ImportState,ScoreDocument,LayoutSnapshot} from '../core/contracts';
import {ScoreRepository,type LibraryEntry} from '../storage/score-repository';
import {ImportCoordinator} from '../application/import-coordinator';
import {LayoutReadiness} from '../application/layout-readiness';
import {readingFollow,initialReadingFollow} from '../application/reading-follow';
import {createAtomicStorageGateway} from '../platform/atomic-storage';
import {createSourceGateway} from '../platform/source-import';
import {createFileGateway} from '../platform/file-gateway';
import {PracticeEngine,type EngineState,type EngineSnapshot} from '../engine/alphatab/practice-engine';
import {prepareScore,type PreparedScore} from '../engine/alphatab/prepare-score';
import {ReaderView,type ReaderViewHandle,type ReaderPageInfo} from '../reader/ReaderView';
import {SerialLayoutScheduler,type ReaderLayoutRequest,type ReaderMode} from '../reader/layout-scheduler';
import {paginateSystems} from '../reader/pagination';
import './practice.css';

const phases:Record<ImportState['phase'],string>={reading:'正在读取曲谱',validating:'正在校验曲谱',saving:'正在保存到本机',rendering:'正在排好谱面',preparingAudio:'正在准备本地音色',ready:'已保存，可以开始练习',cancelled:'已取消',failed:'打开失败'};
const clock=(time:number)=>`${Math.floor(time/60000)}:${String(Math.floor(time/1000)%60).padStart(2,'0')}`;
function PracticeApp(){
 const host=useRef<HTMLDivElement>(null),measure=useRef<HTMLDivElement>(null);
 const engine=useRef<PracticeEngine|null>(null),flow=useRef<ImportCoordinator<PreparedScore,EngineSnapshot>|null>(null);
 const files=useRef(createFileGateway()),repository=useRef<ScoreRepository|null>(null);
 const reader=useRef<ReaderViewHandle>(null),scheduler=useRef<SerialLayoutScheduler|null>(null),requests=useRef(new Map<number,ReaderLayoutRequest>());
 const [layout,setLayout]=useState<LayoutSnapshot|null>(null),[layoutError,setLayoutError]=useState<string|null>(null),[requested,setRequested]=useState<ReaderLayoutRequest|null>(null);
 const [mode,setMode]=useState<ReaderMode>('auto'),[scale,setScale]=useState(1),[pageInfo,setPageInfo]=useState<ReaderPageInfo>({pageCount:0,visiblePages:[],columns:1,canPrevious:false,canNext:false,preparing:false,notice:null});
 const [state,setState]=useState<EngineState>({sessionId:null,ready:false,playing:false,position:null,speed:1});
 const [follow,dispatchFollow]=useReducer(readingFollow,initialReadingFollow);
 const [importing,setImporting]=useState<ImportState|null>(null),[document,setDocument]=useState<ScoreDocument|null>(null);
 const [library,setLibrary]=useState<LibraryEntry[]>([]),[selected,setSelected]=useState(''),[url,setUrl]=useState('https://yopu.co/view/6PMV0bzp');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[closing,setClosing]=useState(false);
 const busy=closing||Boolean(importing&&!['ready','failed','cancelled'].includes(importing.phase));
 const refresh=async()=>{if(repository.current){const entries=await repository.current.list();setLibrary(entries);setSelected(current=>entries.some(entry=>entry.id===current)?current:entries.find(entry=>entry.status==='available')?.id??'');}};
 useEffect(()=>{
  let alive=true;
  let session:string|null=null;
  const gate=new LayoutReadiness();
  const player=new PracticeEngine(host.current!,measure.current!,value=>{if(!alive)return;if(value.sessionId!==session){scheduler.current?.cancel();session=value.sessionId;setLayoutError(null);if(!session)setLayout(null);}dispatchFollow({type:'session',sessionId:value.sessionId});setState(value);},snapshot=>{if(alive&&snapshot.revision===0)setLayout(snapshot);},message=>{if(alive)setError(message);});engine.current=player;
  const layouts=new SerialLayoutScheduler(request=>player.requestLayout(request),snapshot=>{if(alive){setLayout(snapshot);setLayoutError(null);gate.accept(snapshot);}},(reason,request)=>{gate.fail(request.sessionId,reason);if(alive)setLayoutError(reason instanceof Error?reason.message:String(reason));});scheduler.current=layouts;
  const withLayout=async(sessionId:string,signal:AbortSignal,start:()=>Promise<void>)=>{
   layouts.cancel();const readerReady=gate.begin(sessionId,signal);
   try{await Promise.all([start(),readerReady]);}catch(reason){gate.cancel();layouts.cancel();player.cancel();throw reason;}
  };
  const store=new ScoreRepository(createAtomicStorageGateway(),{parserVersion:'alphatab-1.9.0-yopu-1'});repository.current=store;
  const coordinator=new ImportCoordinator<PreparedScore,EngineSnapshot>({repository:store,files:files.current,sources:createSourceGateway({onNotice:message=>{if(alive)setNotice(message);}}),
   hooks:{prepare:async(bytes,name,metadata,signal)=>{if(signal.aborted)throw new Error('已取消');return prepareScore(bytes,name,metadata);},snapshot:()=>player.snapshot(),activate:(prepared,sessionId,signal,phase)=>withLayout(sessionId,signal,()=>player.activate(prepared,sessionId,signal,phase)),restore:(snapshot,signal)=>withLayout(snapshot.sessionId,signal,()=>player.restore(snapshot,signal)),cancel:()=>{gate.cancel();layouts.cancel();player.cancel();}},
   publish:change=>{if(!alive)return;setImporting(change);setError(change.error??'');if(change.phase==='ready'){setDocument(change.document??null);setSelected(change.document?.id??'');setNotice('');}if(['ready','failed','cancelled'].includes(change.phase))void refresh().catch(e=>setError(String(e)));},
  });flow.current=coordinator;
  if(isTauri())void store.recover().then(report=>{if(alive){if(report.failedStaging.length)setNotice('部分未提交暂存文件未能清理，正式曲库仍可使用');return refresh();}}).catch(e=>{if(alive)setError(String(e));});
  else setNotice('请在有声谱 Windows 应用中导入与保存曲谱。');
  return()=>{alive=false;coordinator.dispose();gate.dispose();layouts.dispose();player.dispose();flow.current=null;engine.current=null;scheduler.current=null;};
 },[]);
 function chooseFile(file:File|undefined){if(!file)return;setNotice('');setError('');engine.current?.pause();try{files.current.offer(file);void flow.current?.importFile();}catch(e){setError(e instanceof Error?e.message:String(e));}}
 async function closeScore(){setClosing(true);flow.current?.cancel();/* pending activation must finish restoring before close */
  await flow.current?.whenIdle();scheduler.current?.cancel();engine.current?.close();setDocument(null);setImporting(null);setError('');setNotice('');setClosing(false);
 }
 function requestLayout(request:ReaderLayoutRequest){requests.current.set(request.revision,request);setRequested(request);setLayoutError(null);scheduler.current?.request(request);}
 const readerDiagnostics=useMemo(()=>({layout:layout?{sessionId:layout.sessionId,revision:layout.revision,width:layout.width,height:layout.height,systems:layout.systems,beatsCount:layout.beats.length,fragmentsCount:layout.fragments.length}:null,pages:layout?paginateSystems(layout.systems,requests.current.get(layout.revision)?.height??600,layout.height):[],pageInfo,requestedRevision:requested?.revision??null,modelBarIndices:engine.current?.snapshot()?.prepared.score.masterBars.map(bar=>bar.index)??[]}),[layout,pageInfo,requested]);
 return <div className="practice-app" data-playing={state.playing}>
  <header className="practice-header"><a className="practice-brand" href="/practice.html"><span><AudioLines size={22}/></span><strong>有声谱</strong></a><span>留一点时间给吉他</span><div className="private-label">曲谱保存在这台电脑</div></header>
  <section className="import-tools" aria-label="导入曲谱">
   <label className={`action primary file-action ${busy?'disabled':''}`}><FolderOpen size={18}/>导入本地文件<input aria-label="导入本地曲谱文件" type="file" accept=".gp,.gp5,.gp3,.gp4,.gpx,.json" disabled={busy||!isTauri()} onChange={event=>{chooseFile(event.target.files?.[0]);event.target.value='';}}/></label>
   <form className="source-form" onSubmit={event=>{event.preventDefault();engine.current?.pause();setNotice('请在独立来源窗口正常打开目标曲谱；如需登录，请在该窗口完成。');void flow.current?.importYopu(url);}}><Link size={17}/><input aria-label="有谱么单首曲谱链接" value={url} onChange={event=>setUrl(event.target.value)} disabled={busy} placeholder="粘贴有谱么单首链接"/><button className="action quiet" disabled={busy||!isTauri()}>从有谱么导入</button></form>
  </section>
  <section className="library-tools"><BookOpen size={18}/><label htmlFor="local-scores">我的曲谱</label><select id="local-scores" aria-label="本机已保存曲谱" value={selected} onChange={event=>setSelected(event.target.value)} disabled={busy||!library.length}><option value="">选择已保存曲谱</option>{library.map(entry=><option key={entry.id} value={entry.id} disabled={entry.status==='unavailable'}>{entry.status==='available'?entry.document.title:`不可用 · ${entry.id.slice(0,11)} · ${entry.reason}`}</option>)}</select><button className="action quiet" disabled={busy||!selected} onClick={()=>{engine.current?.pause();setNotice('');void flow.current?.openSaved(selected);}}>打开曲谱</button><span className="library-total">{library.filter(entry=>entry.status==='available').length} 首可用</span></section>
  {(busy||error||notice)&&<section className={`import-status ${error?'has-error':''}`} role={error?'alert':'status'}>{busy&&<LoaderCircle className="spin" size={16}/>}<span>{error||notice||(importing?phases[importing.phase]:'')}</span>{busy&&<button className="action small" onClick={()=>flow.current?.cancel()}>取消导入</button>}</section>}
  <section className="practice-heading"><div><h1>{document?.title||'我的练习室'}</h1><p>{document?'吉他六线谱 · 原始曲谱已保存，可离线重开':'导入一首曲谱，开始今天的练习'}</p></div>{document&&<button className="action quiet" disabled={busy} onClick={()=>void closeScore()}><X size={16}/>关闭曲谱</button>}</section>
  <nav className="reading-tools" aria-label="曲谱阅读设置"><label>阅读方式<select aria-label="阅读方式" value={mode} onChange={event=>setMode(event.target.value as ReaderMode)}><option value="auto">自动单双页</option><option value="single">单页</option><option value="double">双页</option></select></label><label>谱面大小<select aria-label="谱面大小" value={scale} onChange={event=>setScale(Number(event.target.value))}>{[.75,1,1.25,1.5,2].map(value=><option key={value} value={value}>{value*100}%</option>)}</select></label><div className="page-controls"><button className="action quiet small" aria-label="上一页" disabled={!pageInfo.canPrevious||busy} onClick={()=>reader.current?.turn(-1)}>上一页</button><output aria-label="当前页码">{pageInfo.pageCount?`${pageInfo.visiblePages.map(page=>page+1).join('—')} / ${pageInfo.pageCount}`:'尚未打开'}</output><button className="action quiet small" aria-label="下一页" disabled={!pageInfo.canNext||busy} onClick={()=>reader.current?.turn(1)}>下一页</button></div></nav>
  {follow.mode==='freeReading'&&<div className="follow-notice" role="status"><span>已暂停跟随</span><button className="action quiet small" disabled={busy||pageInfo.preparing} onClick={()=>{dispatchFollow({type:'return',sessionId:state.sessionId});reader.current?.returnToPosition();}}>回到播放处</button></div>}
  {layoutError&&<div className="import-status has-error" role="alert"><span>{layoutError}</span><button className="action small" onClick={()=>{setLayoutError(null);reader.current?.retryLayout();}}>重新排版</button></div>}
  <main className="practice-score" aria-busy={busy}><ReaderView ref={reader} sessionId={state.sessionId??''} snapshot={layout} position={state.position} followMode={follow.mode} mode={mode} scale={scale} preparing={busy} layoutError={layoutError} onLayoutRequest={requestLayout} onHit={hit=>{if(hit.sessionId===state.sessionId&&hit.revision===layout?.revision&&!busy){dispatchFollow({type:'seek',sessionId:state.sessionId});engine.current?.seekBeat(hit.beatId);}}} onManualNavigation={()=>dispatchFollow({type:'manual',sessionId:state.sessionId})} onPageInfo={setPageInfo}/><div ref={host} className="practice-engine practice-engine-projected"/></main><div ref={measure} className="practice-measure"/>
  <footer className="practice-transport"><button className="action play" disabled={!state.ready||busy} onClick={()=>state.playing?engine.current?.pause():engine.current?.play()} aria-label={state.playing?'暂停':'播放'}>{state.playing?<Pause size={20}/>:<Play size={20}/>}<span>{state.playing?'暂停':'播放'}</span></button><label className="speed-control">速度<select aria-label="播放速度" value={state.speed} disabled={!state.ready||busy} onChange={event=>engine.current?.speed(Number(event.target.value))}>{[.5,.75,1,1.25,1.5,2].map(speed=><option key={speed} value={speed}>{speed*100}%</option>)}</select></label><div className="practice-progress"><input aria-label="播放进度" type="range" min="0" max={state.position?.duration||1} value={Math.min(state.position?.milliseconds||0,state.position?.duration||1)} disabled={!state.ready||busy} onInput={event=>{dispatchFollow({type:'seek',sessionId:state.sessionId});engine.current?.seekTime(Number(event.currentTarget.value));}}/><output><span>{clock(state.position?.milliseconds||0)}</span><span>{clock(state.position?.duration||0)}</span></output></div><div className="playback-position"><b>{state.playing?'正在播放':document?'已暂停':'等待曲谱'}</b><span>{state.position?`第 ${state.position.barIndex+1} 小节`:'准备好再出发'}</span></div></footer>
  <details className="practice-diagnostics"><summary>运行信息</summary><pre>{JSON.stringify({document,state,importing,followMode:follow.mode,library:library.map(entry=>({id:entry.id,status:entry.status})),reader:readerDiagnostics,layoutSessionId:layout?.sessionId??null},null,2)}</pre></details>
 </div>;
}
createRoot(window.document.getElementById('root')!).render(<PracticeApp/>);
