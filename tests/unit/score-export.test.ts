import {it,expect,vi} from 'vitest';
import {exportScores} from '../../src/application/score-export';
import type {StoredScore} from '../../src/storage/score-repository';
import type {LibraryScore} from '../../src/core/library';
const scores:LibraryScore[]=[{id:'a',title:'安静',status:'available'},{id:'b',title:'同名',status:'available'},{id:'bad',title:'损坏',status:'unavailable'}];
const stored:StoredScore={document:{schemaVersion:1,id:'a',title:'安静',format:'guitar-pro',originalName:'安静.gp5',originalRef:'x',sha256:'a',parserVersion:'test',importedAt:'2026-12-15',source:{kind:'local',originalName:'安静.gp5'},capabilities:{canRender:true,canPlay:true}},bytes:Uint8Array.of(1,2,3)};
function setup(){return {scores,read:vi.fn(async()=>stored),pdf:vi.fn(async()=>Uint8Array.of(37,80,68,70)),signal:new AbortController().signal,onProgress:vi.fn()};}
it('单首保留原文件名、原始字节，多首导出UTF-8 ZIP及清单',async()=>{
 const p=setup(),single=await exportScores({...p,ids:['a'],format:'original'});expect(single).toEqual({name:'安静.gp5',type:'application/octet-stream',bytes:stored.bytes});expect(p.pdf).not.toHaveBeenCalled();
 const zip=await exportScores({...p,ids:['a','b'],format:'original'});expect(zip.type).toBe('application/zip');expect(new DataView(zip.bytes.buffer).getUint16(6,true)&0x800).toBe(0x800);expect(new TextDecoder().decode(zip.bytes)).toContain('manifest.json');
});
it('PDF单首直接下载，多首同名PDF不会覆盖，按顺序渲染',async()=>{
 const p=setup(),single=await exportScores({...p,ids:['a'],format:'pdf'});expect(single.name).toBe('安静.pdf');expect(single.type).toBe('application/pdf');
 const zip=await exportScores({...p,scores:[scores[0],{...scores[1],title:'安静'}],ids:['a','b'],format:'pdf'});const text=new TextDecoder().decode(zip.bytes);expect(text).toContain('安静.pdf');expect(text).toContain('安静 (2).pdf');expect(p.pdf).toHaveBeenCalledTimes(3);
});
it('去重选择ID，原曲库入口可强制单首ZIP',async()=>{const p=setup();const zip=await exportScores({...p,ids:['a','a'],format:'original',forceZip:true});expect(p.read).toHaveBeenCalledTimes(1);expect(zip.type).toBe('application/zip');});
it.each([{ids:[]},{ids:['bad']},{ids:['missing']}])('空选择、不可用与失效ID拒绝导出 $ids',async({ids})=>{const p=setup();await expect(exportScores({...p,ids,format:'original'})).rejects.toThrow();expect(p.read).not.toHaveBeenCalled();});
it('读取或PDF失败带曲名，停止后续处理',async()=>{const p=setup();p.read.mockRejectedValueOnce(new Error('校验失败'));await expect(exportScores({...p,ids:['a','b'],format:'original'})).rejects.toThrow('安静');expect(p.read).toHaveBeenCalledTimes(1);p.pdf.mockRejectedValueOnce('failed');await expect(exportScores({...p,ids:['b'],format:'pdf'})).rejects.toThrow('同名');});
it('开始前及读取过程中取消均不生成结果',async()=>{const p=setup(),controller=new AbortController();controller.abort();await expect(exportScores({...p,ids:['a'],format:'pdf',signal:controller.signal})).rejects.toThrow('取消');expect(p.read).not.toHaveBeenCalled();const next=new AbortController();p.read.mockImplementationOnce(async()=>{next.abort();return stored;});await expect(exportScores({...p,ids:['a'],format:'pdf',signal:next.signal})).rejects.toThrow('取消');expect(p.pdf).not.toHaveBeenCalled();});
it('PDF生成后取消不交付，发布逐首进度',async()=>{const p=setup(),controller=new AbortController();p.pdf.mockImplementationOnce(async()=>{controller.abort();return new Uint8Array();});await expect(exportScores({...p,ids:['a'],format:'pdf',signal:controller.signal})).rejects.toThrow('取消');expect(p.onProgress).toHaveBeenCalledWith(expect.objectContaining({completed:0,total:1,title:'安静'}));});
