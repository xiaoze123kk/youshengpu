import {it,expect} from 'vitest';
import {CaptureAssembler,parseCaptureStatus,type CaptureReady} from '../../src/sources/yopu/capture';

const identity={version:1,operationId:'test-op',targetId:'6PMV0bzp'};
const ready:CaptureReady={...identity,status:'ready',captureId:'c1',totalBytes:3,chunkBytes:32768,chunkCount:1,encoding:'base64'};
const chunk={...identity,captureId:'c1',index:0,totalBytes:3,chunkBytes:32768,chunkCount:1,encoding:'base64',data:'AQID'};

it('读取pending、cancelled、failed与ready状态，不执行外部内容',()=>{
 for(const status of ['pending','cancelled'])expect(parseCaptureStatus({...identity,status},identity)).toMatchObject({status});
 for(const code of ['response-too-large','capture-read-failed'])expect(parseCaptureStatus({...identity,status:'failed',code},identity)).toMatchObject({code});
 expect(parseCaptureStatus(ready,identity)).toEqual(ready);
 expect(parseCaptureStatus(null,identity)).toBeNull();
});

it('拒绝错误结构、任务、目标、版本、状态与元数据',()=>{
 for(const value of [undefined,[],{},'bad',{...identity,version:2,status:'pending'},{...identity,operationId:'old',status:'pending'},{...identity,targetId:'813E9WkP',status:'pending'},{...identity,status:'unknown'},{...identity,status:'failed',code:'<script>'},{...ready,captureId:''},{...ready,totalBytes:0},{...ready,totalBytes:2097153},{...ready,totalBytes:1.5},{...ready,chunkBytes:1024},{...ready,chunkCount:2},{...ready,encoding:'utf8'}])expect(()=>parseCaptureStatus(value,identity)).toThrow();
 for(const expected of [{...identity,operationId:''},{...identity,operationId:'x'.repeat(129)},{...identity,operationId:'bad op'},{...identity,targetId:'bad'}])expect(()=>parseCaptureStatus(ready,expected)).toThrow();
});

it('按严格顺序合并完整base64字节，完成后不能重放',()=>{
 const assembler=new CaptureAssembler(parseCaptureStatus(ready,identity) as CaptureReady);
 expect(assembler.complete).toBe(false);expect(()=>assembler.finish()).toThrow();
 assembler.append(chunk);expect(assembler.complete).toBe(true);expect(assembler.finish()).toEqual(new Uint8Array([1,2,3]));
 expect(()=>assembler.append(chunk)).toThrow();
});

it('跨块合并，分块长度与末块长度均被校验',()=>{
 const raw=new Uint8Array(32769);raw[32768]=9;
 const meta={...ready,totalBytes:raw.length,chunkCount:2};const assembler=new CaptureAssembler(meta);
 assembler.append({...chunk,totalBytes:raw.length,chunkCount:2,data:Buffer.from(raw.subarray(0,32768)).toString('base64')});
 assembler.append({...chunk,index:1,totalBytes:raw.length,chunkCount:2,data:'CQ=='});
 expect(assembler.finish()).toEqual(raw);
});

it('最大2MiB响应恰好64块，完整还原字节',()=>{
 const raw=new Uint8Array(2097152);raw[0]=1;raw[raw.length-1]=9;
 const meta={...ready,totalBytes:raw.length,chunkCount:64},assembler=new CaptureAssembler(meta);
 for(let index=0;index<64;index++)assembler.append({...chunk,totalBytes:raw.length,chunkCount:64,index,data:Buffer.from(raw.subarray(index*32768,(index+1)*32768)).toString('base64')});
 expect(assembler.finish()).toEqual(raw);
});

it('损坏和过期分块不会推进组装位置',()=>{
 const badValues=[null,[],{}, {...chunk,operationId:'old'},{...chunk,targetId:'813E9WkP'},{...chunk,captureId:'c2'},{...chunk,index:1},{...chunk,index:.5},{...chunk,version:2},{...chunk,totalBytes:4},{...chunk,chunkBytes:2},{...chunk,chunkCount:4},{...chunk,encoding:'text'},{...chunk,data:'!'},{...chunk,data:'AQI='},{...chunk,data:'AB=='},{...chunk,data:1},{...chunk,data:'A'.repeat(43693)}];
 for(const bad of badValues){const assembler=new CaptureAssembler(ready);expect(()=>assembler.append(bad)).toThrow();expect(assembler.complete).toBe(false);assembler.append(chunk);expect(assembler.finish()).toEqual(new Uint8Array([1,2,3]));}
 expect(()=>new CaptureAssembler({...ready,totalBytes:0})).toThrow();
 expect(()=>new CaptureAssembler({...identity,status:'pending'} as unknown as CaptureReady)).toThrow('尚未就绪');
});
