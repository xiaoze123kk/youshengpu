import React,{useEffect,useRef,useState,useMemo} from 'react';
import {Download,Search,LoaderCircle} from 'lucide-react';
import {filterLibrary,type LibraryScore} from '../core/library';
import type {ExportFormat,ExportProgress} from '../application/score-export';
import {exportPagination} from '../core/export-pagination';

export interface ExportViewProps {
 active:boolean;busy:boolean;loading:boolean;scores:LibraryScore[];
 onBusyChange(busy:boolean):void;
 onExport(ids:string[],format:ExportFormat,signal:AbortSignal,onProgress:(progress:ExportProgress)=>void):Promise<void>;
}
export function ExportView(p:ExportViewProps){
 const [query,setQuery]=useState(''),[selected,setSelected]=useState<Set<string>>(new Set()),[format,setFormat]=useState<ExportFormat>('original');
 const [page,setPage]=useState(1),[pageSize,setPageSize]=useState(10),[jump,setJump]=useState('1');
 const list=useRef<HTMLUListElement>(null);
 const [running,setRunning]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(false),[progress,setProgress]=useState<ExportProgress|null>(null);
 const controller=useRef<AbortController|null>(null),busyCallback=useRef(p.onBusyChange);busyCallback.current=p.onBusyChange;
 useEffect(()=>{if(!p.active)controller.current?.abort();},[p.active]);
 useEffect(()=>()=>{controller.current?.abort();controller.current=null;busyCallback.current(false);},[]);
 const available=useMemo(()=>p.scores.filter(score=>score.status==='available'),[p.scores]),matches=useMemo(()=>filterLibrary(p.scores,query),[p.scores,query]),blocked=p.busy||p.loading||running;
 const pagination=exportPagination(matches.length,page,pageSize),visible=matches.slice(pagination.start,pagination.end);
 useEffect(()=>{setPage(pagination.page);setJump(String(pagination.page));},[pagination.page]);
 function changePage(value:number){const next=exportPagination(matches.length,value,pageSize).page;setPage(next);setJump(String(next));list.current?.scrollIntoView?.({block:'start'});}
 const ids=available.filter(score=>selected.has(score.id)).map(score=>score.id);
 async function start(ids:string[]){
  if(blocked||controller.current||!ids.length)return;
  const task=new AbortController();controller.current=task;setRunning(true);p.onBusyChange(true);setMessage('');setError(false);setProgress(null);
  try{await p.onExport(ids,format,task.signal,value=>{if(controller.current===task&&!task.signal.aborted)setProgress(value);});if(controller.current===task&&!task.signal.aborted)setMessage('文件已生成，已发起下载');}
  catch(error){if(controller.current===task&&!task.signal.aborted){setError(true);setMessage(error instanceof Error?error.message:'导出失败，请重试');}}
  finally{if(controller.current===task){controller.current=null;setRunning(false);setProgress(null);p.onBusyChange(false);if(task.signal.aborted){setError(false);setMessage('导出已取消');}}}
 }
 return <section className="export-section" aria-label="导出曲谱">
  <div className="export-heading"><div><h2><Download size={22}/>导出曲谱</h2><p>保存原始曲谱，或导出适合打印的 PDF。</p></div><span>{available.length} 首可导出</span></div>
  <fieldset className="export-formats" disabled={blocked}><legend>导出格式</legend><label><input type="radio" name="export-format" checked={format==='original'} onChange={()=>setFormat('original')}/><span><strong>原始曲谱文件</strong><small>保留可播放数据，多首打包 ZIP</small></span></label><label><input type="radio" name="export-format" aria-label="PDF" checked={format==='pdf'} onChange={()=>setFormat('pdf')}/><span><strong>PDF</strong><small>A4 竖版，整首分页，多首打包 ZIP</small></span></label></fieldset>
  <div className="export-search"><Search size={18}/><input type="search" aria-label="搜索要导出的曲名或歌手" placeholder="搜索曲名或歌手" value={query} disabled={blocked} onChange={e=>{setQuery(e.target.value);setPage(1);setJump('1');}}/></div>
  <div className="export-selection"><span>{query?`${matches.length} 首匹配，`:`共 ${matches.length} 首，`}已选 {ids.length} 首</span><button className="action quiet small" disabled={blocked||!visible.some(s=>s.status==='available')} onClick={()=>setSelected(old=>new Set([...old,...visible.filter(s=>s.status==='available').map(s=>s.id)]))}>全选本页</button><button className="action quiet small" disabled={blocked||!matches.some(s=>s.status==='available')} onClick={()=>setSelected(old=>new Set([...old,...matches.filter(s=>s.status==='available').map(s=>s.id)]))}>全选搜索结果</button><button className="action quiet small" disabled={blocked||!selected.size} onClick={()=>setSelected(new Set())}>清空选择</button></div>
  <ul ref={list} className="export-list">{!p.loading&&visible.map(score=><li key={score.id}><label><input type="checkbox" aria-label={`选择导出：${score.title}`} checked={selected.has(score.id)&&score.status==='available'} disabled={blocked||score.status!=='available'} onChange={e=>setSelected(old=>{const next=new Set(old);if(e.target.checked)next.add(score.id);else next.delete(score.id);return next;})}/><span className="export-score"><strong>{score.title}</strong><small>{score.status==='unavailable'?`不可用：${score.reason??'请重新导入'}`:score.artist||'未提供歌手'}</small></span><span className="export-kind">{score.status==='unavailable'?'不可用':score.format==='yopu'?'有谱么 JSON':'Guitar Pro'}</span></label></li>)}</ul>
  {(p.loading||!matches.length)&&<p className="export-empty">{p.loading?'正在读取本地曲谱…':query?'没有找到匹配的曲谱':'还没有可导出的曲谱'}</p>}
  {!p.loading&&matches.length>0&&<nav className="export-pagination" aria-label="导出曲谱分页">
   <span className="export-page-range">第 {pagination.start+1}–{pagination.end} 首，共 {matches.length} 首</span>
   <label className="export-page-size">每页<select aria-label="每页曲谱数量" value={pageSize} disabled={blocked} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);setJump('1');}}>{[10,20,50].map(size=><option key={size} value={size}>{size} 首</option>)}</select></label>
   <div className="export-page-buttons"><button className="action quiet small" disabled={blocked||pagination.page===1} onClick={()=>changePage(1)}>首页</button><button className="action small" disabled={blocked||pagination.page===1} onClick={()=>changePage(pagination.page-1)}>上一页</button><span aria-live="polite">第 {pagination.page} / {pagination.pages} 页</span><button className="action small" disabled={blocked||pagination.page===pagination.pages} onClick={()=>changePage(pagination.page+1)}>下一页</button><button className="action quiet small" disabled={blocked||pagination.page===pagination.pages} onClick={()=>changePage(pagination.pages)}>末页</button></div>
   <form className="export-page-jump" noValidate onSubmit={e=>{e.preventDefault();if(blocked)return;const value=Number(jump);if(Number.isInteger(value))changePage(value);else setJump(String(pagination.page));}}><label>跳至<input type="number" inputMode="numeric" aria-label="导出列表页码" min={1} max={pagination.pages} step={1} value={jump} disabled={blocked} onChange={e=>setJump(e.target.value)}/></label><button className="action small" disabled={blocked}>跳转</button></form>
  </nav>}
  {p.scores.length>available.length&&<p className="export-note">{p.scores.length-available.length} 首不可用曲谱无法导出</p>}
  <div className="export-actions"><button className="action primary" disabled={blocked||!ids.length} onClick={()=>void start(ids)}><Download size={17}/>导出所选（{ids.length} 首）</button><button className="action" disabled={blocked||!available.length} onClick={()=>void start(available.map(s=>s.id))}>导出全部（{available.length} 首）</button></div>
  {(running||message)&&<div className={`export-feedback ${error?'has-error':''}`} role={error?'alert':'status'}>{running?<><LoaderCircle size={17} className="spin"/><span>{progress?`正在导出 ${progress.completed} / ${progress.total} 首：《${progress.title}》`:'正在准备导出…'}</span><button className="action small" onClick={()=>controller.current?.abort()}>取消导出</button></>:<span>{message}</span>}</div>}
 </section>;
}
