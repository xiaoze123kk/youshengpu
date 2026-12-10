import { describe, it, expect } from 'vitest';
import { exporter, importer } from '@coderline/alphatab';
import { inspectGuitarPro } from '../../src/engine/alphatab/inspect';

const makeGp = (notation: string) => new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex(notation));

describe('真实引擎解析契约', () => {
  it('读取 GP 原始文件并保留小节、音符和六弦调弦', () => {
    const data = makeGp(String.raw`\title "验证曲" \tempo 80 . 3.6.8 0.3 0.2 0.1 2.4 0.3 0.2 3.1 | 0.5.1`);
    const result = inspectGuitarPro(data, 'test.gp');
    expect(result.summary.title).toBe('验证曲');
    expect(result.summary.barCount).toBe(2);
    expect(result.summary.noteCount).toBe(9);
    expect(result.summary.tracks[0].tuning).toEqual([64,59,55,50,45,40]);
    expect(result.selectedTrack).toBe(0);
  });
  it.each(['test.pdf','test.png','test.xml'])('不将 %s 当作 GP 导入成功', filename => {
    expect(() => inspectGuitarPro(new Uint8Array([1,2,3]), filename)).toThrow('首版仅验证 Guitar Pro');
  });
  it('损坏数据报告解析失败，不伪造可播放曲谱', () => {
    expect(() => inspectGuitarPro(new Uint8Array([1,2,3]), 'bad.gp')).toThrow('曲谱解析失败');
  });
  it('空文件有明确错误', () => {
    expect(() => inspectGuitarPro(new Uint8Array(), 'empty.gp')).toThrow('文件为空');
  });
  it('源谱未填写标题时使用文件名', () => {
    const data = makeGp('0.1.1');
    expect(inspectGuitarPro(data, 'untitled.gp').summary.title).toBe('untitled.gp');
  });
  it('无六弦乐器时明确提示，不静默当作吉他', () => {
    const data = makeGp(String.raw`\title "四弦" \tuning G4 E4 C4 A3 . 0.1.1`);
    expect(() => inspectGuitarPro(data, 'ukulele.gp')).toThrow('没有可用的六弦吉他轨');
  });
});
