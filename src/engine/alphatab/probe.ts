import { AlphaTabApi, Environment, StaveProfile, synth } from '@coderline/alphatab';
import { inspectGuitarPro,inspectScore, type ScoreSummary } from './inspect';
import {readYopuPackage} from '../../sources/yopu/package';
import {readYopuScore} from '../../sources/yopu/score';
import {convertYopuScore} from './yopu';
import {ChordTabNotation} from './chord-tab-notation';
import {configureStrumRendering} from './strum-rendering';
import {readerNotationElements} from './notation-visibility';

export interface ProbeState {
  ready: boolean;
  playing: boolean;
  milliseconds: number;
  duration: number;
  tick: number;
  systems: number;
  bar?:number;
  beat?:number;
}

export class AlphaTabProbe {
  private readonly api: AlphaTabApi;
  private readonly notation:ChordTabNotation;
  private disposed = false;
  private state: ProbeState = { ready:false, playing:false, milliseconds:0, duration:0, tick:0, systems:0 };

  constructor(host: HTMLElement, private onState:(state:ProbeState)=>void, private onError:(message:string)=>void) {
    configureStrumRendering(Environment);
    this.api = new AlphaTabApi(host, {
      core: { fontDirectory:'/font/', engine:'svg', includeNoteBounds:true, useWorkers:false },
      display: { staveProfile:StaveProfile.Tab, scale:1 },
      notation: { elements:readerNotationElements() },
      player: { enablePlayer:true, soundFont:'/soundfont/sonivox.sf2', enableCursor:true, enableUserInteraction:true,scrollElement:'.verification-reader' },
    });
    this.notation=new ChordTabNotation(host,()=>this.api.boundsLookup);
    this.api.error.on(error=>{ if(!this.disposed) this.onError(error.message); });
    this.api.playerReady.on(()=>this.update({ready:this.api.isReadyForPlayback}));
    this.api.soundFontLoaded.on(()=>this.update({ready:this.api.isReadyForPlayback}));
    this.api.midiLoaded.on(event=>this.update({ready:this.api.isReadyForPlayback,duration:event.endTime}));
    this.api.playerStateChanged.on(event=>this.update({playing:event.state===synth.PlayerState.Playing}));
    this.api.playerPositionChanged.on(event=>this.update({milliseconds:event.currentTime,duration:event.endTime,tick:event.currentTick}));
    this.api.postRenderFinished.on(()=>{this.notation.apply();this.update({systems:this.api.boundsLookup?.staffSystems.length ?? 0});});
    this.api.playedBeatChanged.on(beat=>this.update({bar:beat.voice.bar.index+1,beat:beat.index+1}));
  }

  load(bytes:Uint8Array, filename:string):ScoreSummary {
    const data=/\.yopu\.json$/i.test(filename)?readYopuPackage(bytes):null;
    const {score,summary,selectedTrack}=data?inspectScore(convertYopuScore(readYopuScore(data.bytes),data.title),filename):inspectGuitarPro(bytes,filename);
    this.api.stop();
    this.update({ready:false,playing:false,milliseconds:0,duration:0,tick:0,systems:0,bar:undefined,beat:undefined});
    score.stylesheet.globalDisplayChordDiagramsOnTop=false;
    score.stylesheet.globalDisplayChordDiagramsInScore=true;
    this.notation.setScore(score,selectedTrack);
    this.api.renderScore(score,[selectedTrack]);
    return summary;
  }
  togglePlay() { if(this.api.playerState===synth.PlayerState.Playing) this.api.pause(); else this.api.play(); }
  speed(value:number) { this.api.playbackSpeed=value; }
  seek(milliseconds:number) { this.api.timePosition=milliseconds; }
  pause() { this.api.pause(); }
  dispose() { this.disposed=true;this.notation.dispose(); this.api.destroy(); }
  private update(patch:Partial<ProbeState>) { if(this.disposed)return;this.state={...this.state,...patch};this.onState(this.state); }
}
