// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
const fixture=vi.hoisted(()=>{
 const apis:any[]=[];let throwRender=false;
 class Event {listeners=new Set<any>();on=(fn:any)=>this.listeners.add(fn);off=(fn:any)=>this.listeners.delete(fn);emit=(event?:any)=>this.listeners.forEach(fn=>fn(event));}
 class Api {
  error=new Event();playerReady=new Event();soundFontLoaded=new Event();midiLoaded=new Event();playerPositionChanged=new Event();playedBeatChanged=new Event();playerStateChanged=new Event();
  renderer:any={};boundsLookup={};settings={display:{scale:1}};renderCalls=0;tickCache:any={masterBars:[{start:0,end:100,masterBar:{index:0}}],findBeat:()=>null,getBeatStart:()=>0};
  tickPosition=0;timePosition=0;isReadyForPlayback=false;playerState=0;playbackSpeed=1;destroyed=false;
  constructor(public host:HTMLElement,public options:any){apis.push(this);}
  renderScore(){this.render();}
  render(){this.renderCalls++;this.host.append(document.createElement('svg'));if(throwRender)throw new Error('同步排版失败');}
  updateSettings(){}
  finish(){this.renderer.output.publish({sessionId:this.renderer.output.session,revision:this.renderer.output.revision,systems:[],beats:[],fragments:[],width:300,height:300});this.isReadyForPlayback=true;this.midiLoaded.emit({endTime:1000});}
  play(){this.playerState=1;this.playerStateChanged.emit();}pause(){this.playerState=0;this.playerStateChanged.emit();}destroy(){this.destroyed=true;}
 }
 class Output {session='';revision=0;constructor(renderer:any,public publish:any){renderer.output=this;}begin(session:string,revision:number){this.session=session;this.revision=revision;}dispose(){}}
 return {apis,Api,Output,setThrow:(value:boolean)=>{throwRender=value;}};
});
vi.mock('@coderline/alphatab',()=>({AlphaTabApi:fixture.Api,Environment:{defaultRenderers:[{effectBands:[{effect:{effectId:'EffectLyrics'},mode:2},{effect:{effectId:'EffectChordNames',placementCategory:2},mode:2}]}]},StaveProfile:{Tab:1},NotationElement:{ScoreTitle:0},synth:{PlayerState:{Playing:1}}}));
vi.mock('../../src/engine/alphatab/layout-output',()=>({LayoutOutput:fixture.Output}));
vi.mock('../../src/engine/alphatab/layout-notation',()=>({annotateLayout:(layout:unknown)=>layout}));
vi.mock('../../src/engine/alphatab/chord-tab-notation',()=>({ChordTabNotation:class {setScore(){}apply(){}dispose(){}}}));
import {PracticeEngine} from '../../src/engine/alphatab/practice-engine';
import type {PreparedScore} from '../../src/engine/alphatab/prepare-score';
const prepared=()=>({score:{stylesheet:{},tracks:[{staves:[]}]},selectedTrack:0,summary:{title:'测试'}} as unknown as PreparedScore);
const instances:PracticeEngine[]=[];
function setup(){const host=document.createElement('div'),states:any[]=[],layouts:any[]=[],errors:string[]=[];const engine=new PracticeEngine(host,document.createElement('div'),state=>states.push(state),layout=>layouts.push(layout),error=>errors.push(error));instances.push(engine);return {engine,host,states,layouts,errors};}
afterEach(()=>{instances.splice(0).forEach(engine=>engine.dispose());fixture.apis.length=0;fixture.setThrow(false);vi.useRealTimers();});
it('阅读页已提供曲名，引擎不再排重复大标题，收紧纸边距但保留原谱与字号',async()=>{
 const {engine}=setup(),score=prepared();(score.score as any).title='保留曲名';
 const loading=engine.activate(score,'compact',new AbortController().signal,()=>{}),api=fixture.apis[0];
 api.finish();await loading;
 expect(api.options.notation?.elements.get(0)).toBe(false);
 expect(api.options.display).toMatchObject({scale:1,padding:[20,12,20,12]});
 expect(api.options.display).toMatchObject({systemPaddingTop:4,systemPaddingBottom:18,effectBandPaddingBottom:3,stretchForce:.7});
 expect(api.options.display.resources.elementFonts.get('EffectLyrics')).toBe('18px "Microsoft YaHei", "PingFang SC", Arial, sans-serif');
 expect(api.options.display.resources.engravingSettings.tabLineSpacing).toBe(14);
 expect(api.options.display.lyricLinesPaddingBetween).toBe(12);
 expect(api.options.core.useWorkers).toBe(true);
 expect(score.score.title).toBe('保留曲名');
});
it('有歌词的谱由已配置的渲染器排在下方，使用真实字体度量且保留独立播放器',async()=>{
 const {engine}=setup(),score=prepared();
 (score.score as any).tracks[0].staves=[{bars:[{voices:[{beats:[{lyrics:['原创歌词']}]}]}]}];
 const loading=engine.activate(score,'lyrics',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
 expect(api.options.core.useWorkers).toBe(false);expect(api.options.player.enablePlayer).toBe(true);expect(fixture.apis).toHaveLength(1);
});
it('没有歌词但有和弦的谱同样使用统一谱行效果栏，不创建第二播放器',async()=>{
 const {engine}=setup(),score=prepared();
 (score.score as any).tracks[0].staves=[{bars:[{voices:[{beats:[{hasChord:true}]}]}]}];
 const loading=engine.activate(score,'chords',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
 expect(api.options.core.useWorkers).toBe(false);expect(fixture.apis).toHaveLength(1);
});
it('激活只等待自己的排版和音色，变速/定位/播放不创建第二播放器',async()=>{
 const {engine,states}=setup();const phases:string[]=[];const loading=engine.activate(prepared(),'one',new AbortController().signal,phase=>phases.push(phase));
 expect(states.at(-1).ready).toBe(false);fixture.apis[0].finish();await loading;
 expect(phases).toEqual(['rendering','preparingAudio']);expect(states.at(-1).ready).toBe(true);
 engine.play();engine.speed(1.25);engine.seekTime(400);engine.seekTick(35);engine.pause();expect(fixture.apis).toHaveLength(1);expect(engine.snapshot()).toMatchObject({sessionId:'one',tick:35,speed:1.25});
});
it('切谱后旧会话的播放/错误事件不能修改新界面',async()=>{
 const {engine,states,errors}=setup();let loading=engine.activate(prepared(),'old',new AbortController().signal,()=>{});const old=fixture.apis[0];old.finish();await loading;
 loading=engine.activate(prepared(),'new',new AbortController().signal,()=>{});fixture.apis[1].finish();await loading;const count=states.length;
 old.playerState=1;old.playerStateChanged.emit();old.error.emit({message:'旧错误'});old.playerPositionChanged.emit();expect(states).toHaveLength(count);expect(errors).toEqual([]);expect(old.destroyed).toBe(true);
});
it('变速后的进度与总时长都使用引擎实际演奏时间坐标',async()=>{
 const {engine,states}=setup();const loading=engine.activate(prepared(),'tempo',new AbortController().signal,()=>{});fixture.apis[0].finish();await loading;
 engine.speed(.5);fixture.apis[0].timePosition=500;fixture.apis[0].playerPositionChanged.emit({endTime:2000});
 expect(states.at(-1).position).toMatchObject({milliseconds:500,duration:2000});
});
it('取消首个激活会销毁播放器并移除未完成谱面',async()=>{
 const {engine,host}=setup();const loading=engine.activate(prepared(),'cancel',new AbortController().signal,()=>{});engine.cancel();
 await expect(loading).rejects.toThrow();expect(fixture.apis[0].destroyed).toBe(true);expect(host.childElementCount).toBe(0);
});
it('同步排版抛错也要清理会话与准备超时任务',async()=>{
 const {engine}=setup();fixture.setThrow(true);await expect(engine.activate(prepared(),'failure',new AbortController().signal,()=>{})).rejects.toThrow('同步排版失败');
 expect(fixture.apis[0].destroyed).toBe(true);expect(engine.snapshot()).toBeNull();
});
it('准备超时和外部取消均拒绝，不能留下活跃播放器',async()=>{
 vi.useFakeTimers();const {engine}=setup();let loading=engine.activate(prepared(),'timeout',new AbortController().signal,()=>{});const rejection=expect(loading).rejects.toThrow('超时');await vi.advanceTimersByTimeAsync(60001);await rejection;expect(engine.snapshot()).toBeNull();
 const controller=new AbortController();loading=engine.activate(prepared(),'abort',controller.signal,()=>{});controller.abort();await expect(loading).rejects.toThrow('取消');expect(engine.snapshot()).toBeNull();
});
const layoutRequest={sessionId:'layout',revision:2,width:480,height:600,scale:1.25,mode:'single' as const};
it('重排等待首次激活结束，同一播放器保留实际tick和变速',async()=>{
 const {engine}=setup();const loading=engine.activate(prepared(),'layout',new AbortController().signal,()=>{}),api=fixture.apis[0];
 const reflow=engine.requestLayout(layoutRequest);expect(api.renderCalls).toBe(1);api.finish();await loading;await Promise.resolve();
 engine.seekTick(42);engine.speed(.75);expect(api.renderCalls).toBe(2);api.finish();expect(await reflow).toMatchObject({sessionId:'layout',revision:2});
 expect(engine.snapshot()).toMatchObject({tick:42,speed:.75});expect(fixture.apis).toHaveLength(1);
});
it('重排关闭或出错必须settle，之后允许重试且不误销毁当前播放器',async()=>{
 const {engine}=setup();const loading=engine.activate(prepared(),'layout',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
 let reflow=engine.requestLayout(layoutRequest);await Promise.resolve();api.error.emit({message:'重排失败'});await expect(reflow).rejects.toThrow('重排失败');expect(api.destroyed).toBe(false);
 reflow=engine.requestLayout({...layoutRequest,revision:3});await Promise.resolve();engine.close();await expect(reflow).rejects.toThrow();expect(api.destroyed).toBe(true);
});
it('同步重排抛错不会锁住后续布局请求',async()=>{
 const {engine}=setup();const loading=engine.activate(prepared(),'layout',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
 fixture.setThrow(true);await expect(engine.requestLayout(layoutRequest)).rejects.toThrow('同步排版失败');fixture.setThrow(false);
 const reflow=engine.requestLayout({...layoutRequest,revision:3});await Promise.resolve();api.finish();expect((await reflow).revision).toBe(3);
});
