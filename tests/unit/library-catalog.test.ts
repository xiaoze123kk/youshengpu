import {it,expect,vi} from 'vitest';
import {LibraryCatalog} from '../../src/application/library-catalog';
import type {LibraryEntry,StoredScore} from '../../src/storage/score-repository';

const entries=[{id:'a',status:'available',document:{title:'安静'}},{id:'b',status:'available',document:{title:'坏谱'}},{id:'c',status:'unavailable',reason:'损坏'}] as LibraryEntry[];
function setup(){
 const cache={readMetadata:vi.fn().mockResolvedValue(null),writeMetadata:vi.fn().mockResolvedValue(undefined),readPreview:vi.fn().mockResolvedValue(null),writePreview:vi.fn().mockResolvedValue(undefined)};
 const repository={read:vi.fn(async(id:string)=>{if(id==='b')throw new Error('读取失败');return {bytes:new Uint8Array([1]),document:{id,title:'安静'}} as StoredScore;})};
 const describe=vi.fn().mockReturnValue({artist:'周杰伦'}),render=vi.fn().mockResolvedValue({width:960,height:200,svg:'<svg/>'});
 return {cache,repository,describe,render,catalog:new LibraryCatalog(repository,cache,describe,render)};
}
it('完整建立歌手索引，逐条发布，单首读取失败不影响其他条目',async()=>{
 const {catalog,cache}=setup(),publish=vi.fn();const result=await catalog.index(entries,new AbortController().signal,publish);
 expect(result).toEqual([{id:'a',title:'安静',artist:'周杰伦',status:'available'},{id:'b',title:'坏谱',status:'unavailable',reason:'读取失败'},{id:'c',title:'不可用曲谱 · c',status:'unavailable',reason:'损坏'}]);
 expect(publish).toHaveBeenCalledTimes(3);expect(cache.writeMetadata).toHaveBeenCalledOnce();
});
it('命中摘要和预览缓存不重新解析；缓存写入失败不影响可用结果',async()=>{
 const {catalog,cache,repository,describe,render}=setup();cache.readMetadata.mockResolvedValue({});
 await catalog.index(entries.slice(0,1),new AbortController().signal,vi.fn());expect(repository.read).not.toHaveBeenCalled();expect(describe).not.toHaveBeenCalled();
 cache.readPreview.mockResolvedValue({width:960,height:1,svg:'<svg/>'});expect((await catalog.preview('a',960,new AbortController().signal)).height).toBe(1);expect(render).not.toHaveBeenCalled();
 cache.readPreview.mockResolvedValue(null);cache.writePreview.mockRejectedValue(new Error('disk'));expect((await catalog.preview('a',960,new AbortController().signal)).height).toBe(200);
 cache.readMetadata.mockResolvedValue(null);cache.writeMetadata.mockRejectedValue(new Error('disk'));expect((await catalog.index(entries.slice(0,1),new AbortController().signal,vi.fn()))[0].status).toBe('available');
});
it('预览串行执行，排队取消不启动渲染，完成后取消不返回旧结果',async()=>{
 const {catalog,render}=setup();let release!:(value:unknown)=>void;render.mockImplementationOnce(()=>new Promise(resolve=>{release=resolve;}));
 const first=catalog.preview('a',960,new AbortController().signal);const cancelled=new AbortController();const second=catalog.preview('b',960,cancelled.signal);cancelled.abort();const rejection=expect(second).rejects.toThrow('取消');
 await vi.waitFor(()=>expect(render).toHaveBeenCalledTimes(1));release({width:960,height:1,svg:'<svg/>'});await first;await rejection;expect(render).toHaveBeenCalledTimes(1);
 const late=new AbortController();render.mockImplementationOnce(async()=>{late.abort();return {width:960,height:1,svg:'<svg/>'};});await expect(catalog.preview('a',960,late.signal)).rejects.toThrow('取消');
});
it('索引取消时不发布旧结果，预览失败后队列仍能继续',async()=>{
 const {catalog,repository,render}=setup(),controller=new AbortController(),publish=vi.fn();controller.abort();await expect(catalog.index(entries,controller.signal,publish)).rejects.toThrow('取消');expect(publish).not.toHaveBeenCalled();
 const during=new AbortController();repository.read.mockImplementationOnce(async()=>{during.abort();return {} as StoredScore;});await expect(catalog.index(entries,during.signal,publish)).rejects.toThrow('取消');expect(publish).toHaveBeenCalledOnce();
 render.mockRejectedValueOnce(new Error('排版失败'));await expect(catalog.preview('a',960,new AbortController().signal)).rejects.toThrow('排版');expect((await catalog.preview('a',960,new AbortController().signal)).width).toBe(960);
});
it('空曲库正常返回，非标准读取错误给出可读说明',async()=>{
 const {catalog,repository}=setup();expect(await catalog.index([],new AbortController().signal,vi.fn())).toEqual([]);
 repository.read.mockRejectedValueOnce('disk');expect((await catalog.index(entries.slice(0,1),new AbortController().signal,vi.fn()))[0].reason).toBe('曲谱读取失败');
});
