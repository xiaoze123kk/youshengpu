import { describe, expect, it } from 'vitest';
import { auditRenderedCapture } from '../../src/sources/yopu/collection';

describe('收藏采集完整性', () => {
  it('未采集与空结果不能当作成功', () => {
    expect(auditRenderedCapture('6PMV0bzp', null)).toEqual({status:'not-collected',reason:'尚未保存谱面'});
    expect(auditRenderedCapture('6PMV0bzp', {url:'https://yopu.co/view/6PMV0bzp',html:''}).status).toBe('invalid');
  });
  it('长谱传输截断必须标记为部分数据', () => {
    expect(auditRenderedCapture('6PMV0bzp', {url:'https://yopu.co/view/6PMV0bzp',html:'<div><svg>abc[Truncated]'})).toEqual({status:'partial-rendered',reason:'谱面内容在采集传输中截断'});
  });
  it('完整页面片段只证明谱面保存，不证明可播放', () => {
    expect(auditRenderedCapture('6PMV0bzp', {url:'https://yopu.co/view/6PMV0bzp',html:'<div><svg></svg></div>'})).toEqual({status:'complete-rendered',reason:'谱面片段已保存；音符时序与离线显示尚未验证'});
  });
  it('不接纳其他曲谱的迟到结果', () => {
    expect(auditRenderedCapture('6PMV0bzp', {url:'https://yopu.co/view/813E9WkP',html:'<div></div>'}).status).toBe('invalid');
  });
  it.each([{}, {url:4,html:'a'}, {url:'https://yopu.co/view/6PMV0bzp',html:4}, {url:'https://other.example/view/6PMV0bzp',html:'<div></div>'}])('异常结构被隔离 %j', value => {
    expect(auditRenderedCapture('6PMV0bzp', value).status).toBe('invalid');
  });
  it('缺少完整结束标签的片段不能报全量成功', () => {
    expect(auditRenderedCapture('6PMV0bzp', {url:'https://yopu.co/view/6PMV0bzp',html:'<div><svg>'}).status).toBe('partial-rendered');
  });
});
