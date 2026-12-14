import {describe,expect,it,vi} from 'vitest';
import {PracticeTimer} from '../../src/application/practice-timer';

describe('PracticeTimer',()=>{
 it('accumulates only while started and flushes on pause',async()=>{
  let now=Date.UTC(2026,11,14,10),saved:any[]=[];
  const repository={load:async()=>({version:1 as const,days:{}}),save:async(value:any)=>{saved.push(value)}} as any;
  const timer=new PracticeTimer(repository,()=>now);await timer.initialize();timer.start();now+=90_000;await timer.pause();
  expect(timer.snapshot().day).toBe(90);expect(saved.at(-1).days['2026-12-14']).toBe(90);now+=90_000;expect(timer.snapshot().day).toBe(90);
 });
 it('publishes a fresh summary after each flush',async()=>{
  let now=Date.UTC(2026,11,14,10),calls=0;const repository={load:async()=>({version:1 as const,days:{}}),save:async()=>{}} as any;
  const timer=new PracticeTimer(repository,()=>now);await timer.initialize();timer.subscribe(()=>calls++);timer.start();now+=1000;await timer.flush();expect(calls).toBeGreaterThan(2);await timer.dispose();
 });
});
