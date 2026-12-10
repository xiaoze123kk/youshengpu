import {it,expect} from 'vitest';
import {validateYopuCompleteness} from '../../src/sources/yopu/completeness';

it('拒绝27/99小节预览，而不把可解析片段算成完整导入',()=>{
 expect(()=>validateYopuCompleteness({totalBarNum:99,trailerBarNum:27},27)).toThrow('预览片段（27/99 小节）');
});
it('允许完整计数和不带预览元数据的原始完整包',()=>{
 expect(()=>validateYopuCompleteness({totalBarNum:99,trailerBarNum:27},99)).not.toThrow();
 expect(()=>validateYopuCompleteness({totalBarNum:99},99)).not.toThrow();
 expect(()=>validateYopuCompleteness({},99)).not.toThrow();
});
it('实际小节数必须是正整数',()=>{
 for(const value of [0,-1,1.5,NaN,Infinity])expect(()=>validateYopuCompleteness({},value)).toThrow('有效小节');
});
it('来源声明计数必须是有效整数，不猜测错误元数据',()=>{
 for(const totalBarNum of [null,'99',0,-1,1.5,NaN,Infinity])expect(()=>validateYopuCompleteness({totalBarNum},99)).toThrow('总小节数');
 for(const trailerBarNum of [null,'27',-1,1.5,NaN,Infinity,100])expect(()=>validateYopuCompleteness({totalBarNum:99,trailerBarNum},99)).toThrow('预览小节数');
 expect(()=>validateYopuCompleteness({trailerBarNum:27},27)).toThrow('缺少总小节数');
 expect(()=>validateYopuCompleteness({totalBarNum:99,trailerBarNum:0},99)).not.toThrow();
});
it('多于声明小节数的响应也不能通过，保持元数据和内容一致',()=>{
 expect(()=>validateYopuCompleteness({totalBarNum:27},99)).toThrow('与声明小节数不一致');
});
