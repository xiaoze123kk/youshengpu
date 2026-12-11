import {it,expect,vi,afterEach} from 'vitest';
import {clearLegacyBrowserResources} from '../../src/platform/browser-resources';
afterEach(()=>vi.unstubAllGlobals());
it('仅注销旧资源缓存 Worker，清理其缓存，不碰曲谱及其他缓存',async()=>{
 const unregister=vi.fn(),other=vi.fn(),remove=vi.fn();
 vi.stubGlobal('navigator',{serviceWorker:{getRegistrations:vi.fn().mockResolvedValue([{active:{scriptURL:'http://localhost/practice-resources-sw.js'},unregister},{waiting:{scriptURL:'http://localhost/other.js'},unregister:other}])}});
 vi.stubGlobal('caches',{keys:async()=>['youshengpu-runtime-alphatab-1.9.0-v1','other-cache'],delete:remove});
 await clearLegacyBrowserResources();expect(unregister).toHaveBeenCalledOnce();expect(other).not.toHaveBeenCalled();expect(remove).toHaveBeenCalledExactlyOnceWith('youshengpu-runtime-alphatab-1.9.0-v1');
});
it('无相关浏览器能力也能继续启动，清理失败不影响曲库',async()=>{
 vi.stubGlobal('navigator',{});vi.stubGlobal('caches',undefined);await clearLegacyBrowserResources();
 vi.stubGlobal('navigator',{serviceWorker:{getRegistrations:vi.fn().mockRejectedValue(new Error('blocked'))}});vi.stubGlobal('caches',{keys:async()=>{throw new Error('blocked');}});await clearLegacyBrowserResources();
});
