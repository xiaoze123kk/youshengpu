import {randomUUID} from 'node:crypto';
import {brotliDecompressSync} from 'node:zlib';
import type {SourceRequest} from '../core/contracts';
import {parseYopuLink} from '../sources/yopu/link';
import {decodeYopuResponse} from '../sources/yopu/response';
import {readYopuScore} from '../sources/yopu/score';
import {validateYopuCompleteness} from '../sources/yopu/completeness';

export interface BrowserEvents {capture(bytes:Uint8Array):void;notice(message:string,needsLogin:boolean):void;fail(message:string):void;}
export interface SourceBrowser {login():Promise<void>;target():Promise<void>;close():Promise<void>;}
export type SourceBrowserFactory=(request:SourceRequest,events:BrowserEvents)=>Promise<SourceBrowser>;
export type WebSourceStatus={status:'pending';notice:string;needsLogin:boolean;loginOpened:boolean}|{status:'ready';sourceId:string;metadata:Record<string,unknown>;scoreBase64:string}|{status:'failed';error:string}|{status:'cancelled'};
interface Session {ticket:string;state:WebSourceStatus;opening:Promise<SourceBrowser>;closing?:Promise<void>;timer:ReturnType<typeof setTimeout>;idleTimer:ReturnType<typeof setInterval>;lastSeen:number;}
const message=(error:unknown)=>error instanceof Error?error.message:'来源读取失败，请重试';

/** Local Web source sessions own no score library and never return source credentials. */
export class WebSourceService {
 private sessions=new Map<string,Session>();
 private active:Session|null=null;
 private disposed=false;
 constructor(private open:SourceBrowserFactory,private options:{token?:()=>string;timeoutMs?:number;idleTimeoutMs?:number}={}){}
 async start(request:SourceRequest):Promise<string>{
  if(this.disposed)throw new Error('来源服务已关闭');
  const parsed=parseYopuLink(request.url);
  if(parsed.id!==request.sourceId||!/^[-\w]{1,128}$/.test(request.operationId))throw new Error('来源标识与链接不一致');
  const busy=()=>this.active?.state.status==='pending';
  if(busy())throw new Error('另一个来源正在导入，请完成或取消后重试');
  if(this.active)await this.close(this.active);
  // Recheck after yielding: two clients cannot acquire the same local source profile.
  if(this.disposed)throw new Error('来源服务已关闭');
  if(busy())throw new Error('另一个来源正在导入，请完成或取消后重试');
  for(const [ticket,session] of this.sessions)if(session.state.status!=='pending')this.sessions.delete(ticket);
  const session={} as Session;session.ticket=(this.options.token??randomUUID)();
  session.lastSeen=Date.now();
  session.state={status:'pending',notice:'正在读取有谱么曲谱…',needsLogin:false,loginOpened:false};this.active=session;this.sessions.set(session.ticket,session);
  const pending=()=>!this.disposed&&this.active===session&&session.state.status==='pending';
  const fail=(error:string)=>{if(pending()){session.state={status:'failed',error};void this.close(session);}};
  session.timer=setTimeout(()=>fail('来源导入超时，请重试；如需登录，请先在独立来源窗口完成登录'),this.options.timeoutMs??10*60*1000);session.timer.unref?.();
  const idleTimeout=this.options.idleTimeoutMs??60000;
  session.idleTimer=setInterval(()=>{if(Date.now()-session.lastSeen>=idleTimeout)fail('页面连接已中断，来源会话已释放，请重新导入');},Math.min(idleTimeout,10000));session.idleTimer.unref?.();
  session.opening=Promise.resolve().then(()=>this.open({...request,url:parsed.url},{
   notice:(notice,needsLogin)=>{if(pending())session.state={...session.state as Extract<WebSourceStatus,{status:'pending'}>,notice,needsLogin};},
   fail,
   capture:bytes=>{
    if(!pending())return;
    try{
     const decoded=decodeYopuResponse(bytes,parsed.id,data=>new Uint8Array(brotliDecompressSync(data,{maxOutputLength:8*1024*1024})));
     if(!decoded.score?.length)throw new Error('来源未提供可播放的完整曲谱');
     const count=readYopuScore(decoded.score).masterBars.length;
     try{validateYopuCompleteness(decoded.metadata,count);}catch(error){
      if(error instanceof Error&&error.message.startsWith('来源仅提供预览片段（')){
       session.state={status:'pending',notice:`当前只有 ${count}/${decoded.metadata.totalBarNum} 小节预览，请登录有谱么后读取完整曲谱`,needsLogin:true,loginOpened:(session.state as Extract<WebSourceStatus,{status:'pending'}>).loginOpened};return;
      }throw error;
     }
     session.state={status:'ready',sourceId:parsed.id,metadata:decoded.metadata,scoreBase64:Buffer.from(decoded.score).toString('base64')};void this.close(session);
    }catch(error){fail(message(error));}
   },
  }));
  void session.opening.then(()=>{if(!pending())void this.close(session);},error=>fail(message(error)));
  return session.ticket;
 }
 private get(ticket:string){const session=this.sessions.get(ticket);if(!session)throw new Error('来源会话不存在或已过期，请重试');return session;}
 poll(ticket:string):WebSourceStatus{const session=this.get(ticket);session.lastSeen=Date.now();return session.state;}
 private async command(ticket:string,method:'login'|'target'){
  const session=this.get(ticket);if(session.state.status!=='pending')throw new Error('来源会话已结束，请重新导入');
  session.lastSeen=Date.now();
  const browser=await session.opening;if(session.state.status!=='pending')throw new Error('来源会话已结束，请重新导入');
  await browser[method]();if(session.state.status==='pending')session.state={...session.state,loginOpened:method==='login'||session.state.loginOpened};
 }
 login(ticket:string){return this.command(ticket,'login');}
 target(ticket:string){return this.command(ticket,'target');}
 private close(session:Session):Promise<void>{
  clearTimeout(session.timer);clearInterval(session.idleTimer);
  return session.closing??=session.opening.then(browser=>browser.close(),()=>{}).catch(()=>{});
 }
 async cancel(ticket:string){const session=this.get(ticket);session.state={status:'cancelled'};await this.close(session);}
 async dispose(){this.disposed=true;for(const session of this.sessions.values())session.state={status:'cancelled'};await Promise.all([...this.sessions.values()].map(session=>this.close(session)));this.sessions.clear();this.active=null;}
}
