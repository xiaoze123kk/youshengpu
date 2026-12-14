import {describe,expect,it} from 'vitest';
import {addPracticeInterval,emptyPracticeStats,formatPracticeHours,summarizePractice} from '../../src/core/practice-stats';

describe('practice stats',()=>{
 it('splits a visible session at local midnight',()=>{
  const start=new Date(2026,11,14,23,59,59).getTime();
  const end=new Date(2026,11,15,0,0,2).getTime();
  const result=addPracticeInterval(emptyPracticeStats(),start,end);
  expect(result.days['2026-12-14']).toBe(1); expect(result.days['2026-12-15']).toBe(2);
 });
 it('summarizes Monday based weeks',()=>{
  const stats={version:1 as const,days:{'2026-12-14':3600,'2026-12-13':7200,'2026-12-01':60,'2026-01-01':30}};
  expect(summarizePractice(stats,new Date(2026,11,14,12).getTime())).toEqual({day:3600,week:3600,month:10860,year:10890});
 });
 it('formats hours to one decimal',()=>expect(formatPracticeHours(5400)).toBe('1.5 小时'));
});
