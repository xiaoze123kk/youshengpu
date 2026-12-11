import {describe,it,expect,vi} from 'vitest';
import {createHash} from 'node:crypto';
import type {AtomicStorageGateway} from '../../src/core/contracts';
import {ScoreRepository,sha256,type ScoreOriginal} from '../../src/storage/score-repository';

class MemoryStorage implements AtomicStorageGateway {
  directories=new Set<string>(); files=new Map<string,Uint8Array>();
  fail:string|null=null; corruptWrite=false;
  async listDirectories(path:string){return [...this.directories].filter(p=>p.startsWith(`${path}/`)&&!p.slice(path.length+1).includes('/')).map(p=>p.slice(path.length+1));}
  async createDirectory(path:string){if(this.directories.has(path))throw new Error('exists');this.directories.add(path);}
  async readBytes(path:string){const data=this.files.get(path);if(!data)throw new Error('missing');return new Uint8Array(data);}
  async writeBytes(path:string,bytes:Uint8Array){if(this.fail==='write')throw new Error('write failed');if(this.files.has(path))throw new Error('exists');this.files.set(path,this.corruptWrite?new Uint8Array([0]):new Uint8Array(bytes));}
  async commitDirectory(staging:string,final:string){
    if(this.fail==='commit')throw new Error('commit failed');if(this.directories.has(final))throw new Error('exists');
    this.directories.add(final);this.directories.delete(staging);
    for(const [path,bytes] of [...this.files])if(path.startsWith(`${staging}/`)){this.files.set(final+path.slice(staging.length),bytes);this.files.delete(path);}
  }
  async removeDirectory(path:string){if(this.fail==='remove')throw new Error('cleanup failed');this.directories.delete(path);for(const key of this.files.keys())if(key.startsWith(`${path}/`))this.files.delete(key);}
}
const hash=async(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const original=(value=1,format:'guitar-pro'|'yopu'='guitar-pro'):ScoreOriginal=>({bytes:new Uint8Array([value,2,3]),name:'合法曲谱.gp5',format,source:{kind:'local',originalName:'合法曲谱.gp5'}});
const details={title:'合法曲谱',capabilities:{canRender:true,canPlay:true}};
const setup=()=>{const storage=new MemoryStorage();let token=0;return {storage,repo:new ScoreRepository(storage,{parserVersion:'test-1',hash,now:()=> '2026-12-10T00:00:00.000Z',token:()=>`job-${++token}`})};};
const signal=()=>new AbortController().signal;

it('初始化失败不永久缓存错误，释放旧标签页后可重试打开原库',async()=>{
 const {repo,storage}=setup();vi.spyOn(storage,'listDirectories').mockRejectedValueOnce(new Error('旧标签页占用'));
 await expect(repo.recover()).rejects.toThrow('占用');await expect(repo.list()).resolves.toEqual([]);
});
it('两个仓储共用平台锁时，恢复不会删除另一个正在保存的暂存目录',async()=>{
 const storage=new MemoryStorage() as MemoryStorage&Required<Pick<AtomicStorageGateway,'withExclusiveAccess'>>;let tail:Promise<unknown>=Promise.resolve();
 storage.withExclusiveAccess=vi.fn(<T>(work:()=>Promise<T>)=>{const task=tail.then(work,work);tail=task.catch(()=>{});return task;}) as typeof storage.withExclusiveAccess;
 const first=new ScoreRepository(storage,{parserVersion:'1',hash,token:()=> 'first'}),second=new ScoreRepository(storage,{parserVersion:'1',hash});await first.recover();await second.recover();
 let release!:(value:void)=>void;const gate=new Promise<void>(resolve=>{release=resolve;}),create=storage.createDirectory.bind(storage);
 vi.spyOn(storage,'createDirectory').mockImplementation(async path=>{await create(path);if(path==='staging/first')await gate;});
 const saving=first.save(original(),details,signal());await vi.waitFor(()=>expect(storage.directories.has('staging/first')).toBe(true));const before=vi.mocked(storage.withExclusiveAccess).mock.calls.length,recover=second.recover();await vi.waitFor(()=>expect(storage.withExclusiveAccess).toHaveBeenCalledTimes(before+1));expect(storage.directories.has('staging/first')).toBe(true);
 release();const result=await saving;await recover;expect((await second.read(result.document.id)).bytes).toEqual(original().bytes);
});
it('先前初始化失败的迟到处理不能清掉较新的恢复任务',async()=>{
 const {repo,storage}=setup();let reject!:(error:Error)=>void;const list=vi.spyOn(storage,'listDirectories').mockImplementationOnce(()=>new Promise((_resolve,no)=>{reject=no;}));
 const old=repo.recover(),failed=expect(old).rejects.toThrow('old');await vi.waitFor(()=>expect(reject).toBeTypeOf('function'));const next=repo.recover();reject(new Error('old'));await failed;await next;await repo.list();expect(list.mock.calls.filter(call=>call[0]==='staging')).toHaveLength(2);
});

describe('原始曲谱原子仓储',()=>{
  it('先写回校验后提交原字节和版本JSON，重建仓储断网读取保持一致',async()=>{
    const {repo,storage}=setup(),input=original(),result=await repo.save(input,details,signal());
    expect(result.duplicate).toBe(false);expect(result.document.id).toBe(`gp-${await hash(input.bytes)}`);
    expect(result.document.originalRef).toBe(`scores/${result.document.id}/original.bin`);
    expect(storage.files.get(result.document.originalRef)).toEqual(input.bytes);
    const restarted=new ScoreRepository(storage,{parserVersion:'test-2',hash});
    expect(await restarted.read(result.document.id)).toEqual({document:result.document,bytes:input.bytes});
    expect(await restarted.list()).toEqual([{id:result.document.id,status:'available',document:result.document}]);
    expect(await sha256(input.bytes)).toBe(await hash(input.bytes));
  });
  it('相同format+sha并发只存一条，相同来源新内容和不同format分开保留',async()=>{
    const {repo,storage}=setup();const source={kind:'yopu' as const,originalName:'6PMV0bzp.yopu.json',sourceId:'6PMV0bzp',sourceUrl:'https://yopu.co/view/6PMV0bzp'};
    const a={...original(1,'yopu'),source,name:source.originalName};
    const [first,second]=await Promise.all([repo.save(a,details,signal()),repo.save(a,details,signal())]);
    expect(second).toEqual({...first,duplicate:true});
    const changed=await repo.save({...a,bytes:new Uint8Array([4,5])},details,signal());expect(changed.document.id).not.toBe(first.document.id);
    await repo.save(original(),details,signal());expect((await repo.list()).length).toBe(3);
    expect(await storage.listDirectories('staging')).toEqual([]);
  });
  it('取消、写入失败、校验失败和提交失败不产生正式记录，串行锁失败后仍可使用',async()=>{
    for(const failure of ['abort','write','corrupt','commit']){
      const {repo,storage}=setup();const controller=new AbortController();
      if(failure==='abort')controller.abort();else if(failure==='corrupt')storage.corruptWrite=true;else storage.fail=failure;
      await expect(repo.save(original(),details,controller.signal)).rejects.toThrow();
      expect(await storage.listDirectories('scores')).toEqual([]);expect(await storage.listDirectories('staging')).toEqual([]);
      storage.fail=null;storage.corruptWrite=false;expect((await repo.save(original(),details,signal())).duplicate).toBe(false);
    }
  });
  it('写入中取消在commit前停止；commit已经完成的取消保留正式记录并返回document',async()=>{
    const {repo,storage}=setup(),controller=new AbortController();const write=storage.writeBytes.bind(storage);
    storage.writeBytes=async(path,bytes)=>{await write(path,bytes);controller.abort();};
    await expect(repo.save(original(),details,controller.signal)).rejects.toThrow();expect(await storage.listDirectories('scores')).toEqual([]);
    storage.writeBytes=write;const late=new AbortController(),commit=storage.commitDirectory.bind(storage);
    storage.commitDirectory=async(a,b)=>{await commit(a,b);late.abort();};
    expect((await repo.save(original(),details,late.signal)).document).toBeDefined();expect((await repo.list())[0].status).toBe('available');
  });
  it('启动清理中断staging，失败项保留并报告；坏正式记录显式unavailable和bad标记',async()=>{
    const {repo,storage}=setup();storage.directories.add('staging/interrupted');storage.files.set('staging/interrupted/original.bin',new Uint8Array([9]));
    expect(await repo.recover()).toEqual({removedStaging:['interrupted'],failedStaging:[]});
    const {document}=await repo.save(original(),details,signal());storage.files.set(document.originalRef,new Uint8Array([9]));
    expect(await repo.list()).toEqual([{id:document.id,status:'unavailable',reason:'曲谱原始文件校验失败'}]);
    expect(storage.files.has(`scores/${document.id}/bad.json`)).toBe(true);
    await expect(repo.read(document.id)).rejects.toThrow('校验');
    storage.directories.add('staging/locked');storage.fail='remove';expect(await repo.recover()).toEqual({removedStaging:[],failedStaging:['locked']});
  });
  it('正式元数据损坏、目录越界和缺文件均不可打开，标记写失败不掩盖原错误',async()=>{
    const {repo,storage}=setup();const {document}=await repo.save(original(),details,signal());
    const path=`scores/${document.id}/document.json`,good=storage.files.get(path)!;
    for(const bad of [new Uint8Array([255]),new TextEncoder().encode('{}'),new TextEncoder().encode(JSON.stringify({...document,originalRef:'../outside'}))]){
      storage.files.set(path,bad);await expect(repo.read(document.id)).rejects.toThrow();
    }
    storage.files.set(path,good);storage.files.delete(document.originalRef);storage.fail='write';expect((await repo.list())[0].status).toBe('unavailable');
    await expect(repo.read('../outside')).rejects.toThrow('标识');
    storage.directories.add('scores/invalid');expect((await repo.list()).find(x=>x.id==='invalid')?.status).toBe('unavailable');
  });
  it('外部竞争提交相同记录可复用，失败清理遗留由下一次启动回收',async()=>{
    const {repo,storage}=setup();const commit=storage.commitDirectory.bind(storage);
    storage.commitDirectory=async(a,b)=>{await commit(a,b);throw new Error('other writer won');};
    expect((await repo.save(original(),details,signal())).duplicate).toBe(true);
    const other=setup();other.storage.fail='remove';other.storage.corruptWrite=true;
    await expect(other.repo.save(original(),details,signal())).rejects.toThrow();
    expect((await other.storage.listDirectories('staging')).length).toBe(1);
  });
  it('哈希合法但解析失败的正式原文件可标记不可用，重启仍显示原因',async()=>{
    const {repo,storage}=setup();const {document}=await repo.save(original(),details,signal());
    await repo.markUnavailable(document.id,'版本暂不支持该曲谱');
    const restarted=new ScoreRepository(storage,{parserVersion:'test-2',hash});
    expect(await restarted.list()).toEqual([{id:document.id,status:'unavailable',reason:'版本暂不支持该曲谱'}]);
    await expect(restarted.read(document.id)).rejects.toThrow('版本暂不支持');
  });
  it('默认hash/time/token可保存；空文件、过大文件及无效token不能提交',async()=>{
    const storage=new MemoryStorage(),repo=new ScoreRepository(storage,{parserVersion:'1'});
    const saved=await repo.save(original(),details,signal());expect(saved.document.importedAt).toMatch(/^\d{4}-/);
    for(const bytes of [new Uint8Array(),new Uint8Array(20971521)])await expect(repo.save({...original(),bytes},details,signal())).rejects.toThrow('20 MB');
    const invalid=new ScoreRepository(new MemoryStorage(),{parserVersion:'1',hash,token:()=> '../bad'});
    await expect(invalid.save(original(),details,signal())).rejects.toThrow('标识');
    await expect(repo.save(original(9),{...details,title:''},signal())).rejects.toThrow('版本记录');
  });
  it('无效来源记录在写入前拒绝，bad标记损坏及不支持版本也明确不可用',async()=>{
    for(const input of [{...original(1,'yopu')},{...original(),source:{kind:'yopu' as const,originalName:'x',sourceId:'bad',sourceUrl:'https://outside'}}]){
      const {repo}=setup();await expect(repo.save(input,details,signal())).rejects.toThrow('来源');
    }
    const {repo,storage}=setup();const {document}=await repo.save(original(),details,signal());const marker=`scores/${document.id}/bad.json`;
    for(const bytes of [Uint8Array.of(255),new TextEncoder().encode('{}'),new TextEncoder().encode('{"schemaVersion":2,"reason":"x"}')]){
      storage.files.set(marker,bytes);await expect(repo.read(document.id)).rejects.toThrow('不可用');
    }
  });
  it('原生异常非Error仍返回通用不可用原因，未知暂存子目录只报告而不越界清理',async()=>{
    const {repo,storage}=setup();storage.directories.add('scores/gp-'+'a'.repeat(64));storage.readBytes=async()=>{throw 'unreadable';};
    expect((await repo.list())[0]).toMatchObject({status:'unavailable',reason:'曲谱存储操作失败'});
    storage.listDirectories=async()=>['../outside'];expect(await repo.recover()).toEqual({removedStaging:[],failedStaging:['../outside']});
  });
});
