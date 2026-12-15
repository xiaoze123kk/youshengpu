import React from 'react';
import {ArrowLeft,Clock3,Flame,CalendarDays,Music2} from 'lucide-react';
import {formatPracticeHours,type PracticeSummary} from '../core/practice-stats';
import './practice-stats.css';

interface Props {active:boolean;summary:PracticeSummary;onReturn():void;currentTitle?:string;}
export function PracticeStatsView({active,summary,onReturn,currentTitle}:Props){
 return <main className="practice-stats-view" hidden={!active} aria-label="练琴统计">
  <div className="practice-stats-shell">
   <header className="practice-stats-header"><div><p className="eyebrow"><Clock3 size={15}/>练琴统计 </p><h1>把时间，留给音乐。</h1><p>只要曲谱在眼前，每一分钟都算数。</p></div>{currentTitle&&<button className="stats-return" onClick={onReturn}><ArrowLeft size={16}/>返回《{currentTitle}》</button>}</header>
   <section className="practice-stats-hero" aria-label="今日练琴时间">
    <div className="hero-copy"><div className="hero-label"><Flame size={16}/>今天的练习</div><strong>{formatPracticeHours(summary.day)}</strong><p>曲谱阅读页可见时长</p><small>持续保持，下一次打开曲谱时会继续累计</small></div>
    <div className="hero-wave" aria-hidden="true"><Music2 size={22}/><svg viewBox="0 0 340 140" preserveAspectRatio="none"><path d="M0 83 C18 83 18 42 36 42 S54 105 72 105 S90 63 108 63 S126 18 144 18 S162 84 180 84 S198 116 216 116 S234 48 252 48 S270 91 288 91 S306 30 324 30 S333 57 340 57"/><path d="M0 109 C18 109 18 82 36 82 S54 122 72 122 S90 94 108 94 S126 72 144 72 S162 112 180 112 S198 131 216 131 S234 83 252 83 S270 113 288 113 S306 68 324 68 S333 84 340 84"/></svg><span></span></div>
   </section>
   <section className="practice-stats-grid" aria-label="练琴时间汇总">
    {([['本周',summary.week,'周一开始',CalendarDays],['本月',summary.month,'自然月',CalendarDays],['本年',summary.year,'自然年',CalendarDays]] as const).map(([label,seconds,hint,Icon])=><article className="practice-stat-card" key={label}><div className="stat-card-top"><span>{label}</span><Icon size={17}/></div><strong>{formatPracticeHours(seconds)}</strong><small>{hint}</small></article>)}
   </section>
   <footer className="practice-stats-foot"><span><span className="status-dot"/>按本地自然日累计</span><span>播放暂停不影响统计，页面隐藏时自动暂停</span></footer>
  </div>
 </main>;
}
