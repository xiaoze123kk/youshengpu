import {it,expect,vi} from 'vitest';
import {ScoreOpening} from '../../src/application/score-opening';

it('只打开最后一次选择，取消/销毁后忽略迟到数据，错误不覆盖已打开曲谱',async()=>{
 const changes:unknown[]=[],apply=vi.fn((v:string)=>v.toUpperCase());
 const session=new ScoreOpening(apply,s=>changes.push(s));
 let release!:(v:string)=>void;
 const first=session.open(()=>new Promise<string>(resolve=>release=resolve));
 await session.open(async()=> 'new');release('old');await first;
 expect(apply.mock.calls).toEqual([['new']]);expect(changes.at(-1)).toEqual({loading:false,result:'NEW'});
 await session.open(async()=>null);expect(changes.at(-1)).toEqual({loading:false});
 await session.open(async()=>{throw new Error('损坏');});expect(changes.at(-1)).toEqual({loading:false,error:'损坏'});
 const count=changes.length;session.dispose();await session.open(async()=>'closed');expect(changes).toHaveLength(count);
});

it('中断正在读取的文件，隐藏非错误对象的细节',async()=>{
 const changes:unknown[]=[],session=new ScoreOpening((v:string)=>v,s=>changes.push(s));
 let release!:()=>void,signal!:AbortSignal;
 const first=session.open(s=>{signal=s;return new Promise<string>(resolve=>release=()=>resolve('old'));});
 session.dispose();release();await first;expect(signal.aborted).toBe(true);expect(changes).toHaveLength(1);
 const second=new ScoreOpening((v:string)=>v,s=>changes.push(s));
 await second.open(async()=>{throw 'bad';});expect(changes.at(-1)).toEqual({loading:false,error:'打开曲谱失败'});
});

it('旧请求的迟到异常不覆盖新曲谱状态',async()=>{
 const changes:unknown[]=[],session=new ScoreOpening((v:string)=>v,s=>changes.push(s));
 let reject!:(e:Error)=>void;
 const old=session.open(()=>new Promise<string>((_,r)=>reject=r));
 await session.open(async()=> 'new');const count=changes.length;reject(new Error('late'));await old;
 expect(changes).toHaveLength(count);expect(changes.at(-1)).toEqual({loading:false,result:'new'});
});
