import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Search,X,FolderOpen,ArrowLeft,ChevronRight,Music2,LoaderCircle} from 'lucide-react';
import {filterLibrary,type LibraryScore,type ScorePreview} from '../core/library';
import type {LibraryCatalog} from '../application/library-catalog';
import './library.css';

interface Props {
 active:boolean;scores:LibraryScore[];loading:boolean;indexing:boolean;busy:boolean;message:string;error:boolean;
 catalog:LibraryCatalog|null;currentTitle?:string;onOpen(id:string):void;onImport():void;onReturn():void;onCancel():void;onRetry():void;
}
function Preview({score,catalog,active}:{score:LibraryScore;catalog:LibraryCatalog|null;active:boolean}){
 const host=useRef<HTMLDivElement>(null),[visible,setVisible]=useState(false),[width,setWidth]=useState(0);
 const [result,setResult]=useState<{width:number;image:ScorePreview}|null>(null),[error,setError]=useState(false),[url,setUrl]=useState('');
 useEffect(()=>{
  const observer=new IntersectionObserver(entries=>setVisible(entries[0].isIntersecting),{rootMargin:'240px'});observer.observe(host.current!);return()=>observer.disconnect();
 },[]);
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>;
  const observer=new ResizeObserver(entries=>{clearTimeout(timer);const value=entries[0]?.contentRect.width??0;if(value>0)timer=setTimeout(()=>setWidth(Math.max(280,Math.floor(value))),150);});
  observer.observe(host.current!);return()=>{clearTimeout(timer);observer.disconnect();};
 },[]);
 useEffect(()=>{
  if(!active||!visible||!width||!catalog||result?.width===width)return;
  const controller=new AbortController();setError(false);
  void catalog.preview(score.id,width,controller.signal).then(image=>{if(!controller.signal.aborted)setResult({width,image});},()=>{if(!controller.signal.aborted)setError(true);});
  return()=>controller.abort();
 },[active,visible,width,catalog,score.id,result?.width]);
 useEffect(()=>{
  if(!result)return;const source=URL.createObjectURL(new Blob([result.image.svg],{type:'image/svg+xml'}));setUrl(source);return()=>URL.revokeObjectURL(source);
 },[result]);
 return <div ref={host} className="score-card-preview" aria-busy={!url&&!error}>
  {url?<img src={url} alt={`${score.title}的真实谱面预览`} width={result!.image.width} height={result!.image.height} onError={()=>{setError(true);setUrl('');}}/>:<div className="preview-placeholder"><Music2 size={23} strokeWidth={1.2}/><span>{error?'预览暂不可用，点击打开曲谱':'正在准备谱面预览'}</span></div>}
 </div>;
}

