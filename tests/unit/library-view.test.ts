// @vitest-environment jsdom
import React from 'react';
import {render,screen,fireEvent,act,cleanup} from '@testing-library/react';
import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {LibraryView} from '../../src/ui/LibraryView';
import type {LibraryCatalog} from '../../src/application/library-catalog';

beforeEach(()=>{
 vi.useFakeTimers();vi.stubGlobal('IntersectionObserver',class{constructor(private callback:Function){}observe(){this.callback([{isIntersecting:true}]);}disconnect(){}});
 vi.stubGlobal('ResizeObserver',class{constructor(private callback:Function){}observe(){this.callback([{contentRect:{width:960}}]);}disconnect(){}});
 vi.stubGlobal('URL',Object.assign(class{},{createObjectURL:vi.fn().mockReturnValue('blob:preview'),revokeObjectURL:vi.fn()}));
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.useRealTimers();});
function props(){return {active:true,scores:[{id:'a',title:'安静',artist:'周杰伦',status:'available' as const}],loading:false,indexing:false,busy:false,message:'',error:false,catalog:null,currentTitle:'老街',onOpen:vi.fn(),onImport:vi.fn(),onReturn:vi.fn(),onCancel:vi.fn(),onRetry:vi.fn()};}

it('加载与歌手索引未完成时不给出错误的空结果，空库提供可操作的导入入口',()=>{
 const value=props(),view=render(React.createElement(LibraryView,{...value,scores:[],loading:true}));expect(screen.getByText('正在读取曲谱')).toBeTruthy();
 view.rerender(React.createElement(LibraryView,{...value,scores:[],indexing:true}));expect(screen.getByText('正在搜索本地曲谱')).toBeTruthy();
 view.rerender(React.createElement(LibraryView,{...value,scores:[]}));expect(screen.getByText('还没有本地曲谱')).toBeTruthy();fireEvent.click(screen.getAllByRole('button',{name:'导入曲谱'})[0]);expect(value.onImport).toHaveBeenCalledOnce();
});
it('搜索歌手、清空搜索和返回曲谱均可使用，损坏曲谱不提供打开动作',()=>{
 const value=props();render(React.createElement(LibraryView,{...value,scores:[...value.scores,{id:'b',title:'坏谱',status:'unavailable',reason:'文件损坏'}]}));
 expect((screen.getByRole('button',{name:'打开曲谱：坏谱'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:'杰伦'}});expect(screen.queryByText('坏谱')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'清空搜索'}));expect(screen.getByText('坏谱')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'返回曲谱'}));expect(value.onReturn).toHaveBeenCalledOnce();fireEvent.click(screen.getByRole('button',{name:'打开曲谱：安静'}));expect(value.onOpen).toHaveBeenCalledWith('a');
});
it('预览图片失败仍能打开原谱，切离列表不启动新预览并回收图片资源',async()=>{
 const value=props(),preview=vi.fn().mockResolvedValue({width:960,height:200,svg:'<svg/>'});
 const config={...value,catalog:{preview} as unknown as LibraryCatalog};const view=render(React.createElement(LibraryView,{...config,active:false}));
 await act(()=>vi.advanceTimersByTimeAsync(150));expect(preview).not.toHaveBeenCalled();
 view.rerender(React.createElement(LibraryView,config));await act(async()=>{await Promise.resolve();});
 fireEvent.error(screen.getByRole('img',{name:'安静的真实谱面预览'}));expect(screen.getByText('预览暂不可用，点击打开曲谱')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'打开曲谱：安静'}));expect(value.onOpen).toHaveBeenCalledWith('a');view.unmount();expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
});
it('预览渲染失败与读取错误可见，提供重试和导入取消操作',async()=>{
 const value=props(),preview=vi.fn().mockRejectedValue(new Error('bad'));
 const view=render(React.createElement(LibraryView,{...value,catalog:{preview} as unknown as LibraryCatalog,message:'读取失败',error:true}));
 await act(()=>vi.advanceTimersByTimeAsync(150));expect(screen.getByText('预览暂不可用，点击打开曲谱')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'重试'}));expect(value.onRetry).toHaveBeenCalledOnce();
 view.rerender(React.createElement(LibraryView,{...value,busy:true,message:'正在读取曲谱'}));fireEvent.click(screen.getByRole('button',{name:'取消导入'}));expect(value.onCancel).toHaveBeenCalledOnce();
});
