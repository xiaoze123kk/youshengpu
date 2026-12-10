// @vitest-environment jsdom
import {afterEach,it,expect,vi} from 'vitest';
vi.mock('@tauri-apps/api/core',()=>({isTauri:()=>false,invoke:vi.fn()}));
import {pickScore} from '../../src/platform/pick-score';

afterEach(()=>{vi.restoreAllMocks();document.body.replaceChildren();});
function choose(file:unknown){
 vi.spyOn(HTMLInputElement.prototype,'click').mockImplementation(()=>{});
 const result=pickScore(),input=document.querySelector('input')!;
 Object.defineProperty(input,'files',{value:file===null?null:file===undefined?[]:[file]});
 input.dispatchEvent(new Event('change'));return result;
}

it('浏览器文件选择使用File.name和原始字节，结束后移除临时input',async()=>{
 const result=await choose({name:'local.gp5',size:3,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer});
 expect(result).toEqual({name:'local.gp5',bytes:new Uint8Array([1,2,3])});expect(document.querySelector('input')).toBeNull();
});
it('浏览器取消会清理input；没有FileList或没有选择也返回null',async()=>{
 vi.spyOn(HTMLInputElement.prototype,'click').mockImplementation(()=>{});
 const result=pickScore();document.querySelector('input')!.dispatchEvent(new Event('cancel'));expect(await result).toBeNull();expect(document.querySelector('input')).toBeNull();
 expect(await choose(null)).toBeNull();expect(await choose(undefined)).toBeNull();
});
it('浏览器在分配字节前拒绝过大文件，并清理错误路径',async()=>{
 const read=vi.fn();await expect(choose({name:'big.gp5',size:20971521,arrayBuffer:read})).rejects.toThrow('20 MB');expect(read).not.toHaveBeenCalled();expect(document.querySelector('input')).toBeNull();
 await expect(choose({name:'bad.gp5',size:3,arrayBuffer:async()=>{throw new Error('read failed');}})).rejects.toThrow('read failed');expect(document.querySelector('input')).toBeNull();
});