export function LibraryView(props:Props){
 const [query,setQuery]=useState(''),list=useRef<HTMLDivElement>(null),scroll=useRef(0),anchor=useRef<{id:string;offset:number}|null>(null),preserving=useRef(false);
 const scores=useMemo(()=>filterLibrary(props.scores,query),[props.scores,query]);
 function remember(id?:string){
  const node=list.current;if(!node||!props.active)return;
  const bounds=node.getBoundingClientRect(),cards=[...node.querySelectorAll<HTMLElement>('.score-card')];
  const card=id?cards.find(card=>card.dataset.scoreId===id):cards.find(card=>card.getBoundingClientRect().bottom>bounds.top);
  scroll.current=node.scrollTop;anchor.current=card?{id:card.dataset.scoreId!,offset:card.getBoundingClientRect().top-bounds.top}:null;
 }
 function navigate(action:()=>void,id?:string){remember(id);preserving.current=true;action();}
 function search(value:string){anchor.current=null;preserving.current=false;scroll.current=0;if(list.current)list.current.scrollTop=0;setQuery(value);}
 const entryKey=scores.map(score=>score.id).join(',');
 useLayoutEffect(()=>{
  const node=list.current;if(!props.active||!node)return;
  const saved=anchor.current;preserving.current=Boolean(saved);node.scrollTop=scroll.current;
  const restore=()=>{
   if(!preserving.current||!saved)return;
   const card=[...node.querySelectorAll<HTMLElement>('.score-card')].find(card=>card.dataset.scoreId===saved.id);
   if(card){node.scrollTop+=card.getBoundingClientRect().top-node.getBoundingClientRect().top-saved.offset;scroll.current=node.scrollTop;}
  };
  const release=(event:Event)=>{if(!(event instanceof WheelEvent&&event.ctrlKey))preserving.current=false;};
  restore();const observer=new ResizeObserver(restore);node.querySelectorAll('.score-card').forEach(card=>observer.observe(card));
  for(const event of ['wheel','touchstart','pointerdown','keydown'])node.addEventListener(event,release,{passive:true});
  return()=>{observer.disconnect();preserving.current=false;for(const event of ['wheel','touchstart','pointerdown','keydown'])node.removeEventListener(event,release);};
 },[props.active,query,entryKey]);
 const count=props.scores.filter(score=>score.status==='available').length;
 return <main ref={list} role="region" aria-label="本地曲谱列表" tabIndex={0} onScroll={()=>{if(!preserving.current)remember();}} className="library-view" hidden={!props.active} data-indexing={props.indexing} data-loading={props.loading}>
  <header className="library-header"><div className="library-heading"><div><h1>我的曲谱</h1><p>{props.loading?'正在读取本地曲谱…':`${count} 首曲谱，随时开始练习`}</p></div><div className="library-header-actions">{props.currentTitle&&<button className="action quiet return-score" disabled={props.busy} onClick={()=>navigate(props.onReturn)} title={props.currentTitle}><ArrowLeft size={16}/>返回曲谱</button>}<button className="action primary library-import" disabled={props.busy} onClick={()=>navigate(props.onImport)}><FolderOpen size={17}/>导入曲谱</button></div></div>
   <div className="library-search-row"><div className="library-search"><Search size={19}/><input type="search" aria-label="搜索曲名或歌手" placeholder="搜索曲名或歌手" value={query} onChange={event=>search(event.target.value)}/>{query&&<button type="button" aria-label="清空搜索" onClick={()=>search('')}><X size={16}/></button>}</div><span className="library-search-status" role="status">{props.indexing?'正在整理歌手信息…':query?`${scores.length} 首匹配`:''}</span></div>
  </header>
  {props.message&&<div className={`library-message ${props.error?'has-error':''}`} role={props.error?'alert':'status'}>{props.busy&&<LoaderCircle size={16} className="spin"/>}<span>{props.message}</span>{props.busy?<button className="action small" onClick={props.onCancel}>取消导入</button>:props.error&&<button className="action small" onClick={props.onRetry}>重试</button>}</div>}
  <div className="library-list">
   {scores.map(score=><article key={score.id} className="score-card" aria-label={`曲谱：${score.title}`} data-score-id={score.id}>
    <button className="score-card-open" aria-label={`打开曲谱：${score.title}`} disabled={props.busy||score.status==='unavailable'} onClick={()=>navigate(()=>props.onOpen(score.id),score.id)}>
     <div className="score-card-heading"><div className="score-card-name"><h2>{score.title}</h2>{score.artist&&<span className="score-card-artist">{score.artist}</span>}</div><ChevronRight size={20} className="score-card-arrow"/></div>
     {score.status==='available'?<><p className="score-card-kind">吉他六线谱</p><Preview score={score} catalog={props.catalog} active={props.active&&!props.busy}/></>:<p className="score-card-unavailable">曲谱暂不可用：{score.reason}</p>}
    </button>
   </article>)}
   {!scores.length&&<div className="library-empty"><Music2 size={40} strokeWidth={1}/><h2>{props.loading?'正在读取曲谱':props.indexing?'正在搜索本地曲谱':query?'没有找到匹配的曲谱':'还没有本地曲谱'}</h2><p>{props.loading||props.indexing?'曲谱整理完成后会显示在这里。':query?'换个曲名或歌手试试，也可以清空搜索。':'导入 Guitar Pro 或已下载的有谱么曲谱，开始练习。'}</p>{!query&&!props.loading&&!props.indexing&&<button className="action primary" disabled={props.busy} onClick={props.onImport}><FolderOpen size={17}/>导入曲谱</button>}</div>}
  </div>
 </main>;
}
