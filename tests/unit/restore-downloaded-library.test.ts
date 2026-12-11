import {it,expect,vi,beforeEach} from 'vitest';
import {restoreDownloadedLibrary} from '../../src/application/restore-downloaded-library';
import {listLocalScores,readLocalScore} from '../../src/platform/local-library';
import {prepareScore} from '../../src/engine/alphatab/prepare-score';
import type {ScoreRepository} from '../../src/storage/score-repository';
vi.mock('../../src/platform/local-library',()=>({listLocalScores:vi.fn(),readLocalScore:vi.fn()}));
vi.mock('../../src/engine/alphatab/prepare-score',()=>({prepareScore:vi.fn()}));
beforeEach(()=>{vi.resetAllMocks();});
function store(entries:unknown[]=[]){return {list:vi.fn().mockResolvedValue(entries),save:vi.fn().mockResolvedValue({})};}
const run=(repo:ReturnType<typeof store>,signal=new AbortController().signal)=>restoreDownloadedLibrary(repo as unknown as ScoreRepository,signal);
it('复制未保存的完整曲谱，保留有谱么来源，跳过已保存与损坏记录',async()=>{
 vi.mocked(listLocalScores).mockResolvedValue([{id:'12345678',title:'新谱'},{id:'abcdefgh',title:'旧谱'}]);
 vi.mocked(readLocalScore).mockResolvedValue({name:'12345678.yopu.json',bytes:new Uint8Array([1])});
 vi.mocked(prepareScore).mockReturnValue({title:'新谱',capabilities:{canRender:true,canPlay:true}} as ReturnType<typeof prepareScore>);
 const repo=store([{status:'available',document:{source:{kind:'yopu',sourceId:'abcdefgh'}}},{status:'unavailable'},{status:'available',document:{source:{kind:'local'}}}]);
 expect(await run(repo)).toEqual({total:2,failed:[]});expect(repo.save).toHaveBeenCalledTimes(1);expect(repo.save.mock.calls[0][0]).toMatchObject({format:'yopu',source:{sourceId:'12345678'}});
});
it('单首损坏记录失败，继续恢复其他曲谱',async()=>{
 vi.mocked(listLocalScores).mockResolvedValue([{id:'12345678',title:'坏谱'},{id:'abcdefgh',title:'好谱'}]);vi.mocked(readLocalScore).mockRejectedValueOnce(new Error('损坏')).mockResolvedValueOnce({name:'ok',bytes:new Uint8Array()});vi.mocked(prepareScore).mockReturnValue({title:'好谱',capabilities:{canRender:true,canPlay:true}} as ReturnType<typeof prepareScore>);
 const repo=store();expect(await run(repo)).toEqual({total:2,failed:['坏谱']});expect(repo.save).toHaveBeenCalledTimes(1);
});
it('开始前与读取中取消均停止恢复',async()=>{
 vi.mocked(listLocalScores).mockResolvedValue([{id:'12345678',title:'谱'}]);const controller=new AbortController();controller.abort();await expect(run(store(),controller.signal)).rejects.toThrow('取消');
 const during=new AbortController();vi.mocked(readLocalScore).mockImplementation(async()=>{during.abort();throw new Error('读取已取消');});await expect(run(store(),during.signal)).rejects.toThrow('取消');
});
it('无下载曲谱时不写入，目录读取失败直接上报',async()=>{
 vi.mocked(listLocalScores).mockResolvedValue([]);const repo=store();expect(await run(repo)).toEqual({total:0,failed:[]});expect(repo.save).not.toHaveBeenCalled();vi.mocked(listLocalScores).mockRejectedValue(new Error('目录损坏'));await expect(run(repo)).rejects.toThrow('目录损坏');
});
it('已有列表直接用于恢复，全部已保存时不重复扫描仓储',async()=>{
 vi.mocked(listLocalScores).mockResolvedValue([{id:'abcdefgh',title:'旧谱'}]);const repo=store(),onSaved=vi.fn();
 await restoreDownloadedLibrary(repo as unknown as ScoreRepository,new AbortController().signal,{existing:[{status:'available',document:{source:{kind:'yopu',sourceId:'abcdefgh'}}}] as any,onSaved});
 expect(repo.list).not.toHaveBeenCalled();expect(repo.save).not.toHaveBeenCalled();expect(onSaved).not.toHaveBeenCalled();
});
it('保存新曲谱后通知刷新，取消与保存失败不发布成功通知',async()=>{
 vi.mocked(listLocalScores).mockResolvedValue([{id:'12345678',title:'新谱'}]);vi.mocked(readLocalScore).mockResolvedValue({name:'ok',bytes:new Uint8Array([1])});vi.mocked(prepareScore).mockReturnValue({title:'新谱',capabilities:{canRender:true,canPlay:true}} as any);
 const repo=store(),onSaved=vi.fn();await restoreDownloadedLibrary(repo as unknown as ScoreRepository,new AbortController().signal,{existing:[],onSaved});expect(onSaved).toHaveBeenCalledOnce();
 onSaved.mockClear();repo.save.mockRejectedValue(new Error('disk'));await restoreDownloadedLibrary(repo as unknown as ScoreRepository,new AbortController().signal,{existing:[],onSaved});expect(onSaved).not.toHaveBeenCalled();
});
