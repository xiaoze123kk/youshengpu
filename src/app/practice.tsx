import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {isTauri} from '@tauri-apps/api/core';
import {AudioLines,BookOpen,FolderOpen,Link,LoaderCircle,Play,Pause,X} from 'lucide-react';
import type {ImportState,ScoreDocument} from '../core/contracts';
import {ScoreRepository,type LibraryEntry} from '../storage/score-repository';
import {ImportCoordinator} from '../application/import-coordinator';
import {createAtomicStorageGateway} from '../platform/atomic-storage';
import {createSourceGateway} from '../platform/source-import';
import {createFileGateway} from '../platform/file-gateway';
import {PracticeEngine,type EngineState,type EngineSnapshot} from '../engine/alphatab/practice-engine';
import {prepareScore,type PreparedScore} from '../engine/alphatab/prepare-score';
import './practice.css';

const phases:Record<ImportState['phase'],string>={reading:'正在读取曲谱',validating:'正在校验曲谱',saving:'正在保存到本机',rendering:'正在排好谱面',preparingAudio:'正在准备本地音色',ready:'已保存，可以开始练习',cancelled:'已取消',failed:'打开失败'};
const clock=(time:number)=>`${Math.floor(time/60000)}:${String(Math.floor(time/1000)%60).padStart(2,'0')}`;
function PracticeApp(){
 const host=useRef<HTMLDivElement>(null),measure=useRef<HTMLDivElement>(null);
 const engine=useRef<PracticeEngine|null>(null),flow=useRef<ImportCoordinator<PreparedScore,EngineSnapshot>|null>(null);
 const files=useRef(createFileGateway()),repository=useRef<ScoreRepository|null>(null);
 const [state,setState]=useState<EngineState>({sessionId:null,ready:false,playing:false,position:null,speed:1});
 const [importing,setImporting]=useState<ImportState|null>(null),[document,setDocument]=useState<ScoreDocument|null>(null);
 const [library,setLibrary]=useState<LibraryEntry[]>([]),[selected,setSelected]=useState(''),[url,setUrl]=useState('https://yopu.co/view/6PMV0bzp');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[closing,setClosing]=useState(false);
 const busy=closing||Boolean(importing&&!['ready','failed','cancelled'].includes(importing.phase));
 const refresh=async()=>{if(repository.current){const entries=await repository.current.list();setLibrary(entries);setSelected(current=>entries.some(entry=>entry.id===current)?current:entries.find(entry=>entry.status==='available')?.id??'');}};
 useEffect(()=>{
  let alive=true;
  const player=new PracticeEngine(host.current!,measure.current!,value=>{if(alive)setState(value);},()=>{},message=>{if(alive)setError(message);});engine.current=player;
  const store=new ScoreRepository(createAtomicStorageGateway(),{parserVersion:'alphatab-1.9.0-yopu-1'});repository.current=store;
  const coordinator=new ImportCoordinator<PreparedScore,EngineSnapshot>({repository:store,files:files.current,sources:createSourceGateway({onNotice:message=>{if(alive)setNotice(message);}}),
   hooks:{prepare:async(bytes,name,metadata,signal)=>{if(signal.aborted)throw new Error('已取消');return prepareScore(bytes,name,metadata);},snapshot:()=>player.snapshot(),activate:(...args)=>player.activate(...args),restore:(...args)=>player.restore(...args),cancel:()=>player.cancel()},
   publish:change=>{if(!alive)return;setImporting(change);setError(change.error??'');if(change.phase==='ready')setDocument(change.document??null);if(['ready','failed','cancelled'].includes(change.phase))void refresh().catch(e=>setError(String(e)));},
  });flow.current=coordinator;
  if(isTauri())void store.recover().then(report=>{if(alive){if(report.failedStaging.length)setNotice('部分未提交暂存文件未能清理，正式曲库仍可使用');return refresh();}}).catch(e=>{if(alive)setError(String(e));});
  else setNotice('请在有声谱 Windows 应用中导入与保存曲谱。');
  return()=>{alive=false;coordinator.dispose();player.dispose();flow.current=null;engine.current=null;};
 },[]);
 function chooseFile(file:File|undefined){if(!file)return;setNotice('');setError('');engine.current?.pause();try{files.current.offer(file);void flow.current?.importFile();}catch(e){setError(e instanceof Error?e.message:String(e));}}
 async function closeScore(){setClosing(true);flow.current?.cancel();/* pending activation must finish restoring before close */
  await flow.current?.whenIdle();engine.current?.close();setDocument(null);setImporting(null);setClosing(false);
 }
 return <div className="practice-app" data-playing={state.playing}>
  <header className="practice-header"><a className="practice-brand" href="/practice.html"><span><AudioLines size={22}/></span><strong>有声谱</strong></a><span>留一点时间给吉他</span><div className="private-label">曲谱保存在这台电脑</div></header>
  <section className="import-tools" aria-label="导入曲谱">
   <label className={`action primary file-action ${busy?'disabled':''}`}><FolderOpen size={18}/>导入本地文件<input aria-label="导入本地曲谱文件" type="file" accept=".gp,.gp5,.gp3,.gp4,.gpx,.json" disabled={busy||!isTauri()} onChange={event=>{chooseFile(event.target.files?.[0]);event.target.value='';}}/></label>
   <form className="source-form" onSubmit={event=>{event.preventDefault();engine.current?.pause();setNotice('请在独立来源窗口正常打开目标曲谱；如需登录，请在该窗口完成。');void flow.current?.importYopu(url);}}><Link size={17}/><input aria-label="有谱么单首曲谱链接" value={url} onChange={event=>setUrl(event.target.value)} disabled={busy} placeholder="粘贴有谱么单首链接"/><button className="action quiet" disabled={busy||!isTauri()}>从有谱么导入</button></form>
  </section>
  <section className="library-tools"><BookOpen size={18}/><label htmlFor="local-scores">我的曲谱</label><select id="local-scores" aria-label="本机已保存曲谱" value={selected} onChange={event=>setSelected(event.target.value)} disabled={busy||!library.length}><option value="">选择已保存曲谱</option>{library.map(entry=><option key={entry.id} value={entry.id} disabled={entry.status==='unavailable'}>{entry.status==='available'?entry.document.title:`不可用 · ${entry.id.slice(0,11)} · ${entry.reason}`}</option>)}</select><button className="action quiet" disabled={busy||!selected} onClick={()=>{engine.current?.pause();setNotice('');void flow.current?.openSaved(selected);}}>打开曲谱</button><span className="library-total">{library.filter(entry=>entry.status==='available').length} 首可用</span></section>
  {(busy||error||notice||importing?.phase==='ready')&&<section className={`import-status ${error?'has-error':''}`} role={error?'alert':'status'}>{busy&&<LoaderCircle className="spin" size={16}/>}<span>{error||notice||(importing?phases[importing.phase]:'')}</span>{busy&&<button className="action small" onClick={()=>flow.current?.cancel()}>取消导入</button>}</section>}
  <section className="practice-heading"><div><h1>{document?.title||'我的练习室'}</h1><p>{document?'吉他六线谱 · 原始曲谱已保存，可离线重开':'导入一首曲谱，开始今天的练习'}</p></div>{document&&<button className="action quiet" disabled={busy} onClick={()=>void closeScore()}><X size={16}/>关闭曲谱</button>}</section>
  <main className="practice-score" aria-busy={busy}>{!document&&!state.sessionId&&<div className="practice-empty"><BookOpen size={42} strokeWidth={1.1}/><h2>让每一个音符，都跟得上</h2><p>支持已验证的 GP5、GP 文件与有谱么数据包。</p><p>有谱么在线导入会打开独立来源窗口。</p></div>}<div ref={host} className="practice-engine"/></main><div ref={measure} className="practice-measure"/>
  <footer className="practice-transport"><button className="action play" disabled={!state.ready||busy} onClick={()=>state.playing?engine.current?.pause():engine.current?.play()} aria-label={state.playing?'暂停':'播放'}>{state.playing?<Pause size={20}/>:<Play size={20}/>}<span>{state.playing?'暂停':'播放'}</span></button><label className="speed-control">速度<select aria-label="播放速度" value={state.speed} disabled={!state.ready||busy} onChange={event=>engine.current?.speed(Number(event.target.value))}>{[.5,.75,1,1.25,1.5,2].map(speed=><option key={speed} value={speed}>{speed*100}%</option>)}</select></label><div className="practice-progress"><input aria-label="播放进度" type="range" min="0" max={state.position?.duration||1} value={Math.min(state.position?.milliseconds||0,state.position?.duration||1)} disabled={!state.ready||busy} onInput={event=>engine.current?.seekTime(Number(event.currentTarget.value))}/><output><span>{clock(state.position?.milliseconds||0)}</span><span>{clock(state.position?.duration||0)}</span></output></div><div className="playback-position"><b>{state.playing?'正在播放':document?'已暂停':'等待曲谱'}</b><span>{state.position?`第 ${state.position.barIndex+1} 小节`:'准备好再出发'}</span></div></footer>
  <details className="practice-diagnostics"><summary>运行信息</summary><pre>{JSON.stringify({document,state,importing,library:library.map(entry=>({id:entry.id,status:entry.status}))},null,2)}</pre></details>
 </div>;
}
createRoot(window.document.getElementById('root')!).render(<PracticeApp/>);
