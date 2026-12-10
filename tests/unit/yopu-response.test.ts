import {describe,it,expect} from 'vitest';
import {brotliCompressSync,brotliDecompressSync} from 'node:zlib';
import {decodeYopuResponse} from '../../src/sources/yopu/response';

function packet(meta:unknown,score?:Uint8Array){
  const header=brotliCompressSync(Buffer.from(JSON.stringify(meta)));
  const tail=score?brotliCompressSync(score):new Uint8Array();
  const bytes=Buffer.alloc(4+header.length+tail.length);bytes.writeUInt32LE(header.length);bytes.set(header,4);bytes.set(tail,4+header.length);
  let state=bytes.length%65536;
  for(let i=bytes.length-1;i>0;i--){state=(state*601+11)%65536;const j=Math.floor(state/65536*(i+1));[bytes[i],bytes[j]]=[bytes[j],bytes[i]];}
  return bytes;
}
const decompress=(bytes:Uint8Array)=>new Uint8Array(brotliDecompressSync(bytes,{maxOutputLength:8*1024*1024}));
const meta={id:'6PMV0bzp',title:'验证曲',artist:'原创',format:'gp',bpm:75,capo:3};
describe('CDP 曲谱响应容器',()=>{
  it('恢复元数据和原始谱数据，保留输入不变',()=>{
    const bytes=packet(meta,new Uint8Array([1,2,3]));const original=Buffer.from(bytes);
    const result=decodeYopuResponse(bytes,'6PMV0bzp',decompress);
    expect(result.metadata).toEqual(meta);expect(result.score).toEqual(new Uint8Array([1,2,3]));expect(bytes).toEqual(original);
  });
  it('元数据没有谱数据时明确返回空值',()=>{
    expect(decodeYopuResponse(packet(meta),'6PMV0bzp',decompress).score).toBeNull();
  });
  it('额度响应不能当作下载成功',()=>{
    expect(()=>decodeYopuResponse(packet({quotaExceeded:true}),'6PMV0bzp',decompress)).toThrow('今日免费额度已用完');
  });
  it('已删除曲谱不能当作下载成功',()=>{
    expect(()=>decodeYopuResponse(packet({sheetGone:true}),'6PMV0bzp',decompress)).toThrow('曲谱已不可用');
  });
  it.each([{},null,[],{...meta,id:'813E9WkP'},{id:meta.id,format:'gp'},{id:meta.id,title:'缺格式'}])('拒绝无效或不对应的元数据 %j',value=>{
    expect(()=>decodeYopuResponse(packet(value),'6PMV0bzp',decompress)).toThrow('元数据无效');
  });
  it.each([new Uint8Array(),new Uint8Array([1,2,3]),new Uint8Array([0,0,0,0]),new Uint8Array([255,255,255,255])])('拒绝损坏容器 %j',bytes=>{
    expect(()=>decodeYopuResponse(bytes,'6PMV0bzp',decompress)).toThrow('响应容器损坏');
  });
  it('限制输入体积',()=>{
    expect(()=>decodeYopuResponse(new Uint8Array(2*1024*1024+1),'6PMV0bzp',decompress)).toThrow('响应过大');
  });
  it('解压和 JSON 错误有明确分类',()=>{
    expect(()=>decodeYopuResponse(packet(meta),'6PMV0bzp',()=>{throw Error('invalid brotli');})).toThrow('响应解压或解析失败');
  });
});
