// @vitest-environment jsdom
import React from 'react';
import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {ImportView} from '../../src/ui/ImportView';
afterEach(cleanup);
function props(){return {active:true,busy:false,state:null,message:'',error:false,sources:[{id:'yopu',label:'有谱么',placeholder:'曲谱链接',load:vi.fn()},{id:'other',label:'其他网站',placeholder:'其他链接',load:vi.fn()}],onFiles:vi.fn(),onSource:vi.fn(),onCancel:vi.fn(),onLibrary:vi.fn(),onReturn:vi.fn(),onSourceLogin:vi.fn(),onSourceTarget:vi.fn()};}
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
