// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { AlphaTabProbe, type ProbeState } from '../../src/engine/alphatab/probe';

const fixture=vi.hoisted(()=>{
  const event=()=>{const listeners:((value:unknown)=>void)[]=[];return {on:(listener:(value:unknown)=>void)=>listeners.push(listener),emit:(value?:unknown)=>listeners.forEach(listener=>listener(value))};};
  return {api:{error:event(),playerReady:event(),soundFontLoaded:event(),midiLoaded:event(),playerStateChanged:event(),playerPositionChanged:event(),playedBeatChanged:event(),renderFinished:event(),postRenderFinished:event(),boundsLookup:{staffSystems:[] as number[]},destroy:vi.fn()}};
});
vi.mock('@coderline/alphatab',()=>({AlphaTabApi:vi.fn(function(){return fixture.api;}),StaveProfile:{Tab:3},synth:{PlayerState:{Playing:1}}}));

describe('引擎排版完成事件',()=>{
  it('完整排版数据就绪后才报告谱表行数，销毁后忽略迟到事件',()=>{
    const states:ProbeState[]=[];
    const probe=new AlphaTabProbe(document.createElement('div'),state=>states.push(state),()=>{});
    fixture.api.renderFinished.emit();
    fixture.api.boundsLookup.staffSystems=[1,2,3];
    fixture.api.postRenderFinished.emit();
    expect(states.at(-1)?.systems).toBe(3);
    const count=states.length;probe.dispose();fixture.api.postRenderFinished.emit();
    expect(states).toHaveLength(count);
  });
});
