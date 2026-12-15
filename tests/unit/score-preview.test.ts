// @vitest-environment jsdom
import {it,expect,vi,beforeEach} from 'vitest';
const mocks=vi.hoisted(()=>({render:vi.fn(),destroy:vi.fn(),output:vi.fn(),annotate:vi.fn((layout:unknown)=>layout),prepare:vi.fn(),api:null as any,complete:null as any}));
vi.mock('@coderline/alphatab',()=>({AlphaTabApi:class{renderer={};boundsLookup={};settings:any;error={on:vi.fn()};constructor(host:HTMLElement,settings:any){this.settings=settings;mocks.api=this;}renderScore=mocks.render;destroy=mocks.destroy;},Environment:{},NotationElement:{ScoreTitle:1},StaveProfile:{Default:0,Tab:1}}));
vi.mock('../../src/engine/alphatab/prepare-score',()=>({prepareScore:mocks.prepare}));
vi.mock('../../src/engine/alphatab/layout-output',()=>({LayoutOutput:class{constructor(renderer:unknown,publish:any){mocks.complete=publish;}begin=mocks.output;dispose=vi.fn();}}));
vi.mock('../../src/engine/alphatab/layout-notation',()=>({annotateLayout:mocks.annotate}));
vi.mock('../../src/engine/alphatab/lyric-rendering',()=>({configureLyricRendering:vi.fn()}));
vi.mock('../../src/engine/alphatab/chord-rendering',()=>({configureChordRendering:vi.fn()}));
vi.mock('../../src/engine/alphatab/strum-rendering',()=>({configureStrumRendering:vi.fn()}));
vi.mock('../../src/engine/alphatab/display-score',()=>({bindDisplayScore:vi.fn()}));
import {renderScorePreview,renderScoreGraphic,describeLibraryScore} from '../../src/engine/alphatab/score-preview';
import {bindDisplayScore} from '../../src/engine/alphatab/display-score';
import {minimalColumns,packageBytes,sourceBytes} from '../fixtures/yopu';
const stored={bytes:new Uint8Array([1]),document:{originalName:'a.gp'}} as any;
it('完整导出关闭播放器、包含全部小节，缺失小节拒绝交付',async()=>{
 mocks.prepare.mockReturnValue({prepared:{selectedTrack:0,score:{stylesheet:{}},summary:{barCount:2}}});
 const result=renderScoreGraphic(stored,703,new AbortController().signal);expect(mocks.api.settings.display.barCount).toBe(-1);expect(mocks.api.settings.player.enablePlayer).toBe(false);mocks.complete({width:703,height:500,systems:[{barIndices:[0,1]}],fragments:[]});expect((await result).layout.systems).toHaveLength(1);
 const missing=renderScoreGraphic(stored,703,new AbortController().signal);mocks.complete({width:703,height:500,systems:[{barIndices:[0]}],fragments:[]});await expect(missing).rejects.toThrow('排版不完整');
});
beforeEach(()=>{vi.resetAllMocks();mocks.annotate.mockImplementation((layout:unknown)=>layout);mocks.prepare.mockReturnValue({prepared:{selectedTrack:0,score:{artist:' 周杰伦 ',stylesheet:{},tracks:[{staves:[]}]}}});});
it('歌手来自真实模型，缺失时不编造',()=>{
 expect(describeLibraryScore(stored)).toEqual({artist:'周杰伦'});mocks.prepare.mockReturnValueOnce({prepared:{score:{artist:''}}});expect(describeLibraryScore(stored)).toEqual({});
});
it('有谱么歌手保存在来源包元数据时仍可提取',()=>{
 const bytes=packageBytes(sourceBytes(minimalColumns(),['Cmaj7'])),data=JSON.parse(new TextDecoder().decode(bytes));data.metadata.artist='周杰伦';
 mocks.prepare.mockReturnValueOnce({prepared:{score:{artist:''}}});
 expect(describeLibraryScore({bytes:new TextEncoder().encode(JSON.stringify(data)),document:{originalName:'source.yopu.json'}} as any)).toEqual({artist:'周杰伦'});
});
it('只渲染开头四个完整小节，关闭音频并清理独立渲染器',async()=>{
 const result=renderScorePreview(stored,960,new AbortController().signal);
 expect(mocks.api.settings.player.enablePlayer).toBe(false);expect(mocks.api.settings.display).toMatchObject({startBar:1,barCount:4});
 mocks.complete({width:960,height:200,fragments:[{bounds:{x:0,y:10,width:960,height:190},svg:'<svg><text>真实谱</text></svg>'}]});
 expect(await result).toEqual({width:960,height:200,svg:expect.stringContaining('真实谱')});expect(mocks.destroy).toHaveBeenCalledOnce();
});
it('图片预览携带音乐字体，离开页面样式后节拍和谱号仍可显示',async()=>{
 const result=renderScorePreview(stored,960,new AbortController().signal);mocks.complete({width:960,height:100,fragments:[]});
 expect((await result).svg).toContain('@font-face');
});
it('分片总高度只含标题时仍按真实谱面分片边界完整显示',async()=>{
 const result=renderScorePreview(stored,960,new AbortController().signal);
 mocks.complete({width:960,height:21,fragments:[{bounds:{x:0,y:21,width:960,height:324},svg:'<svg><path/></svg>'}]});
 expect((await result).height).toBe(345);
});
it('开始前和排版中取消均拒绝，排版错误也销毁实例',async()=>{
 const before=new AbortController();before.abort();await expect(renderScorePreview(stored,960,before.signal)).rejects.toThrow('取消');
 const during=new AbortController();const result=renderScorePreview(stored,960,during.signal);during.abort();await expect(result).rejects.toThrow('取消');expect(mocks.destroy).toHaveBeenCalledOnce();
 const failure=renderScorePreview(stored,960,new AbortController().signal);mocks.api.error.on.mock.calls[0][0]({message:'排版失败'});await expect(failure).rejects.toThrow('排版失败');
});
it('独立显示模型保留简谱歌词，迟到回调不会重复完成',async()=>{
 const score={stylesheet:{},tracks:[]},display={stylesheet:{},tracks:[]};mocks.prepare.mockReturnValueOnce({prepared:{score,displayScore:display,selectedTrack:0}});
 const controller=new AbortController(),result=renderScorePreview(stored,480,controller.signal);
 expect(bindDisplayScore).toHaveBeenCalledWith(mocks.api.renderer,score,display);expect(mocks.api.settings.display.staveProfile).toBe(0);
 mocks.api.settings.display.resources.engravingSettings.musicFontSize=32;
 mocks.complete({width:480,height:100,fragments:[]});expect((await result).svg).toContain('font-size:32px');
 mocks.api.error.on.mock.calls[0][0]({message:'late'});mocks.complete({});expect(mocks.destroy).toHaveBeenCalledOnce();
});
it('同步渲染、几何处理失败及超时均清理实例',async()=>{
 for(const error of [new Error('render'),'raw']){
  mocks.render.mockImplementationOnce(()=>{throw error;});await expect(renderScorePreview(stored,960,new AbortController().signal)).rejects.toThrow(error instanceof Error?'render':'预览生成失败');
 }
 for(const error of [new Error('geometry'),'raw']){
  mocks.annotate.mockImplementationOnce(()=>{throw error;});const result=renderScorePreview(stored,960,new AbortController().signal);mocks.complete({});await expect(result).rejects.toThrow(error instanceof Error?'geometry':'预览生成失败');
 }
 vi.useFakeTimers();try{const result=renderScorePreview(stored,960,new AbortController().signal);const failed=expect(result).rejects.toThrow('超时');await vi.advanceTimersByTimeAsync(30000);await failed;}finally{vi.useRealTimers();}
});
it('有谱么元数据歌手缺失或类型错误时回退到真实模型字段',()=>{
 const data=JSON.parse(new TextDecoder().decode(packageBytes(sourceBytes(minimalColumns(),['Cmaj7']))));
 for(const artist of [undefined,42,' ']){data.metadata.artist=artist;expect(describeLibraryScore({bytes:new TextEncoder().encode(JSON.stringify(data)),document:{originalName:'source.json'}} as any)).toEqual({artist:'周杰伦'});}
});
