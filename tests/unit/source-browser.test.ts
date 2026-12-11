import {it,expect,vi,afterEach} from 'vitest';
import {createSourceBrowserFactory,sourceNavigationAllowed} from '../../src/server/source-browser';
import path from 'node:path';
const browser=vi.hoisted(()=>({launchPersistentContext:vi.fn(),executablePath:vi.fn(()=> 'C:/cache/chromium-1255/chrome-win64/chrome.exe')}));
vi.mock('playwright',()=>({chromium:browser}));
afterEach(()=>{vi.useRealTimers();vi.clearAllMocks();vi.unstubAllGlobals();});
it('来源导航限定到有谱么和已验证的微信回调，不允许任意跳转',()=>{
 expect(sourceNavigationAllowed('https://yopu.co/start')).toBe(true);expect(sourceNavigationAllowed('https://open.weixin.qq.com/connect/qrconnect?redirect_uri=https%3A%2F%2Fyopu.co%2Fcb%2Fwx')).toBe(true);
 for(const url of ['bad','http://yopu.co','https://a:b@yopu.co','https://yopu.co:444','https://yopu.co.evil.test','https://open.weixin.qq.com/other','https://open.weixin.qq.com/connect/qrconnect','https://open.weixin.qq.com/connect/qrconnect?redirect_uri=bad','https://open.weixin.qq.com/connect/qrconnect?redirect_uri=https%3A%2F%2Fevil.test%2Fcb%2Fwx'])expect(sourceNavigationAllowed(url)).toBe(false);
});
function fixture(status=200){
 const callbacks=new Map<string,Function>();
 const page={evaluate:vi.fn(async(fn:Function,arg:unknown)=>fn(arg)),goto:vi.fn(async()=>({status:()=>status})),isClosed:vi.fn(()=>false),on:vi.fn((event:string,callback:Function)=>callbacks.set(event,callback))};
 const context={close:vi.fn(async()=>{}),addInitScript:vi.fn(async()=>{}),route:vi.fn(async(_glob:string,_callback:Function)=>{}),pages:vi.fn(()=>[page]),newPage:vi.fn(async()=>page),on:vi.fn()};
 const events={capture:vi.fn(),notice:vi.fn(),fail:vi.fn()};browser.launchPersistentContext.mockResolvedValue(context);
 return {page,context,events,callbacks,start:()=>createSourceBrowserFactory(path.resolve('.'))({operationId:'browser-test',sourceId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'},events)};
}
it('观察源响应按身份和分块读取原字节，释放后继续；来源导航受限',async()=>{
 vi.useFakeTimers();const s=fixture(),identity={version:1,operationId:'browser-test',targetId:'6PMV0bzp'},ready={...identity,status:'ready',captureId:'c1',totalBytes:3,chunkBytes:32768,chunkCount:1,encoding:'base64'};
 const api={poll:vi.fn(()=>ready),read:vi.fn(()=>({...ready,index:0,data:'AQID'})),release:vi.fn(()=>true)};vi.stubGlobal('__YOUSHENGPU_CAPTURE__',api);
 const driver=await s.start();await vi.waitFor(()=>expect(s.events.capture).toHaveBeenCalledWith(Uint8Array.of(1,2,3)));expect(api.release).toHaveBeenCalledWith('browser-test','c1');
 const route=s.context.route.mock.calls[0][1];for(const [navigation,parent,url,blocked]of [[true,null,'https://evil.test',true],[true,{},'https://evil.test',false],[false,null,'https://evil.test',false],[true,null,'https://yopu.co',false]]as const){const request={isNavigationRequest:()=>navigation,frame:()=>({parentFrame:()=>parent}),url:()=>url},control={request:()=>request,abort:vi.fn(),continue:vi.fn()};await route(control);expect(blocked?control.abort:control.continue).toHaveBeenCalledOnce();}
 await driver.close();
});
it('需要登录、HTTP失败、缺少页面及窗口关闭均可解释',async()=>{
 vi.useFakeTimers();vi.stubGlobal('__YOUSHENGPU_CAPTURE__',undefined);
 const login=fixture(401);login.context.pages.mockReturnValue([]);const driver=await login.start();expect(login.context.newPage).toHaveBeenCalledOnce();expect(login.events.notice).toHaveBeenCalledWith(expect.stringContaining('登录'),true);login.callbacks.get('close')!();expect(login.events.fail).toHaveBeenCalledWith(expect.stringContaining('窗口已关闭'));login.page.isClosed.mockReturnValue(true);await expect(driver.target()).rejects.toThrow('窗口已关闭');await driver.close();
 const failed=fixture(404),other=await failed.start();expect(failed.events.fail).toHaveBeenCalledWith(expect.stringContaining('404'));await other.close();
});
it('来源执行上下文切换可恢复；非法协议、捕获错误、关闭或异常读取均停止',async()=>{
 vi.useFakeTimers();
 for(const state of [{version:1,operationId:'browser-test',targetId:'6PMV0bzp',status:'failed',code:'capture-read-failed'},{invalid:true}]){const s=fixture();vi.stubGlobal('__YOUSHENGPU_CAPTURE__',{poll:()=>state});const driver=await s.start();await vi.waitFor(()=>expect(s.events.fail).toHaveBeenCalled());await driver.close();}
 const s=fixture();s.page.evaluate.mockRejectedValueOnce(new Error('Execution context was destroyed'));const driver=await s.start();expect(s.events.fail).not.toHaveBeenCalled();await vi.advanceTimersByTimeAsync(350);await driver.close();
 const failed=fixture();failed.page.evaluate.mockRejectedValueOnce(new Error('unexpected'));const second=await failed.start();expect(failed.events.fail).toHaveBeenCalledWith('来源读取失败，请重新导入');await second.close();
 const closed=fixture();closed.page.isClosed.mockReturnValue(true);closed.page.evaluate.mockRejectedValueOnce(new Error('closed'));const last=await closed.start();expect(closed.events.fail).toHaveBeenCalledWith(expect.stringContaining('窗口已关闭'));await last.close();
});
it('启动失败释放上下文，登录启动中取消不留下迟到浏览器',async()=>{
 vi.useFakeTimers();const s=fixture();s.page.goto.mockRejectedValueOnce(new Error('navigation timeout'));await expect(s.start()).rejects.toThrow('navigation timeout');expect(s.context.close).toHaveBeenCalledOnce();
 browser.executablePath.mockReturnValueOnce('C:/invalid/chrome.exe');await expect(fixture().start()).rejects.toThrow('路径无效');
 const next=fixture(),driver=await next.start();let finish!:(value:any)=>void;browser.launchPersistentContext.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));const pending=driver.login();await vi.waitFor(()=>expect(finish).toBeTypeOf('function'));await driver.close();finish(next.context);await pending;expect(next.context.close).toHaveBeenCalledTimes(2);
});
it('后台读取、显式来源登录和取消使用项目D盘浏览器及独立profile',async()=>{
 vi.useFakeTimers();const listeners=new Map<string,Function>(),page={evaluate:vi.fn(async()=>null),goto:vi.fn(async()=>({status:()=>200})),isClosed:vi.fn(()=>false),on:vi.fn((event:string,handler:Function)=>listeners.set(event,handler))};
 const context={close:vi.fn(async()=>{}),addInitScript:vi.fn(async()=>{}),route:vi.fn(async()=>{}),pages:()=>[page],on:vi.fn()};browser.launchPersistentContext.mockResolvedValue(context);
 const events={capture:vi.fn(),notice:vi.fn(),fail:vi.fn()},driver=await createSourceBrowserFactory(path.resolve('.'))({operationId:'test',sourceId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'},events);
 expect(browser.launchPersistentContext.mock.calls[0][1]).toMatchObject({headless:true,executablePath:expect.stringMatching(/^D:/)});expect(page.goto).toHaveBeenLastCalledWith('https://yopu.co/view/6PMV0bzp',expect.anything());
 await driver.login();expect(browser.launchPersistentContext.mock.calls[1][1]).toMatchObject({headless:false,args:expect.arrayContaining(['--start-minimized'])});expect(events.notice).toHaveBeenCalledWith(expect.stringContaining('独立来源窗口'),true);
 await driver.target();await driver.close();await vi.advanceTimersByTimeAsync(1000);expect(context.close).toHaveBeenCalledTimes(2);expect(events.fail).not.toHaveBeenCalled();
});
