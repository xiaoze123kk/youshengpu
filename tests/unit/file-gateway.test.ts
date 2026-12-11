import {expect,it} from 'vitest';
import {createFileGateway} from '../../src/platform/file-gateway';
it('平台保留浏览器选择的原始文件，元数据与读取分离',async()=>{
 const gateway=createFileGateway();const file=new File([new Uint8Array([1,2,255])],'真实文件.gp5');
 gateway.offer(file);const selection=await gateway.selectScore();expect(selection).toMatchObject({displayName:file.name,size:3});
 expect(await gateway.readBytes(selection!,new AbortController().signal)).toEqual(new Uint8Array([1,2,255]));
 await expect(gateway.readBytes(selection!,new AbortController().signal)).rejects.toThrow('过期');
});
it('取消读取、没有选择或替换后的旧引用都不能交付迟到文件',async()=>{
 const gateway=createFileGateway();expect(await gateway.selectScore()).toBeNull();gateway.offer(new File(['old'],'old.gp'));const old=await gateway.selectScore();
 gateway.offer(new File(['new'],'new.gp'));await expect(gateway.readBytes(old!,new AbortController().signal)).rejects.toThrow('过期');
 const next=await gateway.selectScore(),controller=new AbortController();controller.abort();await expect(gateway.readBytes(next!,controller.signal)).rejects.toThrow('取消');
});
it('文件读取过程中取消则丢弃结果，并拒绝超过上限文件',async()=>{
 const gateway=createFileGateway();const controller=new AbortController();
 const file=new File(['x'],'test.gp');Object.defineProperty(file,'arrayBuffer',{value:async()=>{controller.abort();return new ArrayBuffer(1);}});
 gateway.offer(file);await expect(gateway.readBytes((await gateway.selectScore())!,controller.signal)).rejects.toThrow('取消');
 expect(()=>gateway.offer(new File([new Uint8Array(20*1024*1024+1)],'big.gp'))).toThrow('20 MB');
});
it('读取中的选择被替换时，旧文件的迟到结果不得返回',async()=>{
 const gateway=createFileGateway();let finish!:(buffer:ArrayBuffer)=>void;
 const file=new File(['old'],'old.gp');Object.defineProperty(file,'arrayBuffer',{value:()=>new Promise<ArrayBuffer>(resolve=>{finish=resolve;})});
 gateway.offer(file);const read=gateway.readBytes((await gateway.selectScore())!,new AbortController().signal);
 gateway.offer(new File(['new'],'new.gp'));finish(new ArrayBuffer(3));await expect(read).rejects.toThrow('过期');
});
it('取消后的旧批次释放文件引用，不会清掉新批次',async()=>{
 const gateway=createFileGateway(),old=gateway.offerMany([new File(['old'],'old.gp')]);
 const next=gateway.offerMany([new File(['new'],'new.gp')]);gateway.release(old);
 expect(await gateway.readBytes(next[0],new AbortController().signal)).toEqual(new TextEncoder().encode('new'));
});
