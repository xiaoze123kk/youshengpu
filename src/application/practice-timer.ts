import {addPracticeInterval,emptyPracticeStats,summarizePractice,type DailyPracticeStats,type PracticeSummary} from '../core/practice-stats';
import type {PracticeStatsRepository} from '../storage/practice-stats-repository';

export class PracticeTimer {
 private stats:DailyPracticeStats=emptyPracticeStats();
 private startedAt:number|null=null;
 private flushTimer:ReturnType<typeof setInterval>|null=null;
 private initialized=false;
 private pendingStart=false;
 private listeners=new Set<(summary:PracticeSummary)=>void>();
 private now:()=>number;
 constructor(private repository:PracticeStatsRepository,now:()=>number=Date.now){this.now=now;}
 async initialize(){this.stats=await this.repository.load();this.initialized=true;this.publish();if(this.pendingStart){this.pendingStart=false;this.start();}}
 subscribe(listener:(summary:PracticeSummary)=>void){this.listeners.add(listener);listener(summarizePractice(this.stats,this.now()));return()=>this.listeners.delete(listener);}
 start(){if(!this.initialized){this.pendingStart=true;return;}if(this.startedAt!==null)return;this.startedAt=this.now();this.flushTimer??=setInterval(()=>{this.publish();if(this.startedAt!==null&&Math.floor((this.now()-this.startedAt)/1000)%5===0)void this.flush();},1000);this.publish();}
 async pause(){if(this.startedAt===null)return;await this.flush();this.startedAt=null;if(this.flushTimer){clearInterval(this.flushTimer);this.flushTimer=null;}this.publish();}
 async flush(){if(this.startedAt===null)return;const end=this.now();if(end<=this.startedAt)return;this.stats=addPracticeInterval(this.stats,this.startedAt,end);this.startedAt=end;await this.repository.save(this.stats);this.publish();}
 async dispose(){await this.pause();this.listeners.clear();}
 snapshot(){const live=this.startedAt===null?this.stats:addPracticeInterval(this.stats,this.startedAt,this.now());return summarizePractice(live,this.now());}
 private publish(){const value=this.snapshot();for(const listener of this.listeners)listener(value);}
}
