// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { captureRenderedDom, restoreCaptureChunks } from '../../src/sources/yopu/rendered-dom';

afterEach(()=>{document.body.replaceChildren();});
describe('长谱分段采集',()=>{
  it('长于单次传输限制的谱面按小块读取，无省略和重复',()=>{
    const root=document.createElement('div');root.className='nier-sheet';
    root.textContent='六线谱'.repeat(100000);document.body.append(root);
    const capture=captureRenderedDom();
    expect(capture.chunks.length).toBeGreaterThan(6);
    expect(capture.chunks.every(chunk=>chunk.length<=32000)).toBe(true);
    expect(restoreCaptureChunks(capture.chunks,capture.characters)).toBe(root.outerHTML);
  });
  it('和弦谱也可读取',()=>{
    document.body.innerHTML='<div class="xhe-sheet"><svg></svg></div>';
    const capture=captureRenderedDom();expect(capture.svgCount).toBe(1);
    expect(restoreCaptureChunks(capture.chunks,capture.characters)).toContain('xhe-sheet');
  });
  it('额度或登录提示页面不能保存为曲谱',()=>{
    document.body.textContent='今日免费额度已用完';
    expect(()=>captureRenderedDom()).toThrow('当前页面没有可见谱面');
  });
  it.each([
    {parts:['abc'],length:4},
    {parts:['abc','[Truncated]'],length:14},
    {parts:[],length:0},
    {parts:[],length:1},
    {parts:['abc'],length:NaN},
    {parts:['x'.repeat(32001)],length:32001},
  ])('分块不完整或损坏时拒绝成功 %j',({parts,length})=>{
    expect(()=>restoreCaptureChunks(parts,length)).toThrow('谱面分段校验失败');
  });
});
