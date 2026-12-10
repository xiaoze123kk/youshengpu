import React, {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AlphaTabProbe,type ProbeState} from '../engine/alphatab/probe';
import type {ScoreSummary} from '../engine/alphatab/inspect';
import {pickScore} from '../platform/pick-score';
import type {PickedScore} from '../platform/pick-score';
import {listLocalScores,readLocalScore,readBundledScore,type LocalScoreEntry} from '../platform/local-library';
import {ScoreOpening} from '../application/score-opening';
import {AudioLines,BookOpen,ChevronDown,FolderOpen,Music2,ArrowUpRight,LoaderCircle} from 'lucide-react';
import {AnimatedButton} from '../ui/components/animated-button';
import './verification.css';

function time(milliseconds:number){const seconds=Math.max(0,Math.floor(milliseconds/1000));return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;}

function Verification() {
  const host=useRef<HTMLDivElement>(null);
  const reader=useRef<HTMLElement>(null);
  const arrived=useRef<ScoreSummary|null>(null);
  const engine=useRef<AlphaTabProbe|null>(null);
  const opening=useRef<ScoreOpening<PickedScore,ScoreSummary>|null>(null);
  const [score,setScore]=useState<ScoreSummary|null>(null);
  const [state,setState]=useState<ProbeState>({ready:false,playing:false,milliseconds:0,duration:0,tick:0,systems:0});
  const [error,setError]=useState('');
  const [speed,setSpeed]=useState('1');
  const [loading,setLoading]=useState(false);
  const [library,setLibrary]=useState<LocalScoreEntry[]>([]);
  const [selected,setSelected]=useState('');
  const [catalogError,setCatalogError]=useState('');
  useEffect(()=>{
    const probe=new AlphaTabProbe(host.current!,setState,setError);engine.current=probe;
    const session=new ScoreOpening<PickedScore,ScoreSummary>(file=>probe.load(file.bytes,file.name),change=>{
      setLoading(change.loading);setError(change.error||'');if(change.result)setScore(change.result);
    });opening.current=session;
    const controller=new AbortController();
    listLocalScores(controller.signal).then(entries=>{if(!controller.signal.aborted){setLibrary(entries);setSelected(entries.find(e=>e.id==='6PMV0bzp')?.id||entries[0]?.id||'');}}).catch(e=>{if(!controller.signal.aborted)setCatalogError(e instanceof Error?e.message:'曲谱目录读取失败');});
    const onHidden=()=>{if(document.hidden)probe.pause();};document.addEventListener('visibilitychange',onHidden);
    return()=>{controller.abort();session.dispose();opening.current=null;document.removeEventListener('visibilitychange',onHidden);probe.dispose();engine.current=null;};
  },[]);
  useEffect(()=>{
    if(!score||!state.systems||arrived.current===score)return;
    arrived.current=score;
    const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
    if(preference.matches||!reader.current)return;
    const animation=reader.current.animate([{opacity:.4,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}],{duration:460,easing:'cubic-bezier(.22,1,.36,1)'});
    const reduce=()=>{if(preference.matches)animation.finish();};preference.addEventListener('change',reduce);
    return()=>{preference.removeEventListener('change',reduce);animation.cancel();};
  },[score,state.systems]);
  function openScore(){engine.current?.pause();void opening.current?.open(()=>pickScore());}
  function sample(){engine.current?.pause();void opening.current?.open(signal=>readBundledScore('/samples/afternoon.gp','afternoon.gp',signal));}
  function openDownloaded(){engine.current?.pause();void opening.current?.open(signal=>readLocalScore(selected,signal));}
  const preparing=loading||Boolean(score&&!state.systems);
  return <div className="verification-app" data-playing={state.playing}>
    <header className="reader-header"><div className="reader-brand"><span className="brand-mark"><AudioLines size={21} aria-hidden="true"/></span><strong>有声谱</strong></div><span className="library-count">本机曲谱 <b>{library.length}</b> 首</span><a className="prototype-link" href="/">双页界面原型<ArrowUpRight size={14} aria-hidden="true"/></a></header>
    <div className="verification-tools">
      <label className="library-select"><BookOpen size={18} aria-hidden="true"/><span className="select-caption">已下载曲谱</span><span className="select-shell"><select aria-label="已下载曲谱" value={selected} onChange={e=>setSelected(e.target.value)} disabled={!library.length||loading}>{!library.length&&<option value="">暂无本机曲谱</option>}{library.map(entry=><option key={entry.id} value={entry.id}>{entry.title}</option>)}</select><ChevronDown size={16} aria-hidden="true"/></span></label>
      <AnimatedButton className="reader-button-primary" onClick={openDownloaded} disabled={!selected||loading}>{loading?<LoaderCircle className="loading-icon" size={17} aria-hidden="true"/>:<BookOpen size={17} aria-hidden="true"/>}<span>打开所选曲谱</span></AnimatedButton>
      <div className="file-actions"><AnimatedButton className="reader-button-quiet" onClick={openScore} disabled={loading}><FolderOpen size={18} aria-hidden="true"/><span>打开本地文件</span></AnimatedButton><AnimatedButton className="reader-button-quiet" onClick={sample} disabled={loading}><Music2 size={18} aria-hidden="true"/><span>原创验证曲</span></AnimatedButton></div>
    </div>
    <div className="score-heading"><div className="score-identity"><h1>{score?.title||'我的曲谱'}</h1><div className="score-meta">{loading?<span role="status">正在读取曲谱…</span>:score?<><span>{score.barCount} 小节</span><span>{score.tempo} BPM</span><span>吉他六线谱</span></>:<span>{catalogError||'选择曲谱，留一点时间给吉他。'}</span>}</div></div><p className="verification-scope"><b>X</b> 按当前和弦指法<span className="legend-divider"/><b>0–9</b> 其他品格</p></div>
    {error&&<div className="verification-error" role="alert">{error}</div>}
    <main ref={reader} className="verification-reader" data-empty={!score} data-preparing={preparing} aria-busy={preparing}>
      {preparing&&<div className="score-loading" role="status"><LoaderCircle className="loading-icon" size={17} aria-hidden="true"/>正在排好谱面</div>}
      {!score&&<div className="empty-reader"><BookOpen size={34} strokeWidth={1.2} aria-hidden="true"/><p>打开一首曲谱，开始练习</p><span>上方选择已下载曲谱，或打开本地文件</span></div>}
      <div ref={host} className="engine-host"/>
    </main>
    <footer className="reader-transport">
      <AnimatedButton className="reader-button-play" aria-label={state.playing?'暂停':'播放'} aria-pressed={state.playing} onClick={()=>engine.current?.togglePlay()} disabled={!score||!state.ready||loading}><span className="play-glyph" data-playing={state.playing} aria-hidden="true"><svg viewBox="0 0 24 24"><path className="glyph-play" d="M8 5.5a1 1 0 0 1 1.5-.86l10 6.5a1 1 0 0 1 0 1.72l-10 6.5A1 1 0 0 1 8 18.5Z"/><g className="glyph-pause"><rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/></g></svg></span><span key={String(state.playing)} className="play-label">{state.playing?'暂停':'播放'}</span></AnimatedButton>
      <label className="speed-control"><span>速度</span><span className="select-shell"><select aria-label="播放速度" value={speed} disabled={!score||loading} onChange={e=>{setSpeed(e.target.value);engine.current?.speed(Number(e.target.value));}}>{[.5,.75,1,1.25,1.5].map(v=><option key={v} value={v}>{v*100}%</option>)}</select><ChevronDown size={14} aria-hidden="true"/></span></label>
      <div className="transport-seek"><input aria-label="播放进度" type="range" disabled={!score||!state.ready||loading} min="0" max={Math.max(state.duration,1)} value={Math.min(state.milliseconds,state.duration)} style={{'--played':`${state.duration?Math.min(100,state.milliseconds/state.duration*100):0}%`} as React.CSSProperties} onInput={e=>engine.current?.seek(Number(e.currentTarget.value))}/><output aria-live="off"><span>{time(state.milliseconds)}</span><span>{time(state.duration)}</span></output></div>
      <div className="transport-position"><span className="transport-state"><i/>{state.playing?'正在播放':score?'已暂停':'等待曲谱'}</span><span>{state.bar?`第 ${state.bar} 小节`:'准备好再出发'}</span></div>
    </footer>
    <details className="reader-diagnostics"><summary>验证信息</summary><p>当前播放首个六弦吉他轨。正式双页、导入保存与原生设备验收仍在开发中。</p><pre>{JSON.stringify({engine:'alphaTab 1.9.0',score,...state},null,2)}</pre></details>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Verification/>);
