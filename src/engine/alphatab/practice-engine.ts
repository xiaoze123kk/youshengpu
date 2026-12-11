import {AlphaTabApi,Environment,NotationElement,StaveProfile,synth} from '@coderline/alphatab';
import type {LayoutSnapshot,MusicPosition} from '../../core/contracts';
import type {PreparedScore} from './prepare-score';
import {LayoutOutput} from './layout-output';
import {annotateLayout} from './layout-notation';
import {readerResources,lyricLinesPaddingBetween} from './reader-typography';
import {configureLyricRendering} from './lyric-rendering';
import {configureChordRendering} from './chord-rendering';
import {locatePerformance} from './performance-order';
import type {ReaderLayoutRequest} from '../../reader/layout-scheduler';

export interface EngineState {sessionId:string|null;ready:boolean;playing:boolean;position:MusicPosition|null;speed:number;}
export interface EngineSnapshot {prepared:PreparedScore;sessionId:string;tick:number;speed:number;}
interface Active {
 generation:number;prepared:PreparedScore;sessionId:string;api:AlphaTabApi;output:LayoutOutput;revision:number;duration:number;ready:Promise<void>;
 reject:(error:Error)=>void;disposeWait:()=>void;layoutResolve:((layout:LayoutSnapshot)=>void)|null;layoutReject:((error:Error)=>void)|null;
}
/** One live API. Score preparation is independent; every event belongs to its creating session. */
export class PracticeEngine {
 private generation=0;
 private active:Active|null=null;
 private state:EngineState={sessionId:null,ready:false,playing:false,position:null,speed:1};
 constructor(private host:HTMLElement,private measurement:HTMLElement,private changed:(state:EngineState)=>void,private layoutChanged:(layout:LayoutSnapshot)=>void,private failed:(message:string)=>void) {
  measurement.classList.add('at-surface','at');
 }
 snapshot():EngineSnapshot|null {const current=this.active;return current?{prepared:current.prepared,sessionId:current.sessionId,tick:current.api.tickPosition,speed:this.state.speed}:null;}
 private publish(patch:Partial<EngineState>){this.state={...this.state,...patch};this.changed(this.state);}
 private position(current:Active):MusicPosition {
  const {api,sessionId,prepared}=current,tick=api.tickPosition,order=api.tickCache?.masterBars??[];
  const performed=locatePerformance(order,tick);
  const beat=api.tickCache?.findBeat(new Set([prepared.selectedTrack]),tick)?.beat;
  return {sessionId,playbackTick:tick,milliseconds:api.timePosition,duration:current.duration,trackIndex:prepared.selectedTrack,
   staffIndex:beat?.voice.bar.staff.index??0,barIndex:performed.barIndex,voiceIndex:beat?.voice.index??0,beatIndex:beat?.index??0,
   occurrenceIndex:performed.occurrenceIndex};
 }
 async activate(prepared:PreparedScore,sessionId:string,signal:AbortSignal,onPhase:(phase:'rendering'|'preparingAudio')=>void):Promise<void> {
  this.stopActive();if(signal.aborted)throw new Error('打开已取消');
  const generation=++this.generation;this.host.replaceChildren();
  const hasLyrics=prepared.score.tracks[prepared.selectedTrack].staves.some(staff=>staff.bars.some(bar=>bar.voices.some(voice=>voice.beats.some(beat=>beat.lyrics?.some(Boolean)))));
  const hasChords=prepared.score.tracks[prepared.selectedTrack].staves.some(staff=>staff.bars.some(bar=>bar.voices.some(voice=>voice.beats.some(beat=>beat.hasChord))));
  if(hasLyrics)configureLyricRendering(Environment);
  if(hasChords)configureChordRendering(Environment);
  const resources=readerResources();
  // Render lyrics and chord lanes where the configured engine is available.
  // Synthesis still uses its dedicated worker; the same player owns every reflow.
  const api=new AlphaTabApi(this.host,{core:{fontDirectory:'/font/',engine:'svg',includeNoteBounds:true,enableLazyLoading:false,useWorkers:!hasLyrics&&!hasChords},display:{staveProfile:StaveProfile.Tab,scale:1,padding:[20,12,20,12],resources,lyricLinesPaddingBetween,systemPaddingTop:4,systemPaddingBottom:18,effectBandPaddingBottom:3,stretchForce:.7},
   notation:{elements:new Map([[NotationElement.ScoreTitle,false]])},
   player:{enablePlayer:true,soundFont:'/soundfont/sonivox.sf2',enableCursor:false,enableUserInteraction:false,enableSeekToClick:false,enablePlaybackRangeSelection:false}});
  api.customScrollHandler={forceScrollTo(){},onBeatCursorUpdating(){},[Symbol.dispose](){}};
  let current:Active,rendered=false,settled=false,phaseChanged=false;
  let resolveReady!:()=>void,rejectReady!:(error:Error)=>void;
  const ready=new Promise<void>((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
  const valid=()=>this.active===current&&this.generation===generation;
  const updatePosition=()=>{if(valid())this.publish({position:this.position(current)});};
  const checkReady=()=>{
   if(!valid()||settled)return;
   if(rendered&&!phaseChanged){phaseChanged=true;onPhase('preparingAudio');}
   if(rendered&&api.isReadyForPlayback){settled=true;current.disposeWait();this.publish({ready:true,position:this.position(current)});resolveReady();}
  };
  const reject=(error:Error)=>{if(!settled){settled=true;current.disposeWait();rejectReady(error);}};
  const abort=()=>{reject(new Error('打开已取消'));if(valid())this.stopActive();};
  const timeout=setTimeout(()=>reject(new Error('曲谱排版或本地音色准备超时，请重试')),60000);
  const output=new LayoutOutput(api.renderer,raw=>{
   if(!valid())return;
   const layout=annotateLayout(raw,prepared.score,prepared.selectedTrack,api.boundsLookup!,this.measurement,api.settings.display.scale);
   this.layoutChanged(layout);rendered=true;current.layoutResolve?.(layout);checkReady();
  });
  current={generation,prepared,sessionId,api,output,revision:0,duration:0,ready,reject,disposeWait:()=>{clearTimeout(timeout);signal.removeEventListener('abort',abort);},layoutResolve:null,layoutReject:null};
  this.active=current;this.publish({sessionId,playing:false,ready:false,position:null,speed:1});
  api.error.on(error=>{if(valid()){reject(new Error(error.message));current.layoutReject?.(new Error(error.message));this.failed(error.message);}});
  api.playerReady.on(checkReady);api.soundFontLoaded.on(checkReady);api.midiLoaded.on(event=>{if(valid()){current.duration=event.endTime;checkReady();}});
  api.playerPositionChanged.on(event=>{if(valid()){current.duration=event.endTime;updatePosition();}});api.playedBeatChanged.on(updatePosition);
  api.playerStateChanged.on(()=>{if(valid())this.publish({playing:api.playerState===synth.PlayerState.Playing,position:this.position(current)});});
  signal.addEventListener('abort',abort,{once:true});
  prepared.score.stylesheet.globalDisplayChordDiagramsOnTop=false;prepared.score.stylesheet.globalDisplayChordDiagramsInScore=true;
  try{onPhase('rendering');output.begin(sessionId,0);api.renderScore(prepared.score,[prepared.selectedTrack]);}
  catch(error){reject(error instanceof Error?error:new Error(String(error)));}
  try{await ready;}catch(error){if(valid())this.stopActive();throw error;}
 }
 async restore(snapshot:EngineSnapshot,signal:AbortSignal){
  await this.activate(snapshot.prepared,snapshot.sessionId,signal,()=>{});this.speed(snapshot.speed);this.seekTick(snapshot.tick);this.pause();
 }
 async requestLayout(request:ReaderLayoutRequest):Promise<LayoutSnapshot>{
  const current=this.active;if(!current||current.sessionId!==request.sessionId)throw new Error('排版会话已过期');
  await current.ready;if(this.active!==current)throw new Error('排版会话已过期');
  if(current.layoutResolve)throw new Error('上一项排版尚未结束');
  return new Promise<LayoutSnapshot>((resolve,reject)=>{
   const clear=()=>{current.layoutResolve=null;current.layoutReject=null;};
   current.layoutResolve=layout=>{clear();resolve(layout);};current.layoutReject=error=>{clear();reject(error);};
   try{
    this.host.style.width=`${request.width}px`;current.api.settings.display.scale=request.scale;current.api.updateSettings();
    current.revision=request.revision;current.output.begin(request.sessionId,request.revision);current.api.render();
   }catch(error){current.layoutReject?.(error instanceof Error?error:new Error(String(error)));}
  });
 }
 play(){const current=this.active;if(current&&this.state.ready)current.api.play();}
 pause(){this.active?.api.pause();}
 speed(value:number){if(!Number.isFinite(value)||value<.25||value>2)throw new Error('播放速度应为 25%—200%');if(this.active)this.active.api.playbackSpeed=value;this.publish({speed:value});}
 seekTime(milliseconds:number){if(this.active){this.active.api.timePosition=milliseconds;this.publish({position:this.position(this.active)});}}
 seekTick(tick:number){if(this.active){this.active.api.tickPosition=tick;this.publish({position:this.position(this.active)});}}
 seekBeat(id:string){const current=this.active;if(!current)return;
  for(const staff of current.prepared.score.tracks[current.prepared.selectedTrack].staves)for(const bar of staff.bars)for(const voice of bar.voices){
   const beat=voice.beats.find(beat=>String(beat.id)===id);if(beat){this.seekTick(current.api.tickCache?.getBeatStart(beat)??0);return;}
  }
 }
 cancel(){this.stopActive();}
 close(){this.stopActive();this.host.replaceChildren();this.publish({sessionId:null,ready:false,playing:false,position:null});}
 dispose(){this.close();}
 private stopActive(){const current=this.active;if(!current)return;this.active=null;this.generation++;current.reject(new Error('曲谱会话已关闭'));current.disposeWait();current.output.dispose();current.api.destroy();current.layoutReject?.(new Error('排版会话已关闭'));this.host.replaceChildren();this.publish({sessionId:null,ready:false,playing:false,position:null});}
}
