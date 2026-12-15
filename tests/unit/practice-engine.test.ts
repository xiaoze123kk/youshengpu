// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
const fixture=vi.hoisted(()=>{
 const apis:any[]=[];let throwRender=false;
 class Event {listeners=new Set<any>();on=(fn:any)=>this.listeners.add(fn);off=(fn:any)=>this.listeners.delete(fn);emit=(event?:any)=>this.listeners.forEach(fn=>fn(event));}
 class Api {
  error=new Event();playerReady=new Event();soundFontLoaded=new Event();midiLoaded=new Event();playerPositionChanged=new Event();playedBeatChanged=new Event();playerStateChanged=new Event();playerFinished=new Event();
  renderer:any={renderScore:vi.fn()};boundsLookup={};settings={display:{scale:1}};renderCalls=0;tickCache:any={masterBars:[{start:0,end:100,masterBar:{index:0}}],findBeat:()=>null,getBeatStart:()=>0};
  tickPosition=0;timePosition=0;isReadyForPlayback=false;playerState=0;playbackSpeed=1;destroyed=false;masterVolume=.8;metronomeVolume=.3;countInVolume=.2;
  snapOnPause=false;
  constructor(public host:HTMLElement,public options:any){apis.push(this);this.playerStateChanged.on(()=>{if(this.snapOnPause&&this.playerState===0)this.tickPosition=20;});}
  renderScore(score:any){this.renderer.renderScore(score,[0]);this.render();}
  render(){this.renderCalls++;this.host.append(document.createElement('svg'));if(throwRender)throw new Error('同步排版失败');}
  updateSettings(){}
  finish(systems:any[]=[]){this.renderer.output.publish({sessionId:this.renderer.output.session,revision:this.renderer.output.revision,systems,beats:[],fragments:[],width:300,height:300});this.isReadyForPlayback=true;this.midiLoaded.emit({endTime:1000});}
  play(){if(this.onPlay)this.onPlay();this.playerState=1;this.playerStateChanged.emit();}onPlay:(()=>void)|null=null;pause(){this.playerState=0;this.playerStateChanged.emit();}destroy(){this.destroyed=true;}
 }
 class Output {session='';revision=0;constructor(renderer:any,public publish:any){renderer.output=this;}begin(session:string,revision:number){this.session=session;this.revision=revision;}dispose(){}}
 return {apis,Api,Output,setThrow:(value:boolean)=>{throwRender=value;}};
});
vi.mock('@coderline/alphatab',()=>({AlphaTabApi:fixture.Api,Environment:{defaultRenderers:[{effectBands:[{effect:{effectId:'EffectLyrics'},mode:2},{effect:{effectId:'EffectChordNames',placementCategory:2},mode:2}]}]},StaveProfile:{Default:0,Tab:1},SystemsLayoutMode:{Automatic:0,UseModelLayout:1},NotationElement:{ScoreTitle:0,EffectLeftHandTap:40},synth:{PlayerState:{Playing:1}}}));
vi.mock('../../src/engine/alphatab/layout-output',()=>({LayoutOutput:fixture.Output}));
vi.mock('../../src/engine/alphatab/layout-notation',()=>({annotateLayout:(layout:unknown)=>layout}));
vi.mock('../../src/engine/alphatab/chord-tab-notation',()=>({ChordTabNotation:class {setScore(){}apply(){}dispose(){}}}));
vi.mock('../../src/engine/alphatab/strum-rendering',()=>({configureStrumRendering:vi.fn()}));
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
 expect(api.options.notation?.elements.get(0)).toBe(false);expect(api.options.notation?.elements.get(40)).toBe(false);
 expect(api.options.display).toMatchObject({scale:1,padding:[20,12,20,12]});
 expect(api.options.display).toMatchObject({systemPaddingTop:4,systemPaddingBottom:18,effectBandPaddingBottom:3,stretchForce:.7});
 expect(api.options.display.resources.elementFonts.get('EffectLyrics')).toBe('18px "SimSun", "Songti SC", "Noto Serif CJK SC", serif');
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
it('无歌词及和弦图的扫弦谱也使用已配置的渲染器，保留唯一播放器',async()=>{
 const {engine}=setup(),score=prepared();
 (score.score as any).tracks[0].staves=[{bars:[{voices:[{beats:[{brushType:2}]}]}]}];
 const loading=engine.activate(score,'strums',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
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
it('连续指针携带引擎本遍起止tick和实际下一拍，跳转前只走到当前拍末端',async()=>{
 const {engine,states}=setup(),loading=engine.activate(prepared(),'cursor',new AbortController().signal,()=>{}),api=fixture.apis[0];
 const lookup={beat:{id:10,index:0,voice:{index:0,bar:{staff:{index:0}}}},start:200,end:300,nextBeat:{beat:{id:11}},cursorMode:1};
 api.tickCache.findBeat=()=>lookup;api.tickPosition=250;api.finish();await loading;
 expect(states.at(-1).position.playbackCursor).toEqual({beatId:'10',startTick:200,endTick:300,nextBeatId:'11'});
 lookup.cursorMode=3;api.playerPositionChanged.emit({endTime:1000});
 expect(states.at(-1).position.playbackCursor).toEqual({beatId:'10',startTick:200,endTick:300});
 lookup.cursorMode=1;lookup.nextBeat=null as any;api.playerPositionChanged.emit({endTime:1000});expect(states.at(-1).position.playbackCursor.nextBeatId).toBeUndefined();
 lookup.end=200;api.playerPositionChanged.emit({endTime:1000});expect(states.at(-1).position.playbackCursor).toBeUndefined();
 lookup.start=NaN;api.playerPositionChanged.emit({endTime:1000});expect(states.at(-1).position.playbackCursor).toBeUndefined();
 lookup.start=200;lookup.end=NaN;api.playerPositionChanged.emit({endTime:1000});expect(states.at(-1).position.playbackCursor).toBeUndefined();
});
it('弹唱在启动前完全静音，暂停继续与恢复保留运行方式，听谱显式恢复音量',async()=>{
 const {engine,states}=setup();const loading=engine.activate(prepared(),'silent',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
 api.onPlay=()=>expect([api.masterVolume,api.metronomeVolume,api.countInVolume]).toEqual([0,0,0]);
 engine.startSingAlong();expect(states.at(-1)).toMatchObject({transport:'singAlong',playing:true});
 engine.speed(.75);engine.seekTick(42);engine.pause();engine.startSingAlong();engine.pause();
 const snapshot=engine.snapshot()!;expect(snapshot).toMatchObject({transport:'singAlong',tick:42,speed:.75});
 const restoring=engine.restore(snapshot,new AbortController().signal),restored=fixture.apis[1];restored.finish();await restoring;
 expect([restored.masterVolume,restored.metronomeVolume,restored.countInVolume]).toEqual([0,0,0]);
 expect(states.at(-1)).toMatchObject({transport:'singAlong',playing:false});engine.play();expect(restored.masterVolume).toBe(.8);
 expect(states.at(-1).transport).toBe('audible');
});
it('重复小节和人声简谱按指定轮次定位，非法定位不移动，曲终重开从头',async()=>{
 const {engine,states}=setup(),p=prepared(),beat={id:10,playbackStart:20},first={id:11,playbackStart:0};
 (p.score as any).tracks[0].staves=[{bars:[{index:0,voices:[{beats:[first,beat]}]}]}];
 p.displayScore={...p.score,tracks:[{staves:[{bars:[]},{bars:[{index:0,voices:[{beats:[{id:20,playbackStart:40}]}]}]}]}]} as any;
 const loading=engine.activate(p,'repeat',new AbortController().signal,()=>{}),api=fixture.apis[0];
 api.tickCache.masterBars=[{start:0,end:100,masterBar:{index:0}},{start:100,end:200,masterBar:{index:1}},{start:200,end:300,masterBar:{index:0}}];
 api.tickCache.getBeatStart=(b:any)=>b.playbackStart;api.finish();await loading;
 expect(engine.performances(0)).toHaveLength(2);engine.seekBeat('10',1);expect(api.tickPosition).toBe(220);
 expect(states.at(-1).position).toMatchObject({barIndex:0,occurrenceIndex:1,performanceIndex:2});
 engine.seekBeat('20',1);expect(api.tickPosition).toBe(240);engine.seekBeat('20',9);expect(api.tickPosition).toBe(240);
 engine.startSingAlong();api.tickPosition=0;api.playerFinished.emit();expect(states.at(-1)).toMatchObject({finished:true,playing:false,position:{barIndex:0,performanceIndex:2,playbackTick:299}});
 engine.startSingAlong();expect(api.tickPosition).toBe(0);expect(states.at(-1).finished).toBe(false);
});
it('简谱仅替换渲染输入，点击独立旋律节拍按原小节时间定位，重排不创建第二播放器',async()=>{
 const {engine}=setup(),p=prepared(),first={id:10,playbackStart:0},melody={id:20,playbackStart:240};
 (p.score as any).tracks[0].staves=[{bars:[{voices:[{beats:[first]}]}]}];
 p.displayScore={...p.score,tracks:[{staves:[{bars:[]},{bars:[{index:0,voices:[{beats:[melody]}]}]}]}]} as any;
 const loading=engine.activate(p,'melody',new AbortController().signal,()=>{}),api=fixture.apis[0];api.tickCache.masterBars=[{start:1000,end:2000,masterBar:{index:0}}];api.tickCache.getBeatStart=()=>1000;api.finish();await loading;
 expect(api.options.display.staveProfile).toBe(0);expect(api.options.core.useWorkers).toBe(false);
 expect(api.renderer.renderScore).not.toBeUndefined();engine.seekBeat('20');expect(api.tickPosition).toBe(1240);
 engine.seekBeat('missing');expect(api.tickPosition).toBe(1240);expect(fixture.apis).toHaveLength(1);
 const reflow=engine.requestLayout({...layoutRequest,sessionId:'melody'});await Promise.resolve();api.finish();await reflow;expect(api.tickPosition).toBe(1240);
});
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
it('打开不为离线预加载音频模块，播放器自身就绪即可阅读和播放',async()=>{
 const {engine,states}=setup(),loading=engine.activate(prepared(),'no-preload',new AbortController().signal,()=>{}),api=fixture.apis[0],load=vi.fn(()=>new Promise(()=>{}));
 api._player={instance:{_output:{context:{},_loadWorklet:load}}};api.finish();await loading;expect(states.at(-1).ready).toBe(true);expect(load).not.toHaveBeenCalled();
});
it('未打开曲谱、已取消和非法输入不启动播放器或写入位置',async()=>{
 const {engine,states}=setup();engine.play();engine.startSingAlong();engine.pause();engine.seekBeat('missing');engine.seekTime(0);engine.seekTick(0);expect(engine.performances(0)).toEqual([]);
 for(const value of [0,.1,2.1,Number.NaN])expect(()=>engine.speed(value)).toThrow('25%');engine.speed(.5);expect(states.at(-1).speed).toBe(.5);
 const abort=new AbortController();abort.abort();await expect(engine.activate(prepared(),'aborted',abort.signal,()=>{})).rejects.toThrow('取消');
 await expect(engine.requestLayout(layoutRequest)).rejects.toThrow('过期');
 const loading=engine.activate(prepared(),'inputs',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
 engine.seekTick(42);engine.seekTick(-1);engine.seekTick(Number.NaN);expect(api.tickPosition).toBe(42);
 engine.seekTime(300);engine.seekTime(-1);engine.seekTime(Number.NaN);expect(api.timePosition).toBe(300);
 engine.startSingAlong();engine.play();expect(states.at(-1)).toMatchObject({transport:'audible',playing:true});expect(api.masterVolume).toBe(.8);
});
it('位置来自引擎节拍；空演奏表有安全位置，迟到事件不能改关闭会话',async()=>{
 const {engine,states}=setup(),loading=engine.activate(prepared(),'positions',new AbortController().signal,()=>{}),api=fixture.apis[0];
 api.tickCache.findBeat=()=>({beat:{voice:{bar:{staff:{index:1}},index:2},index:3}});api.finish();await loading;
 expect(states.at(-1).position).toMatchObject({staffIndex:1,voiceIndex:2,beatIndex:3});
 api.tickCache=null;api.midiLoaded.emit({endTime:1000});expect(engine.performances(0)).toEqual([]);api.playerPositionChanged.emit({endTime:1000});
 expect(states.at(-1).position).toMatchObject({barIndex:0,occurrenceIndex:0,performanceIndex:0});
 engine.close();const count=states.length;api.playerFinished.emit();api.midiLoaded.emit({endTime:1});api.playerPositionChanged.emit({endTime:1});api.soundFontLoaded.emit();
 api.renderer.output.publish({});expect(states).toHaveLength(count);
});
it('并发和取消中的排版请求均结束，非Error异常可报告和重试',async()=>{
 const {engine}=setup(),loading=engine.activate(prepared(),'layout',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
 const reflow=engine.requestLayout(layoutRequest);await Promise.resolve();await expect(engine.requestLayout(layoutRequest)).rejects.toThrow('尚未结束');api.finish();await reflow;
 const render=vi.spyOn(api,'render').mockImplementationOnce(()=>{throw '排版字符串异常';});await expect(engine.requestLayout(layoutRequest)).rejects.toThrow('字符串异常');render.mockRestore();
 engine.cancel();const pending=engine.activate(prepared(),'layout',new AbortController().signal,()=>{}),request=engine.requestLayout(layoutRequest);engine.cancel();
 const results=await Promise.allSettled([pending,request]);expect(results.every(r=>r.status==='rejected')).toBe(true);
 const spy=vi.spyOn(fixture.Api.prototype,'renderScore').mockImplementationOnce(()=>{throw '激活字符串异常';});await expect(engine.activate(prepared(),'throw',new AbortController().signal,()=>{})).rejects.toThrow('字符串异常');spy.mockRestore();
});
it('引擎暂停时错误回到首遍节拍也会恢复精确tick，迟到的复位事件不覆盖轮次',async()=>{
 const {engine,states}=setup(),loading=engine.activate(prepared(),'pause-repeat',new AbortController().signal,()=>{}),api=fixture.apis[0];
 api.tickCache.masterBars=[{start:0,end:100,masterBar:{index:0}},{start:100,end:200,masterBar:{index:1}},{start:200,end:300,masterBar:{index:0}}];api.finish();await loading;
 api.snapOnPause=true;engine.seekTick(240);engine.startSingAlong();engine.pause();expect(api.tickPosition).toBe(240);
 api.tickPosition=20;api.playerPositionChanged.emit({currentTick:20,endTime:1000});api.playedBeatChanged.emit();
 expect(states.at(-1).position).toMatchObject({playbackTick:240,occurrenceIndex:1});expect(engine.snapshot()?.tick).toBe(240);
 api.tickPosition=240;api.playerPositionChanged.emit({currentTick:240,endTime:1000});engine.startSingAlong();
 expect(states.at(-1).position.occurrenceIndex).toBe(1);expect(fixture.apis).toHaveLength(1);
});
it('暂停应答前重新定位采用最新目标，时间定位拒绝迟到位置事件',async()=>{
 const {engine,states}=setup(),loading=engine.activate(prepared(),'pending',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
 api.pause=()=>{api.playerState=0;};engine.startSingAlong();engine.pause();engine.pause();engine.seekTick(70);api.snapOnPause=true;api.playerStateChanged.emit();expect(api.tickPosition).toBe(70);
 api.playerPositionChanged.emit({currentTick:Number.NaN,endTime:1000});expect(engine.snapshot()?.tick).toBe(70);
 api.tickPosition=70;api.playerPositionChanged.emit({currentTick:70,endTime:1000});expect(states.at(-1).position.playbackTick).toBe(70);
 engine.startSingAlong();engine.pause();engine.seekTime(400);api.playerStateChanged.emit();expect(api.timePosition).toBe(400);
 api.timePosition=200;api.playerPositionChanged.emit({currentTime:200,endTime:1000});expect(states.at(-1).position.milliseconds).toBe(400);
 api.playerPositionChanged.emit({currentTime:Number.NaN,endTime:1000});api.timePosition=400;api.playerPositionChanged.emit({currentTime:400,endTime:1000});expect(states.at(-1).position.milliseconds).toBe(400);
 api.tickCache.masterBars=[];api.midiLoaded.emit({endTime:1000});api.playerFinished.emit();expect(states.at(-1).position.milliseconds).toBe(1000);
 const ended=engine.snapshot()!,restore=engine.restore(ended,new AbortController().signal);fixture.apis[1].finish();await restore;expect(states.at(-1)).toMatchObject({finished:true,playing:false,position:{milliseconds:1000}});
});
it('运行中的引擎报错立即暂停静音跟谱并保留音乐位置',async()=>{
 const {engine,states,errors}=setup(),loading=engine.activate(prepared(),'runtime-error',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
 engine.seekTick(40);engine.startSingAlong();api.error.emit({message:'音频运行异常'});
 expect(states.at(-1)).toMatchObject({transport:'singAlong',playing:false,position:{playbackTick:40}});expect(errors).toEqual(['音频运行异常']);
});
it('连续跟谱读取当前会话同一份展开演奏顺序，关闭后不遗留旧路线',async()=>{
 const {engine}=setup();expect(engine.performanceOrder()).toEqual([]);
 const loading=engine.activate(prepared(),'continuous',new AbortController().signal,()=>{}),api=fixture.apis[0];api.finish();await loading;
 const order=engine.performanceOrder();expect(order.length).toBeGreaterThan(0);expect(engine.performanceOrder()).toBe(order);
 expect(engine.performances(order[0].barIndex)).toContainEqual(order[0]);engine.close();expect(engine.performanceOrder()).toEqual([]);
});

it('连续滚动先保留自然分行，再按反复边界分行；退出恢复，唯一播放器及tick不变',async()=>{
 const {engine}=setup(),score=prepared(),loading=engine.activate(score,'layout',new AbortController().signal,()=>{}),api=fixture.apis[0];
 api.tickCache.masterBars=[0,1,2,0,1,3].map((index,i)=>({start:i*100,end:(i+1)*100,masterBar:{index}}));
 api.tickPosition=120;api.finish();await loading;
 const rows=[{index:0,top:0,bottom:200,barIndices:[0,1,2,3]}];
 const request=engine.requestLayout({...layoutRequest,flow:'scroll-route'});await Promise.resolve();api.finish(rows);
 await Promise.resolve();await Promise.resolve();
 expect(api.settings.display.systemsLayoutMode).toBe(1);
 expect((score.score as any).tracks[0].systemsLayout).toEqual([2,1,1]);
 api.finish([{...rows[0],barIndices:[0,1]},{index:1,top:200,bottom:400,barIndices:[2]},{index:2,top:400,bottom:600,barIndices:[3]}]);
 expect((await request).systems).toHaveLength(3);
 expect((score.score as any).tracks[0].systemsLayout).toBeUndefined();
 expect(api.tickPosition).toBe(120);expect(fixture.apis).toHaveLength(1);
 const normal=engine.requestLayout({...layoutRequest,revision:3,flow:'normal'});await Promise.resolve();api.finish(rows);await normal;
 expect(api.settings.display.systemsLayoutMode).toBe(0);
});
