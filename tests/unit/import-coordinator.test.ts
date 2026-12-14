import {it,expect,vi} from 'vitest';
import type {ImportState,ScoreDocument,SelectedFile,SourceRequest} from '../../src/core/contracts';
import {ImportCoordinator} from '../../src/application/import-coordinator';
import {createYopuPackage} from '../../src/sources/yopu/package';

const deferred=<T>()=>{let resolve!:(value:T)=>void,reject!:(error:unknown)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const file:SelectedFile={ref:'opaque-ref',displayName:'曲谱.gp5',size:3};
const document:ScoreDocument={schemaVersion:1,id:`gp-${'a'.repeat(64)}`,title:'曲谱',format:'guitar-pro',originalName:file.displayName,originalRef:'scores/original.bin',sha256:'a'.repeat(64),parserVersion:'1',importedAt:'2026-12-10T00:00:00.000Z',source:{kind:'local',originalName:file.displayName},capabilities:{canRender:true,canPlay:true}};
const response={sourceId:'6PMV0bzp',metadata:{id:'6PMV0bzp',title:'曲谱',format:'gp',totalBarNum:99,trailerBarNum:27},score:Uint8Array.of(1,2,3)};
function setup(){
 const states:ImportState[]=[],events:string[]=[];
 const files={selectScore:vi.fn(async()=>file as SelectedFile|null),readBytes:vi.fn(async(_file:SelectedFile,_signal:AbortSignal):Promise<Uint8Array>=>Uint8Array.of(1,2,3))};
 const sources={importScore:vi.fn(async(_request:SourceRequest,_signal:AbortSignal)=>response),cancel:vi.fn(async(_operationId:string)=>{})};
 const repository={save:vi.fn(async(original:{bytes:Uint8Array})=>{events.push('commit');return {document,bytes:original.bytes,duplicate:false};}),read:vi.fn(async(_id:string):Promise<{document:ScoreDocument;bytes:Uint8Array}>=>({document,bytes:Uint8Array.of(1,2,3)})),markUnavailable:vi.fn(async(_id:string,_reason:string)=>{})};
 const hooks={prepare:vi.fn(async(_bytes:Uint8Array,_name:string,_metadata:Record<string,unknown>|undefined,_signal:AbortSignal)=>({prepared:'prepared',title:'曲谱',barCount:99,capabilities:{canRender:true,canPlay:true}})),
  snapshot:vi.fn(()=> 'old snapshot' as string|null),activate:vi.fn(async(_prepared:string,_sessionId:string,_signal:AbortSignal,phase:(value:'rendering'|'preparingAudio')=>void)=>{events.push('activate');phase('preparingAudio');}),restore:vi.fn(async()=>{events.push('restore');}),cancel:vi.fn()};
 const coordinator=new ImportCoordinator({files,sources,repository,hooks,publish:(state:ImportState)=>states.push(state),token:()=> 'test-token'});
 return {coordinator,states,events,files,sources,repository,hooks};
}
it('文件读取、纯prepare、保存commit、渲染音频按序到ready且不在预备时动旧谱',async()=>{
 const s=setup();await s.coordinator.importFile();
 expect(s.states.map(x=>x.phase)).toEqual(['reading','validating','saving','rendering','preparingAudio','ready']);
 expect(s.events).toEqual(['commit','activate']);expect(s.hooks.restore).not.toHaveBeenCalled();expect(s.states.at(-1)?.document).toBe(document);
 expect(s.files.readBytes.mock.calls[0][0]).toEqual(file);
});
it.each(['file','source'] as const)('重复%s导入明确返回重复结果，不重建播放器或改变当前阅读会话',async kind=>{
 const s=setup();s.repository.save.mockResolvedValueOnce({document,bytes:Uint8Array.of(1,2,3),duplicate:true});
 if(kind==='file')await s.coordinator.importFile();else await s.coordinator.importYopu('https://yopu.co/view/6PMV0bzp');
 expect(s.states.at(-1)).toMatchObject({phase:'ready',document,duplicate:true});
 expect(s.hooks.activate).not.toHaveBeenCalled();expect(s.hooks.snapshot).not.toHaveBeenCalled();expect(s.hooks.restore).not.toHaveBeenCalled();
 expect(s.states.map(state=>state.phase)).toEqual(['reading','validating','saving','ready']);
});
it('取消选框、验证不支持、保存失败维持旧谱；无名称和超大文件不分配字节',async()=>{
 const s=setup();s.files.selectScore.mockResolvedValueOnce(null);await s.coordinator.importFile();expect(s.states.at(-1)?.phase).toBe('cancelled');
 s.files.selectScore.mockResolvedValueOnce({...file,size:20971521});await s.coordinator.importFile();expect(s.states.at(-1)?.error).toContain('20 MB');expect(s.files.readBytes).not.toHaveBeenCalled();
 s.files.selectScore.mockResolvedValueOnce({...file,displayName:''});await s.coordinator.importFile();expect(s.states.at(-1)?.phase).toBe('failed');
 s.hooks.prepare.mockRejectedValueOnce(new Error('损坏文件'));await s.coordinator.importFile();expect(s.repository.save).not.toHaveBeenCalled();
 s.repository.save.mockRejectedValueOnce(new Error('磁盘已满'));await s.coordinator.importFile();expect(s.states.at(-1)?.error).toBe('磁盘已满');
 expect(s.hooks.snapshot).not.toHaveBeenCalled();expect(s.hooks.restore).not.toHaveBeenCalled();
});
it('来源响应封装完整版本包并校验声明总小节，预览绝不保存',async()=>{
 const s=setup();await s.coordinator.importYopu('https://yoopu.me/view/6PMV0bzp?share=1');
 const packed=s.repository.save.mock.calls[0][0];expect(packed.bytes).toEqual(createYopuPackage(response));
 expect(s.sources.importScore.mock.calls[0][0]).toEqual({operationId:'import-1-test-token',sourceId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'});
 expect(s.hooks.prepare.mock.calls[0][2]).toEqual(response.metadata);
 s.hooks.prepare.mockResolvedValueOnce({prepared:'preview',title:'曲谱',barCount:27,capabilities:{canRender:true,canPlay:true}});
 await s.coordinator.importYopu('https://yopu.co/view/6PMV0bzp');expect(s.states.at(-1)?.error).toContain('预览');expect(s.repository.save).toHaveBeenCalledTimes(1);
});
it('非法来源、ID不符、空或过大字节、无播放时序和非法扩展都失败',async()=>{
 const s=setup();await s.coordinator.importYopu('http://outside/');expect(s.sources.importScore).not.toHaveBeenCalled();
 s.sources.importScore.mockResolvedValueOnce({...response,sourceId:'abcdefgh'});await s.coordinator.importYopu('https://yopu.co/view/6PMV0bzp');expect(s.states.at(-1)?.phase).toBe('failed');
 for(const bytes of [new Uint8Array(),new Uint8Array(20971521)]){s.files.readBytes.mockResolvedValueOnce(bytes);await s.coordinator.importFile();expect(s.states.at(-1)?.phase).toBe('failed');}
 s.files.selectScore.mockResolvedValueOnce({...file,displayName:'song.pdf'});await s.coordinator.importFile();expect(s.states.at(-1)?.error).toContain('格式');
 s.hooks.prepare.mockResolvedValueOnce({prepared:'no timing',title:'曲谱',barCount:99,capabilities:{canRender:true,canPlay:false}});await s.coordinator.importFile();expect(s.states.at(-1)?.error).toContain('播放');
 expect(s.repository.save).not.toHaveBeenCalled();
});
it('本地版本包和重启保存项沿相同校验打开，已保存不重复写入',async()=>{
 const s=setup(),bytes=createYopuPackage(response);s.files.selectScore.mockResolvedValueOnce({...file,displayName:'download.json'});s.files.readBytes.mockResolvedValueOnce(bytes);
 await s.coordinator.importFile();expect(s.hooks.prepare.mock.calls[0][2]).toEqual(response.metadata);
 s.repository.read.mockResolvedValueOnce({document:{...document,format:'yopu'},bytes});await s.coordinator.openSaved(document.id);
 expect(s.hooks.prepare).toHaveBeenCalledTimes(2);expect(s.repository.save).toHaveBeenCalledTimes(1);expect(s.states.at(-1)?.phase).toBe('ready');
 s.repository.read.mockRejectedValueOnce('unavailable');await s.coordinator.openSaved(document.id);expect(s.states.at(-1)?.phase).toBe('failed');
});
it('commit后打开失败保留正式document并暂停恢复旧谱，恢复失败也明确报告',async()=>{
 const s=setup();s.hooks.activate.mockRejectedValueOnce(new Error('音色加载失败'));await s.coordinator.importFile();
 expect(s.events).toEqual(['commit','restore']);expect(s.states.at(-1)).toMatchObject({phase:'failed',document,error:expect.stringContaining('已保存')});expect(s.hooks.restore).toHaveBeenCalledWith('old snapshot',expect.any(AbortSignal));
 s.hooks.activate.mockRejectedValueOnce('failure');s.hooks.restore.mockRejectedValueOnce(new Error('恢复异常'));await s.coordinator.importFile();expect(s.states.at(-1)?.error).toContain('恢复异常');
 s.hooks.snapshot.mockReturnValueOnce(null);s.hooks.activate.mockRejectedValueOnce(new Error('首次打开失败'));await s.coordinator.importFile();expect(s.hooks.restore).toHaveBeenCalledTimes(2);
});
it('旧读取与旧prepare迟到无法覆盖新任务；显式取消和dispose后迟到无激活',async()=>{
 const s=setup(),read=deferred<Uint8Array>();s.files.readBytes.mockReturnValueOnce(read.promise);const first=s.coordinator.importFile();await vi.waitFor(()=>expect(s.files.readBytes).toHaveBeenCalledTimes(1));
 await s.coordinator.importFile();const ready=s.states.at(-1);read.resolve(Uint8Array.of(8));await first;expect(s.states.at(-1)).toBe(ready);expect(s.repository.save).toHaveBeenCalledTimes(1);
 const prepare=deferred<Awaited<ReturnType<typeof s.hooks.prepare>>>();s.hooks.prepare.mockReturnValueOnce(prepare.promise);const pending=s.coordinator.importFile();await vi.waitFor(()=>expect(s.hooks.prepare).toHaveBeenCalledTimes(2));s.coordinator.cancel();prepare.resolve({prepared:'late',title:'late',barCount:1,capabilities:{canRender:true,canPlay:true}});await pending;expect(s.states.at(-1)?.phase).toBe('cancelled');
 s.coordinator.dispose();const count=s.states.length;await s.coordinator.importFile();expect(s.states).toHaveLength(count);
});
it('commit中取消后仍展示已保存，来源取消只释放自己的operation',async()=>{
 const s=setup(),saved=deferred<Awaited<ReturnType<typeof s.repository.save>>>();s.repository.save.mockReturnValueOnce(saved.promise);
 const run=s.coordinator.importYopu('https://yopu.co/view/6PMV0bzp');await vi.waitFor(()=>expect(s.repository.save).toHaveBeenCalledTimes(1));s.coordinator.cancel();saved.resolve({document,bytes:Uint8Array.of(1),duplicate:false});await run;
 expect(s.states.at(-1)).toMatchObject({phase:'cancelled',document,error:expect.stringContaining('已保存')});expect(s.hooks.activate).not.toHaveBeenCalled();expect(s.sources.cancel).toHaveBeenCalledWith('import-1-test-token');
});
it('被取消的旧activate先恢复旧谱，后一个任务才激活，旧音频回调不更新状态',async()=>{
 const s=setup(),activation=deferred<void>();let latePhase!:(phase:'rendering'|'preparingAudio')=>void;
 s.hooks.activate.mockImplementationOnce(async(_p,_id,_signal,phase)=>{latePhase=phase;await activation.promise;});
 const first=s.coordinator.importFile();await vi.waitFor(()=>expect(s.hooks.activate).toHaveBeenCalledTimes(1));
 const second=s.coordinator.importFile();await vi.waitFor(()=>expect(s.repository.save).toHaveBeenCalledTimes(2));expect(s.hooks.activate).toHaveBeenCalledTimes(1);
 latePhase('preparingAudio');expect(s.states.at(-1)?.operationId).toBe(2);activation.resolve();await Promise.all([first,second]);
 expect(s.events).toEqual(['commit','commit','restore','activate']);expect(s.states.at(-1)).toMatchObject({phase:'ready',operationId:2});expect(s.hooks.cancel).toHaveBeenCalled();
});
it('ready后的音频迟到回调不能回退状态；已存原内容无法prepare时标记不可用',async()=>{
 const s=setup();let phase!:(value:'rendering'|'preparingAudio')=>void;
 s.hooks.activate.mockImplementationOnce(async(_p,_id,_signal,onPhase)=>{phase=onPhase;});
 await s.coordinator.importFile();const ready=s.states.at(-1);phase('preparingAudio');expect(s.states.at(-1)).toBe(ready);
 s.hooks.prepare.mockRejectedValueOnce(new Error('不支持的源音符'));await s.coordinator.openSaved(document.id);
 expect(s.repository.markUnavailable).toHaveBeenCalledWith(document.id,expect.stringContaining('不支持的源音符'));
});
it('未开始取消、重复dispose、元数据无效、默认operation token与来源释放异常均安全',async()=>{
 const s=setup();s.coordinator.cancel();expect(s.states).toEqual([]);
 s.files.selectScore.mockResolvedValueOnce({...file,size:-1});await s.coordinator.importFile();expect(s.states.at(-1)?.error).toContain('大小');
 const coordinator=new ImportCoordinator({...s,token:undefined,publish:(state:ImportState)=>s.states.push(state)});
 s.sources.cancel.mockRejectedValueOnce(new Error('native close failed'));await coordinator.importYopu('https://yopu.co/view/6PMV0bzp');
 const request=s.sources.importScore.mock.calls[0][0];expect(request.operationId).toMatch(/^import-1-[\da-f-]+$/);
 coordinator.cancel();expect(s.states.at(-1)?.error).toContain('已保存');coordinator.dispose();coordinator.dispose();
 const empty=setup();empty.coordinator.dispose();expect(empty.hooks.cancel).not.toHaveBeenCalled();
});
it('已存原内容hash合法但版本包自身无效时也持久标记不可用',async()=>{
 const s=setup();s.repository.read.mockResolvedValueOnce({document:{...document,format:'yopu'},bytes:Uint8Array.of(1,2,3)});
 await s.coordinator.openSaved(document.id);
 expect(s.states.at(-1)?.phase).toBe('failed');expect(s.repository.markUnavailable).toHaveBeenCalledWith(document.id,expect.stringContaining('JSON'));
 expect(s.hooks.prepare).not.toHaveBeenCalled();expect(s.hooks.restore).not.toHaveBeenCalled();
});
it('激活中dispose后迟到结束不能restore或重建已卸载的播放器',async()=>{
 const s=setup(),activation=deferred<void>();s.hooks.activate.mockImplementationOnce(async()=>activation.promise);
 const run=s.coordinator.importFile();await vi.waitFor(()=>expect(s.hooks.activate).toHaveBeenCalledTimes(1));
 s.coordinator.dispose();const stateCount=s.states.length;activation.resolve();await run;
 expect(s.hooks.cancel).toHaveBeenCalledTimes(1);expect(s.hooks.restore).not.toHaveBeenCalled();expect(s.states).toHaveLength(stateCount);
});
it('关闭先cancel再whenIdle等待旧激活恢复完毕，避免engine.close后旧谱再次出现',async()=>{
 const s=setup(),activation=deferred<void>(),restoration=deferred<void>();s.hooks.activate.mockImplementationOnce(async()=>activation.promise);
 s.hooks.restore.mockImplementationOnce(async()=>{s.events.push('restore-start');await restoration.promise;s.events.push('restore-end');});
 const run=s.coordinator.importFile();await vi.waitFor(()=>expect(s.hooks.activate).toHaveBeenCalledTimes(1));
 s.coordinator.cancel();let closed=false;const close=s.coordinator.whenIdle().then(()=>{closed=true;s.events.push('engine-close');});
 await Promise.resolve();expect(closed).toBe(false);activation.resolve();await vi.waitFor(()=>expect(s.hooks.restore).toHaveBeenCalledTimes(1));expect(closed).toBe(false);
 restoration.resolve();await Promise.all([run,close]);expect(s.events).toEqual(['commit','restore-start','restore-end','engine-close']);expect(s.states.at(-1)?.phase).toBe('cancelled');
});
