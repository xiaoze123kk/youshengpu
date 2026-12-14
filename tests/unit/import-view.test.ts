// @vitest-environment jsdom
import React from 'react';
import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {ImportView} from '../../src/ui/ImportView';
import type {ImportState} from '../../src/core/contracts';
afterEach(cleanup);
function props(){return {active:true,busy:false,state:null,message:'',error:false,sources:[{id:'yopu',label:'有谱么',placeholder:'曲谱链接',load:vi.fn()},{id:'other',label:'其他网站',placeholder:'其他链接',load:vi.fn()}],onFiles:vi.fn(),onSource:vi.fn(),onCancel:vi.fn(),onLibrary:vi.fn(),onReturn:vi.fn(),onSourceLogin:vi.fn(),onSourceTarget:vi.fn()};}
it('重复文件单独统计并标记跳过，不计为新增成功',()=>{
 const value=props(),state:ImportState={operationId:1,phase:'ready',batch:[{name:'first.gp',status:'saved'},{name:'again.gp',status:'saved',duplicate:true}]};
 render(React.createElement(ImportView,{...value,state}));
 expect(screen.getByText('导入完成：成功 1 个，重复 1 个，失败 0 个，取消 0 个')).toBeTruthy();
 expect(screen.getByText('曲库中已有，已跳过')).toBeTruthy();expect(screen.getByText('重复，已跳过')).toBeTruthy();
});
it('单文件重复提示可直接返回我的曲谱',()=>{
 const value=props(),state:ImportState={operationId:1,phase:'ready',duplicate:true};
 render(React.createElement(ImportView,{...value,state,message:'曲库中已有，已跳过'}));
 fireEvent.click(screen.getByRole('button',{name:'查看我的曲谱'}));expect(value.onLibrary).toHaveBeenCalledOnce();
});
it('Web链接入口可输入和提交，切换来源清空旧链接，busy或不可用时不发起导入',()=>{
 const value=props(),view=render(React.createElement(ImportView,value));fireEvent.change(screen.getByLabelText('有谱么单首曲谱链接'),{target:{value:'  https://yopu.co/view/6PMV0bzp  '}});fireEvent.click(screen.getByRole('button',{name:'从有谱么导入'}));expect(value.onSource).toHaveBeenCalledWith('yopu','https://yopu.co/view/6PMV0bzp');
 fireEvent.change(screen.getByLabelText('曲谱来源'),{target:{value:'other'}});expect((screen.getByLabelText('其他网站单首曲谱链接') as HTMLInputElement).value).toBe('');
 view.rerender(React.createElement(ImportView,{...value,busy:true}));fireEvent.submit(screen.getByLabelText('其他网站单首曲谱链接').closest('form')!);expect(value.onSource).toHaveBeenCalledTimes(1);
});
it('登录等待时提供明确动作，开窗期间阻止重复操作，取消可用',()=>{
 const value={...props(),busy:true,message:'请登录',sourceSession:{needsLogin:true,loginOpened:false}},view=render(React.createElement(ImportView,value));
 fireEvent.click(screen.getByRole('button',{name:'打开来源登录窗口'}));expect(value.onSourceLogin).toHaveBeenCalledOnce();expect(screen.queryByRole('button',{name:'已登录，读取曲谱'})).toBeNull();
 view.rerender(React.createElement(ImportView,{...value,sourceSession:{needsLogin:true,loginOpened:true},sourceActionBusy:true}));expect((screen.getByRole('button',{name:'打开来源登录窗口'}) as HTMLButtonElement).disabled).toBe(true);expect((screen.getByRole('button',{name:'已登录，读取曲谱'}) as HTMLButtonElement).disabled).toBe(true);
 view.rerender(React.createElement(ImportView,{...value,sourceSession:{needsLogin:true,loginOpened:true}}));fireEvent.click(screen.getByRole('button',{name:'已登录，读取曲谱'}));fireEvent.click(screen.getByRole('button',{name:'取消导入'}));expect(value.onSourceTarget).toHaveBeenCalledOnce();expect(value.onCancel).toHaveBeenCalledOnce();
});
