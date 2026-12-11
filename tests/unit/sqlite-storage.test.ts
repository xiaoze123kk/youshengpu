import {it,expect} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {SqliteStorage} from '../../src/platform/sqlite-storage';

function setup(){const db=new DatabaseSync(':memory:');const store=new SqliteStorage((sql,bind=[])=>{if(/^(BEGIN|COMMIT|ROLLBACK|CREATE)/.test(sql)){db.exec(sql);return [];}return db.prepare(sql).all(...bind) as Record<string,unknown>[];});return {db,store};}
it('SQLite 原子提交完整原谱，重复提交失败且保留暂存和原数据',async()=>{
 const {db,store}=setup();store.createDirectory('staging/a');store.writeBytes('staging/a/original.bin',new Uint8Array([1,255]));
 store.commitDirectory('staging/a','scores/one');expect(store.listDirectories('scores')).toEqual(['one']);expect(store.listDirectories('staging')).toEqual([]);expect(store.readBytes('scores/one/original.bin')).toEqual(new Uint8Array([1,255]));
 store.createDirectory('staging/b');store.writeBytes('staging/b/original.bin',new Uint8Array([2]));expect(()=>store.commitDirectory('staging/b','scores/one')).toThrow();expect(store.readBytes('staging/b/original.bin')).toEqual(new Uint8Array([2]));
 store.removeDirectory('staging/b');expect(store.listDirectories('staging')).toEqual([]);db.close();
});
it('拒绝缺失文件、缺失父目录、重复目录与缺失暂存，删除不波及相似目录',()=>{
 const {db,store}=setup();expect(()=>store.readBytes('missing')).toThrow();expect(()=>store.writeBytes('staging/a/file',new Uint8Array())).toThrow();expect(()=>store.commitDirectory('staging/missing','scores/a')).toThrow();
 store.createDirectory('staging/a');expect(()=>store.createDirectory('staging/a')).toThrow();store.createDirectory('staging/ab');store.removeDirectory('staging/a');expect(store.listDirectories('staging')).toEqual(['ab']);db.close();
});
