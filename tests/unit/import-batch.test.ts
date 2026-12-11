import {expect,it,vi} from 'vitest';
import {ImportCoordinator} from '../../src/application/import-coordinator';
import {createFileGateway} from '../../src/platform/file-gateway';
import {ImportRegistry,defaultFileAdapters,yopuImportAdapter} from '../../src/application/import-registry';
import type {ImportState,ScoreDocument} from '../../src/core/contracts';

function setup(registry?:ImportRegistry){
 const states:ImportState[]=[],files=createFileGateway();
 const document={id:'saved',title:'曲谱'} as ScoreDocument;
 const repository={read:vi.fn(),markUnavailable:vi.fn(),save:vi.fn(async()=>({document,duplicate:false,bytes:Uint8Array.of(1)}))};
 const hooks={prepare:vi.fn(async()=>({prepared:'score',title:'曲谱',barCount:1,capabilities:{canRender:true,canPlay:true}})),snapshot:vi.fn(),activate:vi.fn(),restore:vi.fn(),cancel:vi.fn()};
 const coordinator=new ImportCoordinator({files,repository,hooks,registry,sources:{importScore:vi.fn(),cancel:vi.fn()},publish:state=>states.push(state)});
 const select=(...names:string[])=>files.offerMany(names.map(name=>new File(['score'],name)));
 return {coordinator,states,files,repository,hooks,select};
}
it('批量逐首保存，失败继续，重复文件复用，且不切换权威播放器',async()=>{
 const s=setup();s.repository.save.mockResolvedValueOnce({document:{id:'existing',title:'已有'} as ScoreDocument,duplicate:true,bytes:Uint8Array.of(1)});
 await s.coordinator.importFiles(s.select('first.gp','bad.pdf','last.gp5'));
 expect(s.states.at(-1)).toMatchObject({phase:'ready',batch:[{name:'first.gp',status:'saved',duplicate:true},{name:'bad.pdf',status:'failed',error:expect.stringContaining('格式')},{name:'last.gp5',status:'saved'}]});
 expect(s.repository.save).toHaveBeenCalledTimes(2);expect(s.hooks.activate).not.toHaveBeenCalled();expect(s.hooks.snapshot).not.toHaveBeenCalled();
});
it('批量读取与校验失败不落库，单文件仍进入阅读',async()=>{
 const s=setup();s.hooks.prepare.mockRejectedValueOnce(new Error('损坏曲谱'));
 await s.coordinator.importFiles(s.select('bad.gp','next.gp'));expect(s.states.at(-1)?.batch?.[0]).toMatchObject({status:'failed',error:'损坏曲谱'});
 expect(s.repository.save).toHaveBeenCalledTimes(1);
 await s.coordinator.importFiles(s.select('single.gp'));expect(s.hooks.activate).toHaveBeenCalledTimes(1);
 await s.coordinator.importFiles(s.select('another.gp','another2.gp'));expect(s.hooks.activate).toHaveBeenCalledTimes(1);
});
it('取消保留已提交结果，未开始文件不读取，晚到校验不保存',async()=>{
 const s=setup();let finish!:(value:any)=>void;
 s.hooks.prepare.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 const run=s.coordinator.importFiles(s.select('first.gp','second.gp'));await vi.waitFor(()=>expect(s.hooks.prepare).toHaveBeenCalledTimes(1));
 s.coordinator.cancel();expect(s.states.at(-1)?.batch?.map(item=>item.status)).toEqual(['cancelled','cancelled']);finish({prepared:'late',title:'late',barCount:1,capabilities:{canRender:true,canPlay:true}});await run;
 expect(s.states.at(-1)).toMatchObject({phase:'cancelled',batch:[{status:'cancelled'},{status:'cancelled'}]});expect(s.repository.save).not.toHaveBeenCalled();
});
it('commit中取消仍保留本首已保存状态，后续取消',async()=>{
 const s=setup();let finish!:(value:any)=>void;s.repository.save.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 const run=s.coordinator.importFiles(s.select('first.gp','second.gp'));await vi.waitFor(()=>expect(s.repository.save).toHaveBeenCalledTimes(1));s.coordinator.cancel();
 finish({document:{id:'saved',title:'saved'},duplicate:false});await run;
 expect(s.states.at(-1)).toMatchObject({phase:'cancelled',batch:[{status:'saved'},{status:'cancelled'}]});
});
it('注册格式和网站来源无需改动批量及阅读流程，未知来源明确报错',async()=>{
 const adapter={id:'other-file',extensions:['other'],decode:vi.fn(async(bytes:Uint8Array,name:string)=>({bytes,name,format:'guitar-pro' as const,source:{kind:'local' as const,originalName:name}}))};
 const source={id:'other-site',label:'其他网站',placeholder:'链接',load:vi.fn(async()=>({bytes:Uint8Array.of(1),name:'song.other'}))};
 const registry=new ImportRegistry([...defaultFileAdapters,adapter],[source]);
 expect(registry.accept).toContain('.other');expect((await registry.file(Uint8Array.of(1),'song.other',new AbortController().signal)).format).toBe('guitar-pro');
 expect(await registry.source('other-site','link','op',new AbortController().signal)).toEqual({bytes:Uint8Array.of(1),name:'song.other'});
 await expect(registry.source('missing','link','op',new AbortController().signal)).rejects.toThrow('来源');
 const s=setup(registry);await s.coordinator.importSource('other-site','link');
 expect(s.states.at(-1)?.phase).toBe('ready');expect(s.hooks.activate).toHaveBeenCalledOnce();expect(adapter.decode).toHaveBeenCalledTimes(2);
});
it('空批次、dispose后和过期批次不发布状态；丢弃迟到读取',async()=>{
 const s=setup();await s.coordinator.importFiles([]);expect(s.states).toEqual([]);
 let finish!:(value:any)=>void;s.hooks.prepare.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
 const run=s.coordinator.importFiles(s.select('first.gp','second.gp'));await vi.waitFor(()=>expect(s.hooks.prepare).toHaveBeenCalledTimes(1));
 await s.coordinator.importFiles(s.select('new.gp'));const latest=s.states.at(-1);finish({prepared:'late',title:'late',barCount:1,capabilities:{canRender:true,canPlay:true}});await run;
 expect(s.states.at(-1)).toBe(latest);expect(s.repository.save).toHaveBeenCalledTimes(1);
 s.coordinator.dispose();await s.coordinator.importFiles(s.select('last.gp','last2.gp'));expect(s.states.at(-1)).toBe(latest);
});
it('单个文件大小超限、空字节、读取失败和保存失败均逐项报告',async()=>{
 const s=setup(),files=s.select('oversize.gp','empty.gp','disk.gp','read.gp');files[0].size=20971521;
 const read=vi.spyOn(s.files,'readBytes');read.mockResolvedValueOnce(new Uint8Array()).mockResolvedValueOnce(Uint8Array.of(1)).mockRejectedValueOnce('unknown');
 s.repository.save.mockRejectedValueOnce(new Error('磁盘满'));await s.coordinator.importFiles(files);
 expect(s.states.at(-1)?.batch?.map(item=>item.error)).toEqual(['文件超过 20 MB','文件为空或超过 20 MB','磁盘满','打开曲谱失败']);
 s.files.release();expect(await s.files.selectScore()).toBeNull();
});
it('适配器注册冲突、取消、禁用来源与未知格式有明确结果',async()=>{
 expect(()=>new ImportRegistry([...defaultFileAdapters,defaultFileAdapters[0]])).toThrow('重复');
 const registry=new ImportRegistry();const controller=new AbortController();controller.abort();
 await expect(registry.file(Uint8Array.of(1),'a.gp',controller.signal)).rejects.toThrow('取消');
 await expect(registry.file(Uint8Array.of(1),'a.gp',new AbortController().signal,'unknown' as any)).rejects.toThrow('格式');
 const gateway={importScore:vi.fn(),cancel:vi.fn()},source=yopuImportAdapter(gateway,false),disabled=new ImportRegistry(undefined,[source]);
 await expect(disabled.source('yopu','link','op',new AbortController().signal)).rejects.toThrow('桌面端');expect(gateway.importScore).not.toHaveBeenCalled();
 await disabled.cancel('missing','op');await registry.cancel('missing','op');
 const noCancel=new ImportRegistry([], [{id:'none',label:'none',placeholder:'',load:vi.fn()}]);await noCancel.cancel('none','op');
 expect(()=>new ImportRegistry([], [source,source])).toThrow('重复');
});
