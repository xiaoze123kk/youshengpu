import React,{useEffect,useRef,useState,useMemo,useReducer} from 'react';
import {createRoot} from 'react-dom/client';
import {isTauri} from '@tauri-apps/api/core';
import {AudioLines,BookOpen,FolderOpen,Link,LoaderCircle,Play,Pause,X,SlidersHorizontal,Music2} from 'lucide-react';
import type {ImportState,ScoreDocument,LayoutSnapshot} from '../core/contracts';
import {ScoreRepository,type LibraryEntry} from '../storage/score-repository';
import {ImportCoordinator} from '../application/import-coordinator';
import {restoreDownloadedLibrary} from '../application/restore-downloaded-library';
import {LayoutReadiness} from '../application/layout-readiness';
import {readingFollow,initialReadingFollow} from '../application/reading-follow';
import {createBrowserStorageGateway} from '../platform/browser-storage';
import {createAtomicStorageGateway} from '../platform/atomic-storage';
import {createSourceGateway} from '../platform/source-import';
import {createFileGateway} from '../platform/file-gateway';
import {PracticeEngine,type EngineState,type EngineSnapshot} from '../engine/alphatab/practice-engine';
import {prepareScore,type PreparedScore} from '../engine/alphatab/prepare-score';
import {ReaderView,type ReaderViewHandle,type ReaderPageInfo} from '../reader/ReaderView';
import {SerialLayoutScheduler,type ReaderLayoutRequest,type ReaderMode} from '../reader/layout-scheduler';
import {paginateSystems} from '../reader/pagination';
import {ScoreScaleControl} from '../ui/ScoreScaleControl';
import './practice.css';

