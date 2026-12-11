import {describe,it,expect} from 'vitest';
import {filterLibrary,type LibraryScore} from '../../src/core/library';

const scores:LibraryScore[]=[
 {id:'b',title:'老街',artist:'李荣浩',status:'available'},
 {id:'a',title:'安静',artist:'周杰伦',status:'available'},
 {id:'c',title:'HELLO',status:'available'},
 {id:'d',title:'老街',status:'available'},
 {id:'e',title:'不可用曲谱',status:'unavailable',reason:'文件损坏'},
];
describe('本地曲库搜索',()=>{
 it('按中文曲名、歌手部分匹配；忽略首尾空白和英文大小写',()=>{
  expect(filterLibrary(scores,' 老 ').map(x=>x.id)).toEqual(['b','d']);
  expect(filterLibrary(scores,'杰伦').map(x=>x.id)).toEqual(['a']);
  expect(filterLibrary(scores,'hello').map(x=>x.id)).toEqual(['c']);
  expect(filterLibrary(scores,'不存在')).toEqual([]);
 });
 it('空搜索返回稳定排序的全部条目，不修改原数组，同名按标识排序',()=>{
  expect(filterLibrary([...scores].reverse(),' ')).toEqual(filterLibrary(scores,''));
  expect(filterLibrary(scores,'老街').map(x=>x.id)).toEqual(['b','d']);
  expect(scores[0].id).toBe('b');expect(filterLibrary([], '')).toEqual([]);
 });
 it('未知歌手和不可用记录也可按曲名查找',()=>{
  expect(filterLibrary(scores,'HEL').map(x=>x.id)).toEqual(['c']);
  expect(filterLibrary(scores,'不可用')[0].reason).toBe('文件损坏');
 });
});
