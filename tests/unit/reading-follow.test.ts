import {describe,it,expect} from 'vitest';
import {readingFollow,initialReadingFollow} from '../../src/application/reading-follow';

describe('阅读与播放互不抢占',()=>{
 it('手动翻页暂停跟随，返回和主动定位恢复跟随',()=>{
  let state=readingFollow(initialReadingFollow,{type:'session',sessionId:'one'});
  state=readingFollow(state,{type:'manual',sessionId:'one'});expect(state.mode).toBe('freeReading');
  state=readingFollow(state,{type:'return',sessionId:'one'});expect(state.mode).toBe('following');
  state=readingFollow(state,{type:'manual',sessionId:'one'});
  expect(readingFollow(state,{type:'seek',sessionId:'one'}).mode).toBe('following');
 });
 it('同一会话的进度、暂停继续及变速发布不重置自由阅读',()=>{
  const state=readingFollow({sessionId:'one',mode:'following'},{type:'manual',sessionId:'one'});
  expect(readingFollow(state,{type:'session',sessionId:'one'})).toBe(state);
 });
 it('切谱和关闭重置跟随，旧会话操作不可修改新会话',()=>{
  const old=readingFollow({sessionId:'one',mode:'following'},{type:'manual',sessionId:'one'});
  const next=readingFollow(old,{type:'session',sessionId:'two'});expect(next).toEqual({sessionId:'two',mode:'following'});
  for(const type of ['manual','return','seek'] as const)expect(readingFollow(next,{type,sessionId:'one'})).toBe(next);
  expect(readingFollow(next,{type:'session',sessionId:null})).toEqual(initialReadingFollow);
 });
 it('没有打开曲谱时忽略导航事件',()=>{
  expect(readingFollow(initialReadingFollow,{type:'manual',sessionId:null})).toBe(initialReadingFollow);
 });
});
