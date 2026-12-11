import {it,expect,vi} from 'vitest';
import {LibraryCache} from '../../src/storage/library-cache';
import type {AtomicStorageGateway} from '../../src/core/contracts';

const id=`gp-${'a'.repeat(64)}`;
function setup(){
 const data=new Map<string,Uint8Array>();
 const storage={readBytes:vi.fn(async(path:string)=>{if(!data.has(path))throw new Error('missing');return data.get(path)!;}),writeBytes:vi.fn(async(path:string,value:Uint8Array)=>{data.set(path,value);}),createDirectory:vi.fn(async()=>{})};
 return {data,storage,cache:new LibraryCache(storage as unknown as AtomicStorageGateway)};
}
it('摘要与预览独立缓存，重建实例仍能读取；每首仅保留最新宽度',async()=>{
 const {storage,cache}=setup();
 await cache.writeMetadata(id,{artist:'周杰伦'});
 expect(await cache.readMetadata(id)).toEqual({artist:'周杰伦'});
 await cache.writePreview(id,960,{width:960,height:200,svg:'<svg></svg>'});
 const restarted=new LibraryCache(storage as unknown as AtomicStorageGateway);
 expect(await restarted.readPreview(id,960)).toEqual({width:960,height:200,svg:'<svg></svg>'});
 expect(await restarted.readPreview(id,480)).toBeNull();
 await cache.writePreview(id,480,{width:480,height:300,svg:'<svg></svg>'});
 expect(await cache.readPreview(id,960)).toBeNull();
 expect(await cache.readPreview(id,480)).not.toBeNull();
});
it('缺失、损坏、过期及不合法缓存按未命中处理，非法标识禁止越界',async()=>{
 const {cache,storage}=setup();expect(await cache.readMetadata(id)).toBeNull();expect(await cache.readPreview(id,960)).toBeNull();
 for(const value of ['invalid','{}',JSON.stringify({version:2,artist:'x'}),JSON.stringify({version:5,artist:4})]){
  storage.readBytes.mockResolvedValueOnce(new TextEncoder().encode(value));expect(await cache.readMetadata(id)).toBeNull();
 }
 for(const preview of [{width:0,height:1,svg:'<svg/>'},{width:960,height:-1,svg:'<svg/>'},{width:960,height:1,svg:'<div/>'}]){
  storage.readBytes.mockResolvedValueOnce(new TextEncoder().encode(JSON.stringify({version:5,renderWidth:960,...preview})));expect(await cache.readPreview(id,960)).toBeNull();
 }
 await expect(cache.writeMetadata('../outside',{})).rejects.toThrow('标识');
 expect(await cache.readMetadata('../outside')).toBeNull();
 await cache.writeMetadata(id,{});expect(await cache.readMetadata(id)).toEqual({});
});
it.each([3,4])('谱面显示更新后不复用旧版本 %s 预览，重新生成后持久保存',async(version)=>{
 const {cache,data}=setup(),path=`library-cache/${id}/preview.json`;
 data.set(path,new TextEncoder().encode(JSON.stringify({version,renderWidth:960,width:960,height:200,svg:'<svg><text>旧显示</text></svg>'})));
 expect(await cache.readPreview(id,960)).toBeNull();
 const preview={width:960,height:200,svg:'<svg><text>新字体</text></svg>'};
 await cache.writePreview(id,960,preview);expect(await cache.readPreview(id,960)).toEqual(preview);
});
