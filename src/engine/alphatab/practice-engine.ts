import {AlphaTabApi,Environment,NotationElement,StaveProfile,SystemsLayoutMode,synth} from '@coderline/alphatab';
import type {LayoutSnapshot,MusicPosition,PerformanceStep} from '../../core/contracts';
import type {PreparedScore} from './prepare-score';
import {LayoutOutput} from './layout-output';
import {annotateLayout} from './layout-notation';
import {readerResources,lyricLinesPaddingBetween} from './reader-typography';
import {configureLyricRendering} from './lyric-rendering';
import {configureChordRendering} from './chord-rendering';
import {configureStrumRendering} from './strum-rendering';
import {readerNotationElements} from './notation-visibility';
import {buildPerformanceOrder,locatePerformanceStep,performanceBeatTick} from './performance-order';
import {bindDisplayScore} from './display-score';
import type {ReaderLayoutRequest} from '../../reader/layout-scheduler';
import {splitRouteSystems} from '../../reader/scroll-route';

export type TransportMode='audible'|'singAlong';
export interface EngineState {sessionId:string|null;ready:boolean;playing:boolean;position:MusicPosition|null;speed:number;transport:TransportMode;finished:boolean;}
export interface EngineSnapshot {prepared:PreparedScore;sessionId:string;tick:number;speed:number;transport:TransportMode;finished:boolean;}
interface Active {
 generation:number;prepared:PreparedScore;sessionId:string;api:AlphaTabApi;output:LayoutOutput;revision:number;duration:number;ready:Promise<void>;order:readonly PerformanceStep[];volume:number;pauseTick:number|null;pendingTick:number|null;pendingTime:number|null;
 reject:(error:Error)=>void;disposeWait:()=>void;layoutResolve:((layout:LayoutSnapshot)=>void)|null;layoutReject:((error:Error)=>void)|null;
}
/** One live API. Score preparation is independent; every event belongs to its creating session. */
export class PracticeEngine {
 private generation=0;
 private active:Active|null=null;
 private state:EngineState={sessionId:null,ready:false,playing:false,position:null,speed:1,transport:'audible',finished:false};
 constructor(private host:HTMLElement,private measurement:HTMLElement,private changed:(state:EngineState)=>void,private layoutChanged:(layout:LayoutSnapshot)=>void,private failed:(message:string)=>void) {
  measurement.classList.add('at-surface','at');
 }
 snapshot():EngineSnapshot|null {const current=this.active;return current?{prepared:current.prepared,sessionId:current.sessionId,tick:current.pendingTick??(this.state.finished?this.state.position!.playbackTick:current.api.tickPosition),speed:this.state.speed,transport:this.state.transport,finished:this.state.finished}:null;}
 private publish(patch:Partial<EngineState>){this.state={...this.state,...patch};this.changed(this.state);}
 private position(current:Active):MusicPosition {
  const {api,sessionId,prepared}=current,tick=api.tickPosition;
  const performed=locatePerformanceStep(current.order,tick);
  const lookup=api.tickCache?.findBeat(new Set([prepared.selectedTrack]),tick),beat=lookup?.beat;
  const playbackCursor=lookup&&Number.isFinite(lookup.start)&&Number.isFinite(lookup.end)&&lookup.end>lookup.start?
   {beatId:String(lookup.beat.id),startTick:lookup.start,endTick:lookup.end,...(lookup.cursorMode===1&&lookup.nextBeat?{nextBeatId:String(lookup.nextBeat.beat.id)}:{})}:undefined;
  return {sessionId,playbackTick:tick,milliseconds:api.timePosition,duration:current.duration,trackIndex:prepared.selectedTrack,
   staffIndex:beat?.voice.bar.staff.index??0,barIndex:performed?.barIndex??0,voiceIndex:beat?.voice.index??0,beatIndex:beat?.index??0,
   occurrenceIndex:performed?.occurrenceIndex??0,performanceIndex:performed?.performanceIndex??0,...(playbackCursor?{playbackCursor}:{})};
 }
 async activate(prepared:PreparedScore,sessionId:string,signal:AbortSignal,onPhase:(phase:'rendering'|'preparingAudio')=>void):Promise<void> {
  this.stopActive();if(signal.aborted)throw new Error('打开已取消');
  const generation=++this.generation;this.host.replaceChildren();
  const renderedScore=prepared.displayScore??prepared.score;
  const hasLyrics=renderedScore.tracks[prepared.selectedTrack].staves.some(staff=>staff.bars.some(bar=>bar.voices.some(voice=>voice.beats.some(beat=>beat.lyrics?.some(Boolean)))));
  const hasChords=prepared.score.tracks[prepared.selectedTrack].staves.some(staff=>staff.bars.some(bar=>bar.voices.some(voice=>voice.beats.some(beat=>beat.hasChord))));
  if(hasLyrics)configureLyricRendering(Environment);
  if(hasChords)configureChordRendering(Environment);
  const hasStrums=renderedScore.tracks[prepared.selectedTrack].staves.some(staff=>staff.bars.some(bar=>bar.voices.some(voice=>voice.beats.some(beat=>beat.brushType>0))));
  if(hasStrums)configureStrumRendering(Environment);
  const resources=readerResources(Boolean(prepared.displayScore));
  // Render lyrics and chord lanes where the configured engine is available.
  // Synthesis still uses its dedicated worker; the same player owns every reflow.
  const api=new AlphaTabApi(this.host,{core:{fontDirectory:'/font/',engine:'svg',includeNoteBounds:true,enableLazyLoading:false,useWorkers:!hasLyrics&&!hasChords&&!hasStrums&&!prepared.displayScore},display:{staveProfile:prepared.displayScore?StaveProfile.Default:StaveProfile.Tab,scale:1,padding:[20,12,20,12],resources,lyricLinesPaddingBetween,systemPaddingTop:4,systemPaddingBottom:18,effectBandPaddingBottom:3,stretchForce:.7},
   notation:{elements:new Map([...readerNotationElements(),[NotationElement.ScoreTitle,false]])},
   player:{enablePlayer:true,soundFont:'/soundfont/sonivox.sf2',enableCursor:false,enableUserInteraction:false,enableSeekToClick:false,enablePlaybackRangeSelection:false}});
  api.customScrollHandler={forceScrollTo(){},onBeatCursorUpdating(){},[Symbol.dispose](){}};
  if(prepared.displayScore)bindDisplayScore(api.renderer,prepared.score,prepared.displayScore);
  let current:Active,rendered=false,settled=false,phaseChanged=false;
  let resolveReady!:()=>void,rejectReady!:(error:Error)=>void;
  const ready=new Promise<void>((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
  const valid=()=>this.active===current&&this.generation===generation;
  const updatePosition=()=>{if(valid()&&!this.state.finished&&current.pendingTick===null&&current.pendingTime===null)this.publish({position:this.position(current)});};
  const checkReady=()=>{
   if(!valid()||settled)return;
   if(rendered&&!phaseChanged){phaseChanged=true;onPhase('preparingAudio');}
   if(rendered&&api.isReadyForPlayback){
    settled=true;current.disposeWait();this.publish({ready:true,position:this.position(current)});resolveReady();
   }
  };
  const reject=(error:Error)=>{if(!settled){settled=true;current.disposeWait();rejectReady(error);}};
  const abort=()=>{reject(new Error('打开已取消'));if(valid())this.stopActive();};
  const timeout=setTimeout(()=>reject(new Error('曲谱排版或本地音色准备超时，请重试')),60000);
  const output=new LayoutOutput(api.renderer,raw=>{
   if(!valid())return;
   const layout=annotateLayout(raw,renderedScore,prepared.selectedTrack,api.boundsLookup!,this.measurement,api.settings.display.scale);
   this.layoutChanged(layout);rendered=true;current.layoutResolve?.(layout);checkReady();
  });
  current={generation,prepared,sessionId,api,output,revision:0,duration:0,ready,order:[],volume:api.masterVolume,pauseTick:null,pendingTick:null,pendingTime:null,reject,disposeWait:()=>{clearTimeout(timeout);signal.removeEventListener('abort',abort);},layoutResolve:null,layoutReject:null};
  this.active=current;this.publish({sessionId,playing:false,ready:false,position:null,speed:1,transport:'audible',finished:false});
  api.error.on(error=>{if(valid()){this.pause();reject(new Error(error.message));current.layoutReject?.(new Error(error.message));this.failed(error.message);}});
  api.playerReady.on(checkReady);api.soundFontLoaded.on(checkReady);api.midiLoaded.on(event=>{if(valid()){current.order=buildPerformanceOrder(api.tickCache?.masterBars??[]);current.duration=event.endTime;checkReady();}});
  api.playerPositionChanged.on(event=>{if(valid()){
   current.duration=event.endTime;
   if(current.pendingTime!==null){if(Math.abs(event.currentTime-current.pendingTime)>1||!Number.isFinite(event.currentTime))return;current.pendingTime=null;}
   if(current.pendingTick!==null){if(Math.abs(event.currentTick-current.pendingTick)>1||!Number.isFinite(event.currentTick))return;current.pendingTick=null;}
   updatePosition();
  }});api.playedBeatChanged.on(updatePosition);
  api.playerStateChanged.on(()=>{if(valid()&&!this.state.finished){
   // alphaTab 1.9 snaps pause to the beat's first occurrence. Restore the
   // authoritative tick after its internal listener, including fractional beats.
   if(api.playerState!==synth.PlayerState.Playing&&current.pauseTick!==null){const tick=current.pauseTick;current.pauseTick=null;if(current.pendingTime!==null)api.timePosition=current.pendingTime;else api.tickPosition=tick;}
   this.publish({playing:api.playerState===synth.PlayerState.Playing,...(current.pendingTick===null&&current.pendingTime===null?{position:this.position(current)}:{})});
  }});
  api.playerFinished.on(()=>{if(valid()){
   current.pauseTick=null;current.pendingTick=null;current.pendingTime=null;
   const last=current.order.at(-1);if(last)api.tickPosition=Math.max(last.startTick,last.endTick-1);
   this.publish({finished:true,playing:false,position:{...this.position(current),milliseconds:current.duration}});
  }});
  signal.addEventListener('abort',abort,{once:true});
  prepared.score.stylesheet.globalDisplayChordDiagramsOnTop=false;prepared.score.stylesheet.globalDisplayChordDiagramsInScore=true;
  try{onPhase('rendering');output.begin(sessionId,0);api.renderScore(prepared.score,[prepared.selectedTrack]);}
  catch(error){reject(error instanceof Error?error:new Error(String(error)));}
  try{await ready;}catch(error){if(valid())this.stopActive();throw error;}
 }
 async restore(snapshot:EngineSnapshot,signal:AbortSignal){
  await this.activate(snapshot.prepared,snapshot.sessionId,signal,()=>{});this.setTransport(snapshot.transport);this.speed(snapshot.speed);this.seekTick(snapshot.tick);this.pause();this.publish({finished:snapshot.finished,...(snapshot.finished?{position:{...this.state.position!,milliseconds:this.active!.duration}}:{})});
 }
 async requestLayout(request:ReaderLayoutRequest):Promise<LayoutSnapshot>{
  const current=this.active;if(!current||current.sessionId!==request.sessionId)throw new Error('排版会话已过期');
  await current.ready;if(this.active!==current)throw new Error('排版会话已过期');
  if(current.layoutResolve)throw new Error('上一项排版尚未结束');
  const render=()=>new Promise<LayoutSnapshot>((resolve,reject)=>{
   const clear=()=>{current.layoutResolve=null;current.layoutReject=null;};
   current.layoutResolve=layout=>{clear();resolve(layout);};current.layoutReject=error=>{clear();reject(error);};
   try{
    this.host.style.width=`${request.width}px`;current.api.settings.display.scale=request.scale;
    current.api.updateSettings();
    current.revision=request.revision;current.output.begin(request.sessionId,request.revision);current.api.render();
   }catch(error){current.layoutReject?.(error instanceof Error?error:new Error(String(error)));}
  });
  current.api.settings.display.systemsLayoutMode=SystemsLayoutMode.Automatic;
  const natural=await render();
  if(request.flow!=='scroll-route')return natural;
  if(this.active!==current)throw new Error('排版会话已过期');
  const counts=splitRouteSystems(natural.systems,current.order);
  if(counts.length===natural.systems.length)return natural;
  const score=current.prepared.displayScore??current.prepared.score,track=score.tracks[current.prepared.selectedTrack],original=track.systemsLayout;
  try{
   track.systemsLayout=counts;current.api.settings.display.systemsLayoutMode=SystemsLayoutMode.UseModelLayout;
   return await render();
  }finally{track.systemsLayout=original;}
 }
 private setTransport(transport:TransportMode){
  const current=this.active;if(!current)return;
  current.api.masterVolume=transport==='singAlong'?0:current.volume;
  current.api.metronomeVolume=0;current.api.countInVolume=0;
  this.publish({transport});
 }
 private start(transport:TransportMode){
  const current=this.active;if(!current||!this.state.ready)return;
  if(this.state.playing&&this.state.transport!==transport)this.pause();
  this.setTransport(transport);if(this.state.finished)this.seekTick(0);current.api.play();
 }
 play(){this.start('audible');}
 startSingAlong(){this.start('singAlong');}
 pause(){
  const current=this.active;if(!current||current.pauseTick!==null||!this.state.playing)return;
  const tick=current.pendingTick??current.api.tickPosition;current.pauseTick=tick;current.pendingTick=tick;
  this.publish({playing:false,position:this.position(current)});current.api.pause();
 }
 speed(value:number){if(!Number.isFinite(value)||value<.25||value>2)throw new Error('播放速度应为 25%—200%');if(this.active)this.active.api.playbackSpeed=value;this.publish({speed:value});}
 seekTime(milliseconds:number){const current=this.active;if(current&&Number.isFinite(milliseconds)&&milliseconds>=0){current.pendingTick=null;current.pendingTime=milliseconds;current.api.timePosition=milliseconds;this.publish({finished:false,position:this.position(current)});}}
 seekTick(tick:number){const current=this.active;if(current&&Number.isFinite(tick)&&tick>=0){if(current.pauseTick!==null)current.pauseTick=tick;current.pendingTick=tick;current.pendingTime=null;current.api.tickPosition=tick;this.publish({finished:false,position:this.position(current)});}}
 performances(barIndex:number):readonly PerformanceStep[]{return this.active?.order.filter(step=>step.barIndex===barIndex)??[];}
 performanceOrder():readonly PerformanceStep[]{return this.active?.order??[];}
 seekBeat(id:string,occurrenceIndex=0){const current=this.active;if(!current)return;
  const seek=(barIndex:number,firstTick:number)=>{
   const first=current.order.find(step=>step.barIndex===barIndex);
   const tick=first?performanceBeatTick(current.order,barIndex,occurrenceIndex,firstTick-first.startTick):null;
   if(tick!==null)this.seekTick(tick);
  };
  for(const staff of current.prepared.score.tracks[current.prepared.selectedTrack].staves)for(const bar of staff.bars)for(const voice of bar.voices){
   const beat=voice.beats.find(beat=>String(beat.id)===id);if(beat){seek(bar.index,current.api.tickCache?.getBeatStart(beat)??0);return;}
  }
  const display=current.prepared.displayScore;
  if(display)for(const staff of display.tracks[current.prepared.selectedTrack].staves.slice(1))for(const bar of staff.bars)for(const voice of bar.voices){
   const beat=voice.beats.find(beat=>String(beat.id)===id);if(!beat)continue;
   const first=current.prepared.score.tracks[current.prepared.selectedTrack].staves[0].bars[bar.index].voices[0].beats[0];
   seek(bar.index,(current.api.tickCache?.getBeatStart(first)??0)-first.playbackStart+beat.playbackStart);return;
  }
 }
 cancel(){this.stopActive();}
 close(){this.stopActive();this.host.replaceChildren();this.publish({sessionId:null,ready:false,playing:false,position:null});}
 dispose(){this.close();}
 private stopActive(){const current=this.active;if(!current)return;this.active=null;this.generation++;current.reject(new Error('曲谱会话已关闭'));current.disposeWait();current.output.dispose();current.api.destroy();current.layoutReject?.(new Error('排版会话已关闭'));this.host.replaceChildren();this.publish({sessionId:null,ready:false,playing:false,position:null});}
}
