import {expect,it} from 'vitest';
import {exporter,importer} from '@coderline/alphatab';
import {prepareScore} from '../../src/engine/alphatab/prepare-score';
import {minimalColumns,packageBytes,sourceBytes} from '../fixtures/yopu';

it('准备真实GP模型时保留原始文件、标题、时序，不激活播放器',()=>{
 const bytes=new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex(String.raw`\title "准备测试" . 3.6.4 0.1 | 2.2.2`));
 const original=new Uint8Array(bytes),result=prepareScore(bytes,'test.gp');
 expect(result.title).toBe('准备测试');expect(result.barCount).toBe(2);expect(result.capabilities).toEqual({canRender:true,canPlay:true});expect(bytes).toEqual(original);
 expect(result.prepared.score.masterBars).toHaveLength(2);
});
it('GP只有休止符可阅读并明确不可播放，不编造音符',()=>{
 const bytes=new exporter.Gp7Exporter().export(importer.ScoreLoader.loadAlphaTex('r.1'));
 expect(prepareScore(bytes,'rest.gp').capabilities).toEqual({canRender:true,canPlay:false});
});
it('来源包和外传元数据都必须通过完整性验证',()=>{
 const pack=packageBytes(sourceBytes(minimalColumns(),['Cmaj7']));
 expect(prepareScore(pack,'source.yopu.json').barCount).toBe(1);
 expect(prepareScore(pack,'download.json').barCount).toBe(1);
 expect(()=>prepareScore(pack,'source.yopu.json',{totalBarNum:99,trailerBarNum:1})).toThrow('预览');
 const data=JSON.parse(new TextDecoder().decode(pack));data.metadata.totalBarNum=99;data.metadata.trailerBarNum=1;
 expect(()=>prepareScore(new TextEncoder().encode(JSON.stringify(data)),'source.yopu.json')).toThrow('预览');
});
it('损坏或非支持输入在准备期失败',()=>{
 expect(()=>prepareScore(new Uint8Array([1]),'bad.gp5')).toThrow('解析失败');
 expect(()=>prepareScore(new Uint8Array([1]),'bad.pdf')).toThrow('Guitar Pro');
});