const phases:Record<ImportState['phase'],string>={reading:'正在读取曲谱',validating:'正在校验曲谱',saving:'正在保存到本机',rendering:'正在排好谱面',preparingAudio:'正在准备本地音色',ready:'已保存，可以开始练习',cancelled:'已取消',failed:'打开失败'};
const clock=(time:number)=>`${Math.floor(time/60000)}:${String(Math.floor(time/1000)%60).padStart(2,'0')}`;
function PracticeApp(){
 const host=useRef<HTMLDivElement>(null),measure=useRef<HTMLDivElement>(null);
 const engine=useRef<PracticeEngine|null>(null),flow=useRef<ImportCoordinator<PreparedScore,EngineSnapshot>|null>(null);
 const files=useRef(createFileGateway()),repository=useRef<ScoreRepository|null>(null);
 const reader=useRef<ReaderViewHandle>(null),scheduler=useRef<SerialLayoutScheduler|null>(null),requests=useRef(new Map<number,ReaderLayoutRequest>());
 const [layout,setLayout]=useState<LayoutSnapshot|null>(null),[layoutError,setLayoutError]=useState<string|null>(null),[requested,setRequested]=useState<ReaderLayoutRequest|null>(null);
 const [mode,setMode]=useState<ReaderMode>('single'),[scale,setScale]=useState(1),[scaleAdjusting,setScaleAdjusting]=useState(false),[pageInfo,setPageInfo]=useState<ReaderPageInfo>({pageCount:0,visiblePages:[],columns:1,canPrevious:false,canNext:false,preparing:false,notice:null});
 const [state,setState]=useState<EngineState>({sessionId:null,ready:false,playing:false,position:null,speed:1});
 const [follow,dispatchFollow]=useReducer(readingFollow,initialReadingFollow);
 const [importing,setImporting]=useState<ImportState|null>(null),[document,setDocument]=useState<ScoreDocument|null>(null);
 const [library,setLibrary]=useState<LibraryEntry[]>([]),[selected,setSelected]=useState(''),[url,setUrl]=useState('https://yopu.co/view/6PMV0bzp');
 const [panel,setPanel]=useState(true);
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
  const store=new ScoreRepository((isTauri()?createAtomicStorageGateway():createBrowserStorageGateway()),{parserVersion:'alphatab-1.9.0-yopu-1'});repository.current=store;
  const coordinator=new ImportCoordinator<PreparedScore,EngineSnapshot>({repository:store,files:files.current,sources:createSourceGateway({onNotice:message=>{if(alive)setNotice(message);}}),
   hooks:{prepare:async(bytes,name,metadata,signal)=>{if(signal.aborted)throw new Error('已取消');return prepareScore(bytes,name,metadata);},snapshot:()=>player.snapshot(),activate:(prepared,sessionId,signal,phase)=>{setMode('single');return withLayout(sessionId,signal,()=>player.activate(prepared,sessionId,signal,phase));},restore:(snapshot,signal)=>withLayout(snapshot.sessionId,signal,()=>player.restore(snapshot,signal)),cancel:()=>{gate.cancel();layouts.cancel();player.cancel();}},
   publish:change=>{if(!alive)return;setImporting(change);setError(change.error??'');if(change.phase==='ready'){setDocument(change.document??null);setSelected(change.document?.id??'');setNotice('');}if(['ready','failed','cancelled'].includes(change.phase))void refresh().catch(e=>setError(String(e)));},
  });flow.current=coordinator;
  const libraryController=new AbortController();
  void store.recover().then(async report=>{
   if(!alive)return;
   if(report.failedStaging.length)setNotice('部分未提交暂存文件未能清理，正式曲库仍可使用');
   if(!isTauri()){
    try{const restored=await restoreDownloadedLibrary(store,libraryController.signal);if(alive&&restored.failed.length)setNotice(`${restored.failed.length} 首已有曲谱未能恢复：${restored.failed.join('、')}`);}
    catch{if(alive)setNotice('已有下载目录暂不可用，已保存的曲库仍可打开。');}
   }
   if(alive)await refresh();
  }).catch(e=>{if(alive)setError(String(e));});

  return()=>{alive=false;libraryController.abort();coordinator.dispose();gate.dispose();layouts.dispose();player.dispose();flow.current=null;engine.current=null;scheduler.current=null;};
 },[]);
 function chooseFile(file:File|undefined){if(!file)return;setNotice('');setError('');engine.current?.pause();try{files.current.offer(file);void flow.current?.importFile();}catch(e){setError(e instanceof Error?e.message:String(e));}}
 async function closeScore(){setClosing(true);flow.current?.cancel();/* pending activation must finish restoring before close */
  await flow.current?.whenIdle();scheduler.current?.cancel();engine.current?.close();setDocument(null);setImporting(null);setError('');setNotice('');setClosing(false);
 }
 function requestLayout(request:ReaderLayoutRequest){requests.current.set(request.revision,request);setRequested(request);setLayoutError(null);scheduler.current?.request(request);}
 const readerDiagnostics=useMemo(()=>({layout:layout?{sessionId:layout.sessionId,revision:layout.revision,width:layout.width,height:layout.height,systems:layout.systems,beatsCount:layout.beats.length,fragmentsCount:layout.fragments.length}:null,pages:layout?paginateSystems(layout.systems,requests.current.get(layout.revision)?.height??600,layout.height,pageInfo.columns):[],pageInfo,requestedRevision:requested?.revision??null,modelBarIndices:engine.current?.snapshot()?.prepared.score.masterBars.map(bar=>bar.index)??[]}),[layout,pageInfo,requested]);
 return <div className="practice-app" data-playing={state.playing}>
  <nav className="practice-rail" aria-label="主导航"><a className="rail-brand" href="/" aria-label="有声谱首页"><AudioLines size={25}/></a><button className="rail-button" aria-label="我的曲谱" aria-pressed={panel} onClick={()=>setPanel(value=>!value)}><BookOpen size={21}/><span>曲库</span></button><button className="rail-button" aria-label="阅读设置" onClick={()=>{setPanel(true);window.document.getElementById('reading-settings')?.scrollIntoView({block:'nearest'});}}><SlidersHorizontal size={21}/><span>设置</span></button><span className="rail-caption">有声谱</span></nav>
  <div className="practice-workspace" data-panel-open={panel}><div className="score-column">
  <header className={`practice-header ${document?'is-reading':''}`}><div className="practice-title">{document?<h1>{document.title}</h1>:<><a className="practice-brand" href="/">有声谱</a><span>吉他练习室</span></>}<div className="compact-playback" role="group" aria-label="播放控制"><output aria-label="播放时间">{clock(state.position?.milliseconds||0)} / {clock(state.position?.duration||0)}</output><button className="action play" disabled={!state.ready||busy} onClick={()=>state.playing?engine.current?.pause():engine.current?.play()} aria-label={state.playing?'暂停':'播放'} title={state.playing?'暂停':'播放'}>{state.playing?<Pause size={17} fill="currentColor"/>:<Play size={17} fill="currentColor"/>}</button></div></div><div className="score-actions">{document&&<><div className="reading-mode-buttons" role="group" aria-label="阅读方式快捷切换"><button className="action small" aria-pressed={mode==='single'||mode==='auto'&&pageInfo.columns===1} disabled={busy} onClick={()=>setMode('single')}>单页</button><button className="action small" aria-pressed={mode==='double'||mode==='auto'&&pageInfo.columns===2} disabled={busy} onClick={()=>setMode('double')}>双页</button></div>{follow.mode==='freeReading'&&<div className="follow-control" role="status"><span>已暂停跟随</span><button className="action quiet small" disabled={busy||pageInfo.preparing} onClick={()=>{dispatchFollow({type:'return',sessionId:state.sessionId});reader.current?.returnToPosition();}}>回到播放处</button></div>}</>}<button className="action quiet small" aria-expanded={panel} aria-label={panel?'收起侧栏':'曲库与设置'} title={panel?'收起侧栏':'曲库与设置'} onClick={()=>setPanel(value=>!value)}><BookOpen size={16}/><span className="header-action-label">{panel?'收起侧栏':'曲库与设置'}</span></button>{document&&<button className="action quiet small close-score" aria-label="关闭曲谱" title="关闭曲谱" disabled={busy} onClick={()=>void closeScore()}><X size={17}/></button>}</div></header>
  {(busy||error||notice)&&<section className={`import-status ${error?'has-error':''}`} role={error?'alert':'status'}>{busy&&<LoaderCircle className="spin" size={16}/>}<span>{error||notice||(importing?phases[importing.phase]:'')}</span>{busy&&<button className="action small" onClick={()=>flow.current?.cancel()}>取消导入</button>}</section>}
  {layoutError&&<div className="import-status has-error" role="alert"><span>{layoutError}</span><button className="action small" onClick={()=>{setLayoutError(null);reader.current?.retryLayout();}}>重新排版</button></div>}
  <main className="practice-score" aria-busy={busy}><ReaderView ref={reader} continuous sessionId={state.sessionId??''} snapshot={layout} position={state.position} followMode={follow.mode} mode={mode} scale={scale} scaleAdjusting={scaleAdjusting} preparing={busy} layoutError={layoutError} onLayoutRequest={requestLayout} onHit={hit=>{if(hit.sessionId===state.sessionId&&hit.revision===layout?.revision&&!busy){dispatchFollow({type:'seek',sessionId:state.sessionId});engine.current?.seekBeat(hit.beatId);}}} onManualNavigation={()=>dispatchFollow({type:'manual',sessionId:state.sessionId})} onPageInfo={setPageInfo}/>{!state.sessionId&&!busy&&<div className="practice-welcome"><span className="welcome-icon"><Music2 size={38} strokeWidth={1.2}/></span><h2>谱在眼前，音乐在指间</h2><p>打开 Guitar Pro 或有谱么曲谱文件<br/>看清每个和弦，按自己的速度练习。</p><button className="action primary" onClick={()=>window.document.querySelector<HTMLInputElement>('.file-action input')?.click()}><FolderOpen size={17}/>打开本地曲谱</button><span className="welcome-formats">GP · GP3 / 4 / 5 · GPX · 有谱么 JSON</span></div>}<div ref={host} className="practice-engine practice-engine-projected"/></main><div ref={measure} className="practice-measure"/>

  </div><aside className="practice-sidebar" aria-label="曲库与阅读设置" tabIndex={0} hidden={!panel}>
   <section className="sidebar-intro"><span className="sidebar-mark"><AudioLines size={22}/></span><div><h2>我的曲库</h2><p>{isTauri()?'曲谱保存在这台电脑':'本地 SQLite 曲库'}</p></div></section>
   <section className="sidebar-section"><h2><FolderOpen size={16}/>添加曲谱</h2>  <section className="import-tools" aria-label="导入曲谱">
   <label className={`action primary file-action ${busy?'disabled':''}`}><FolderOpen size={18}/>导入本地文件<input aria-label="导入本地曲谱文件" type="file" accept=".gp,.gp5,.gp3,.gp4,.gpx,.json" disabled={busy} onChange={event=>{chooseFile(event.target.files?.[0]);event.target.value='';}}/></label>
   <form className="source-form" onSubmit={event=>{event.preventDefault();engine.current?.pause();setNotice('请在独立来源窗口正常打开目标曲谱；如需登录，请在该窗口完成。');void flow.current?.importYopu(url);}}><Link size={17}/><input aria-label="有谱么单首曲谱链接" value={url} onChange={event=>setUrl(event.target.value)} disabled={busy} placeholder="粘贴有谱么单首链接"/><button className="action quiet" disabled={busy||!isTauri()}>从有谱么导入</button></form>
  </section>
