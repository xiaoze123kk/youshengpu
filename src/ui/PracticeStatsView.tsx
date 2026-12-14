import React from 'react';
import {ArrowLeft,Clock3} from 'lucide-react';
import {formatPracticeHours,type PracticeSummary} from '../core/practice-stats';
import './practice-stats.css';

interface Props {active:boolean;summary:PracticeSummary;onReturn():void;currentTitle?:string;}
export function PracticeStatsView({active,summary,onReturn,currentTitle}:Props){
 return <main className="practice-stats-view" hidden={!active} aria-label="练琴统计">
  <header className="practice-stats-header"><div><p className="eyebrow"><Clock3 size={16}/>练琴统计</p><h1>每天都在进步</h1><p>按本地时间统计曲谱阅读页的可见停留时长</p></div>{currentTitle&&<button className="action quiet" onClick={onReturn}><ArrowLeft size={16}/>返回曲谱</button>}</header>
  <section className="practice-stats-grid" aria-label="练琴时间汇总">
   {([['今日',summary.day],['本周',summary.week],['本月',summary.month],['本年',summary.year]] as const).map(([label,seconds])=><article className="practice-stat-card" key={label}><span>{label}</span><strong>{formatPracticeHours(seconds)}</strong></article>)}
  </section>
 </main>;
}
