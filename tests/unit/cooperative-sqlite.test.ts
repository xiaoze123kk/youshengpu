import {it,expect,vi} from 'vitest';
import {CooperativeSqlite} from '../../src/platform/cooperative-sqlite';
it('持有跨标签页锁才初始化和打开库，操作结束先关库再释放句柄',async()=>{
 const order:string[]=[],db={query:vi.fn(()=>[]),close:vi.fn(()=>order.push('close'))},pool={resume:vi.fn(async()=>{order.push('resume');}),pause:vi.fn(()=>order.push('pause')),open:vi.fn(()=>{order.push('open');return db;})};
 const initialize=vi.fn(async()=>{order.push('init');return pool;}),lock=async<T>(work:()=>Promise<T>)=>{order.push('lock');try{return await work();}finally{order.push('unlock');}};
 const store=new CooperativeSqlite(initialize,lock);await store.run(storage=>storage.listDirectories('scores'));await store.run(storage=>storage.listDirectories('scores'));
 expect(order).toEqual(['lock','init','open','close','pause','unlock','lock','resume','open','close','pause','unlock']);expect(initialize).toHaveBeenCalledOnce();
});
it('旧版本持有文件时提示释放且允许重试，不清空既有存储',async()=>{
 const pool={resume:vi.fn(async()=>{}),pause:vi.fn(),open:vi.fn(()=>({query:()=>[],close:vi.fn()}))},initialize=vi.fn().mockRejectedValueOnce(new Error("Failed to execute 'createSyncAccessHandle': another open Access Handle")).mockResolvedValue(pool);
 const store=new CooperativeSqlite(initialize,work=>work());await expect(store.run(storage=>storage.listDirectories('scores'))).rejects.toThrow('旧标签页');await expect(store.run(storage=>storage.listDirectories('scores'))).resolves.toEqual([]);expect(initialize).toHaveBeenCalledTimes(2);
});
it('SQL和关闭异常仍释放句柄，下一次可继续，非锁错误保留',async()=>{
 const close=vi.fn(),pause=vi.fn(),pool={resume:vi.fn(async()=>{}),pause,open:()=>({query:()=>[],close})},store=new CooperativeSqlite(async()=>pool,work=>work());
 await expect(store.run(()=>{throw new Error('SQL error');})).rejects.toThrow('SQL error');expect(close).toHaveBeenCalledOnce();expect(pause).toHaveBeenCalledOnce();close.mockImplementationOnce(()=>{throw new Error('close error');});await expect(store.run(()=>true)).rejects.toThrow('close error');expect(pause).toHaveBeenCalledTimes(2);
});
it('连接打开失败仍暂停池；重新获取句柄失败可以再次重试',async()=>{
 const query=()=>[],close=vi.fn(),pool={resume:vi.fn(async()=>{}),pause:vi.fn(),open:vi.fn(()=>({query,close}))},store=new CooperativeSqlite(async()=>pool,work=>work());
 pool.open.mockImplementationOnce(()=>{throw new Error('open failed');});await expect(store.run(()=>true)).rejects.toThrow('open failed');expect(pool.pause).toHaveBeenCalledOnce();
 pool.resume.mockRejectedValueOnce(new Error('NoModificationAllowedError'));await expect(store.run(()=>true)).rejects.toThrow('旧标签页');await expect(store.run(()=>true)).resolves.toBe(true);
 const unknown=new CooperativeSqlite(async()=>{throw 'unknown';},work=>work());await expect(unknown.run(()=>true)).rejects.toBe('unknown');
});