<p className="sidebar-hint">{isTauri()?'粘贴有谱么链接，或选择本地曲谱。':'Web 端可导入本地文件。有谱么链接抓取暂需桌面端，已下载的 JSON 文件可直接导入。'}</p></section>
   <section className="sidebar-section"><h2><BookOpen size={16}/>已保存</h2>  <section className="library-tools"><BookOpen size={18}/><label htmlFor="local-scores">我的曲谱</label><select id="local-scores" aria-label="本机已保存曲谱" value={selected} onChange={event=>setSelected(event.target.value)} disabled={busy||!library.length}><option value="">选择已保存曲谱</option>{library.map(entry=><option key={entry.id} value={entry.id} disabled={entry.status==='unavailable'}>{entry.status==='available'?entry.document.title:`不可用 · ${entry.id.slice(0,11)} · ${entry.reason}`}</option>)}</select><button className="action quiet" disabled={busy||!selected} onClick={()=>{engine.current?.pause();setNotice('');void flow.current?.openSaved(selected);}}>打开曲谱</button><span className="library-total">{library.filter(entry=>entry.status==='available').length} 首可用</span></section>
</section>
   <section className="sidebar-section"><h2><Music2 size={16}/>播放设置</h2><div className="playback-settings"><label className="speed-control">速度<select aria-label="播放速度" value={state.speed} disabled={!state.ready||busy} onChange={event=>engine.current?.speed(Number(event.target.value))}>{[.5,.75,1,1.25,1.5,2].map(speed=><option key={speed} value={speed}>{speed*100}%</option>)}</select></label><div className="practice-progress"><input aria-label="播放进度" type="range" min="0" max={state.position?.duration||1} value={Math.min(state.position?.milliseconds||0,state.position?.duration||1)} disabled={!state.ready||busy} onInput={event=>{dispatchFollow({type:'seek',sessionId:state.sessionId});engine.current?.seekTime(Number(event.currentTarget.value));}}/><output><span>{clock(state.position?.milliseconds||0)}</span><span>{clock(state.position?.duration||0)}</span></output></div><div className="playback-position"><b>{state.playing?'正在播放':document?'已暂停':'等待曲谱'}</b><span>{state.position?`第 ${state.position.barIndex+1} 小节`:'尚未播放'}</span></div></div></section>
   <section className="sidebar-section" id="reading-settings"><h2><SlidersHorizontal size={16}/>阅读设置</h2>  <nav className="reading-tools" aria-label="曲谱阅读设置"><label>阅读方式<select aria-label="阅读方式" value={mode} onChange={event=>setMode(event.target.value as ReaderMode)}><option value="auto">自动单双页</option><option value="single">单页</option><option value="double">双页</option></select></label><ScoreScaleControl value={scale} disabled={busy} onChange={setScale} onAdjustingChange={setScaleAdjusting}/><div className="page-controls"><button className="action quiet small" aria-label="上一页" disabled={!pageInfo.canPrevious||busy} onClick={()=>reader.current?.turn(-1)}>上一页</button><output aria-label="当前页码">{pageInfo.pageCount?`${pageInfo.visiblePages.map(page=>page+1).join('—')} / ${pageInfo.pageCount}`:'尚未打开'}</output><button className="action quiet small" aria-label="下一页" disabled={!pageInfo.canNext||busy} onClick={()=>reader.current?.turn(1)}>下一页</button></div></nav>
</section>
   <p className="sidebar-footnote">{isTauri()?'保留原始曲谱，随时继续练习。':'曲谱存入此浏览器的 SQLite 数据库。清除网站数据会删除曲库，请保留原始文件。'}</p>
  <details className="practice-diagnostics"><summary>运行信息</summary><pre>{JSON.stringify({document,state,importing,followMode:follow.mode,library:library.map(entry=>({id:entry.id,status:entry.status})),reader:readerDiagnostics,layoutSessionId:layout?.sessionId??null},null,2)}</pre></details>
  </aside></div>
 </div>;
}
createRoot(window.document.getElementById('root')!).render(<PracticeApp/>);
