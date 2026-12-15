// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
import {downloadFile} from '../../src/platform/download-file';
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
it('按文件名和类型发起下载，移除链接并延迟释放URL',async()=>{
 vi.useFakeTimers();vi.stubGlobal('URL',{createObjectURL:vi.fn(()=>'blob:export'),revokeObjectURL:vi.fn()});
 const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(function(this:HTMLAnchorElement){expect(this.download).toBe('谱.pdf');expect(this.href).toBe('blob:export');expect(this.isConnected).toBe(true);});
 downloadFile({name:'谱.pdf',type:'application/pdf',bytes:Uint8Array.of(1)});expect(click).toHaveBeenCalledOnce();expect(document.querySelector('a')).toBeNull();expect(URL.revokeObjectURL).not.toHaveBeenCalled();await vi.runAllTimersAsync();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:export');
});
it('浏览器拒绝下载也释放临时链接和URL',async()=>{vi.useFakeTimers();vi.stubGlobal('URL',{createObjectURL:vi.fn(()=>'blob:export'),revokeObjectURL:vi.fn()});vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{throw new Error('下载失败');});expect(()=>downloadFile({name:'谱.gp',type:'application/octet-stream',bytes:new Uint8Array()})).toThrow('下载失败');expect(document.querySelector('a')).toBeNull();await vi.runAllTimersAsync();expect(URL.revokeObjectURL).toHaveBeenCalledOnce();});
