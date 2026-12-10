import { describe, it, expect } from 'vitest';
import { parseYopuLink } from '../../src/sources/yopu/link';

describe('有谱么样本地址', () => {
  it.each(['https://yopu.co/view/6PMV0bzp', 'https://yoopu.me/view/6PMV0bzp?from=share#section'])('识别支持的分享链接 %s', link => {
    expect(parseYopuLink(link)).toEqual({ id: '6PMV0bzp', url: 'https://yopu.co/view/6PMV0bzp' });
  });
  it('允许用户粘贴时带前后空白', () => {
    expect(parseYopuLink('  https://yopu.co/view/6PMV0bzp  ').id).toBe('6PMV0bzp');
  });
  it.each(['not a URL', 'http://yopu.co/view/6PMV0bzp', 'https://yopu.co.evil.example/view/6PMV0bzp', 'https://yopu.co:8443/view/6PMV0bzp', 'https://user:secret@yopu.co/view/6PMV0bzp', 'https://yopu.co/search', 'https://yopu.co/view/../home', 'https://yopu.co/view/bad'])('拒绝错误地址 %s', link => {
    expect(() => parseYopuLink(link)).toThrow('请粘贴有谱么单首曲谱的 HTTPS 分享链接');
  });
});
