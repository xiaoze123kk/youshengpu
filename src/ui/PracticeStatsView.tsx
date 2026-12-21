import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,Clock3,Flame,CalendarDays,Music2,Pause,Play} from 'lucide-react';
import {formatPracticeHours,type PracticeSummary} from '../core/practice-stats';
import './practice-stats.css';

interface Props {active:boolean;summary:PracticeSummary;onReturn():void;currentTitle?:string;}
export function PracticeStatsView({active,summary,onReturn,currentTitle}:Props){
 const viewRef=useRef<HTMLElement>(null);
 const [motionPaused,setMotionPaused]=useState(false),[reducedMotion,setReducedMotion]=useState(false),[pageVisible,setPageVisible]=useState(true);
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const updateMotion=()=>setReducedMotion(media.matches),updateVisibility=()=>setPageVisible(!document.hidden);
  updateMotion();updateVisibility();
  media.addEventListener('change',updateMotion);document.addEventListener('visibilitychange',updateVisibility);
  return ()=>{media.removeEventListener('change',updateMotion);document.removeEventListener('visibilitychange',updateVisibility);};
 },[]);
 const motionRunning=active&&pageVisible&&!motionPaused&&!reducedMotion;
 function resetCard(event:React.PointerEvent<HTMLElement>){
  delete event.currentTarget.dataset.pressed;
  for(const name of ['--tilt-x','--tilt-y','--light-x','--light-y'])event.currentTarget.style.removeProperty(name);
 }
 function pressCard(event:React.PointerEvent<HTMLElement>){
  if(motionRunning&&event.pointerType!=='mouse')event.currentTarget.dataset.pressed='true';
 }
 function releaseCard(event:React.PointerEvent<HTMLElement>){delete event.currentTarget.dataset.pressed;}
 function movePointer(event:React.PointerEvent<HTMLElement>){
  if(!motionRunning||event.pointerType!=='mouse')return;
  const view=viewRef.current!,bounds=view.getBoundingClientRect();
  const sceneX=(event.clientX-bounds.left-bounds.width/2)/bounds.width;
  const sceneY=(event.clientY-bounds.top-bounds.height/2)/bounds.height;
  view.style.setProperty('--scene-x',`${sceneX*24}px`);
  view.style.setProperty('--scene-y',`${sceneY*16}px`);
  view.style.setProperty('--cursor-x',`${((event.clientX-bounds.left)/bounds.width)*100}%`);
  view.style.setProperty('--cursor-y',`${((event.clientY-bounds.top)/bounds.height)*100}%`);
  const card=(event.target as Element).closest<HTMLElement>('.stats-motion-card');
  if(!card)return;
  const box=card.getBoundingClientRect(),x=Math.max(0,Math.min(1,(event.clientX-box.left)/box.width)),y=Math.max(0,Math.min(1,(event.clientY-box.top)/box.height));
  card.style.setProperty('--light-x',`${x*100}%`);card.style.setProperty('--light-y',`${y*100}%`);
  card.style.setProperty('--tilt-x',`${(0.5-y)*5}deg`);card.style.setProperty('--tilt-y',`${(x-0.5)*5}deg`);
 }
 return <main ref={viewRef} className="practice-stats-view" hidden={!active} aria-label="练琴统计" data-motion={motionRunning?'running':'paused'} onPointerMove={movePointer} onPointerLeave={()=>{viewRef.current?.style.removeProperty('--scene-x');viewRef.current?.style.removeProperty('--scene-y');viewRef.current?.style.removeProperty('--cursor-x');viewRef.current?.style.removeProperty('--cursor-y');}}>
  <div className="practice-stats-backdrop" aria-hidden="true"><div className="stats-background"/></div>
  <div className="practice-stats-shell">
   <header className="practice-stats-header"><div><p className="eyebrow"><Clock3 size={15}/>练琴统计</p><h1>把时间，留给音乐。</h1></div>{currentTitle&&<button className="stats-return" onClick={onReturn}><ArrowLeft size={16}/>返回《{currentTitle}》</button>}</header>
   <section className="practice-stats-hero stats-motion-card" aria-label="今日练琴时间" onPointerLeave={resetCard} onPointerDown={pressCard} onPointerUp={releaseCard} onPointerCancel={resetCard}>
    <div className="hero-copy"><div className="hero-label"><Flame size={16}/>今日练习</div><strong>{formatPracticeHours(summary.day)}</strong></div>
    <div className="hero-wave" aria-hidden="true"><Music2 size={22}/><svg viewBox="0 0 340 140" preserveAspectRatio="none"><path d="M0 83 C18 83 18 42 36 42 S54 105 72 105 S90 63 108 63 S126 18 144 18 S162 84 180 84 S198 116 216 116 S234 48 252 48 S270 91 288 91 S306 30 324 30 S333 57 340 57"/><path d="M0 109 C18 109 18 82 36 82 S54 122 72 122 S90 94 108 94 S126 72 144 72 S162 112 180 112 S198 131 216 131 S234 83 252 83 S270 113 288 113 S306 68 324 68 S333 84 340 84"/></svg><span></span></div>
   </section>
   <section className="practice-stats-grid" aria-label="练琴时间汇总">
    {([['本周',summary.week,CalendarDays],['本月',summary.month,CalendarDays],['本年',summary.year,CalendarDays]] as const).map(([label,seconds,Icon])=><article className="practice-stat-card stats-motion-card" key={label} onPointerLeave={resetCard} onPointerDown={pressCard} onPointerUp={releaseCard} onPointerCancel={resetCard}><div className="stat-card-top"><span>{label}</span><Icon size={17}/></div><strong>{formatPracticeHours(seconds)}</strong></article>)}
   </section>
   <footer className="practice-stats-foot"><span><span className="status-dot"/>按自然日累计</span><button className="stats-motion-toggle" disabled={reducedMotion} aria-pressed={!motionPaused&&!reducedMotion} onClick={()=>setMotionPaused(value=>!value)} title={reducedMotion?'已跟随系统减少动态效果设置':undefined}>{motionPaused||reducedMotion?<Play size={12}/>:<Pause size={12}/>}<span>{reducedMotion?'动效已关闭':motionPaused?'开启动效':'暂停动效'}</span></button></footer>
  </div>
 </main>;
}
