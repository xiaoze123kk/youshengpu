// @vitest-environment jsdom
import React,{useState} from 'react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import {ScoreScaleControl} from '../../src/ui/ScoreScaleControl';

afterEach(cleanup);
function setup(value=1,disabled=false){
 const changed=vi.fn();
 function Example(){const [scale,setScale]=useState(value);return React.createElement(ScoreScaleControl,{value:scale,disabled,onChange:value=>{changed(value);setScale(value);}});}
 const view=render(React.createElement(Example));return {...view,changed,slider:screen.getByRole('slider',{name:'谱面大小'}) as HTMLInputElement};
}
describe('谱面滑块与滚轮调节',()=>{
 it('显示百分比与可访问的滑块，按 1% 连续调节，范围保留 75%—200%',()=>{
  const {slider,changed}=setup();expect(slider.value).toBe('100');expect(slider.min).toBe('75');expect(slider.max).toBe('200');expect(slider.step).toBe('1');
  fireEvent.change(slider,{target:{value:'137'}});expect(changed).toHaveBeenLastCalledWith(1.37);expect((screen.getByRole('spinbutton',{name:'谱面大小百分比'}) as HTMLInputElement).value).toBe('137');expect(slider.getAttribute('aria-valuetext')).toBe('137%');
 });
 it('输入百分比后按回车或失焦应用，输入过程中不改变谱面',()=>{
  const {slider,changed}=setup(),field=screen.getByRole('spinbutton',{name:'谱面大小百分比'});
  fireEvent.change(field,{target:{value:'137'}});expect(changed).not.toHaveBeenCalled();
  fireEvent.keyDown(field,{key:'Enter'});expect(changed).toHaveBeenLastCalledWith(1.37);expect(slider.value).toBe('137');
  fireEvent.change(field,{target:{value:'125'}});fireEvent.blur(field);expect(slider.value).toBe('125');
 });
 it.each([['20','75'],['250','200'],['137.6','138'],['','100']])('输入 %s 提交后归一为 %s', (draft,result)=>{
  const {slider}=setup(),field=screen.getByRole('spinbutton',{name:'谱面大小百分比'}) as HTMLInputElement;
  fireEvent.change(field,{target:{value:draft}});fireEvent.blur(field);expect(field.value).toBe(result);expect(slider.value).toBe(result);
 });
 it('Escape 撤销输入，相同值不重复通知；禁用时不能输入',()=>{
  const {changed}=setup(),field=screen.getByRole('spinbutton',{name:'谱面大小百分比'}) as HTMLInputElement;
  fireEvent.change(field,{target:{value:'150'}});fireEvent.keyDown(field,{key:'Escape'});expect(field.value).toBe('100');
  fireEvent.keyDown(field,{key:'Tab'});fireEvent.blur(field);expect(changed).not.toHaveBeenCalled();
  cleanup();const disabled=setup(1,true),locked=screen.getByRole('spinbutton',{name:'谱面大小百分比'}) as HTMLInputElement;
  expect(locked.disabled).toBe(true);fireEvent.blur(locked);expect(disabled.changed).not.toHaveBeenCalled();
 });
 it('向上滚轮放大、向下缩小，阻止侧栏随之滚动',()=>{
  const {slider,changed}=setup();
  const up=new WheelEvent('wheel',{deltaY:-100,bubbles:true,cancelable:true});fireEvent(slider,up);expect(up.defaultPrevented).toBe(true);expect(changed).toHaveBeenLastCalledWith(1.01);
  fireEvent.wheel(slider,{deltaY:30});expect(changed).toHaveBeenLastCalledWith(1);expect(slider.value).toBe('100');
 });
 it.each([75,200])('到达 %i%% 边界时不越界且不重复发起排版',percent=>{
  const {slider,changed}=setup(percent/100);fireEvent.wheel(slider,{deltaY:percent===75?100:-100});expect(slider.value).toBe(String(percent));expect(changed).not.toHaveBeenCalled();
 });
 it('禁用时以及 Ctrl+滚轮、横向滚动时保留浏览器原行为',()=>{
  const {slider,changed}=setup(1,true);const disabled=new WheelEvent('wheel',{deltaY:-100,cancelable:true});fireEvent(slider,disabled);expect(disabled.defaultPrevented).toBe(false);expect(changed).not.toHaveBeenCalled();
  cleanup();const enabled=setup();
  for(const init of [{deltaY:-100,ctrlKey:true},{deltaY:0,deltaX:100}]){
   const event=new WheelEvent('wheel',{...init,cancelable:true});fireEvent(enabled.slider,event);expect(event.defaultPrevented).toBe(false);
  }
  expect(enabled.changed).not.toHaveBeenCalled();
 });
 it('连续滚轮使用最新数值，父组件重新渲染后的新回调也会生效',()=>{
  const {slider,changed,rerender}=setup();for(let i=0;i<5;i++)fireEvent.wheel(slider,{deltaY:-1});expect(slider.value).toBe('105');expect(changed).toHaveBeenCalledTimes(5);
  cleanup();const first=vi.fn(),next=vi.fn();const direct=render(React.createElement(ScoreScaleControl,{value:1,onChange:first}));
  direct.rerender(React.createElement(ScoreScaleControl,{value:1.5,onChange:next}));fireEvent.wheel(screen.getByRole('slider',{name:'谱面大小'}),{deltaY:1});expect(next).toHaveBeenLastCalledWith(1.49);expect(first).not.toHaveBeenCalled();
 });
 it('卸载后清理非被动滚轮监听器',()=>{
  const {slider,changed,unmount}=setup();unmount();const event=new WheelEvent('wheel',{deltaY:-100,cancelable:true});slider.dispatchEvent(event);expect(changed).not.toHaveBeenCalled();expect(event.defaultPrevented).toBe(false);
 });
 it('拖动结束、取消及窗口失焦均结束实时预览；普通失焦不重复通知',()=>{
  const adjusting=vi.fn(),view=render(React.createElement(ScoreScaleControl,{value:1,onChange:()=>{},onAdjustingChange:adjusting}));
  const slider=screen.getByRole('slider',{name:'谱面大小'});
  for(const end of [()=>fireEvent.pointerUp(window),()=>fireEvent.pointerCancel(window),()=>fireEvent.blur(window),()=>fireEvent.blur(slider)]){
   fireEvent.pointerDown(slider);expect(adjusting).toHaveBeenLastCalledWith(true);end();expect(adjusting).toHaveBeenLastCalledWith(false);
  }
  const calls=adjusting.mock.calls.length;fireEvent.blur(slider);expect(adjusting).toHaveBeenCalledTimes(calls);
  view.rerender(React.createElement(ScoreScaleControl,{value:1,disabled:true,onChange:()=>{},onAdjustingChange:adjusting}));fireEvent.pointerDown(slider);expect(adjusting).toHaveBeenCalledTimes(calls);
 });
 it('独立使用时预览回调可省略',()=>{
  const {slider}=setup();fireEvent.pointerDown(slider);fireEvent.pointerUp(window);
 });
});
