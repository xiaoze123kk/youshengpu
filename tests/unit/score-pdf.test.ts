// @vitest-environment jsdom
import {it,expect,vi,beforeEach,afterEach} from 'vitest';
import {Blob as NodeBlob} from 'node:buffer';
import {deflateSync} from 'node:zlib';
import {PDFDocument} from 'pdf-lib';
import type {LibraryScore} from '../../src/core/library';
import type {StoredScore} from '../../src/storage/score-repository';
const mocks=vi.hoisted(()=>({render:vi.fn(),draw:vi.fn(),text:vi.fn(),imageMode:'load',canvasMode:'ok'}));
vi.mock('../../src/engine/alphatab/score-preview',()=>({renderScoreGraphic:mocks.render}));
import {renderScorePdf} from '../../src/engine/alphatab/score-pdf';
const score:LibraryScore={id:'a',title:'中文曲谱',artist:'歌手',status:'available'},stored={} as StoredScore;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
beforeEach(()=>{
 vi.clearAllMocks();mocks.imageMode='load';mocks.canvasMode='ok';
 mocks.render.mockResolvedValue({width:703,height:1500,style:'<defs/>',layout:{systems:[{index:0,top:0,bottom:600,barIndices:[0]},{index:1,top:650,bottom:1500,barIndices:[1]}],fragments:[{bounds:{x:0,y:0,height:600},svg:'<svg/>'}]}});
 Object.defineProperty(document,'fonts',{configurable:true,value:{ready:Promise.resolve()}});
 vi.stubGlobal('Blob',NodeBlob);vi.stubGlobal('Image',class{onload:(()=>void)|null=null;onerror:(()=>void)|null=null;set src(value:string){if(!value)return;queueMicrotask(()=>{if(mocks.imageMode==='error')this.onerror?.();else if(mocks.imageMode==='load'||mocks.imageMode==='double'){const load=this.onload;load?.();if(mocks.imageMode==='double')load?.();}});}});
 vi.stubGlobal('URL',{createObjectURL:vi.fn(()=>'blob:pdf'),revokeObjectURL:vi.fn()});
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>mocks.canvasMode==='missing'?null:({scale:vi.fn(),fillRect:vi.fn(),drawImage:mocks.draw,fillText:mocks.text}) as any);
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(callback=>callback(mocks.canvasMode==='encode'?null:new Blob([png])));
});
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
it('生成独立A4多页PDF，元数据、标题、歌手及页码正确，每页释放资源',async()=>{const bytes=await renderScorePdf(stored,score,new AbortController().signal),pdf=await PDFDocument.load(bytes);expect(pdf.getPageCount()).toBe(2);expect(pdf.getTitle()).toBe('中文曲谱');expect(pdf.getAuthor()).toBe('歌手');expect(mocks.draw).toHaveBeenCalledTimes(2);expect(mocks.text).toHaveBeenCalledWith('1 / 2',expect.any(Number),expect.any(Number));expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);});
it('没有歌手不生成假信息，宽谱等比例适配',async()=>{mocks.render.mockResolvedValueOnce({width:1406,height:100,style:'',layout:{systems:[{index:0,top:0,bottom:100,barIndices:[0]}],fragments:[]}});const pdf=await PDFDocument.load(await renderScorePdf(stored,{...score,artist:undefined},new AbortController().signal));expect(pdf.getAuthor()).toBeUndefined();expect(mocks.text).not.toHaveBeenCalledWith('歌手',expect.anything(),expect.anything(),expect.anything());});
it('迟到的图片完成回调不重复交付或释放',async()=>{mocks.imageMode='double';await renderScorePdf(stored,score,new AbortController().signal);expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);});
it('无透明RGB画布直接嵌入PNG压缩流，保留300DPI且不走像素解码',async()=>{
 const header=Buffer.alloc(33);header.set([137,80,78,71,13,10,26,10]);header.writeUInt32BE(13,8);header.write('IHDR',12);header.writeUInt32BE(1,16);header.writeUInt32BE(1,20);header[24]=8;header[25]=2;
 const data=deflateSync(Uint8Array.of(0,255,255,255)),chunk=Buffer.alloc(12+data.length);chunk.writeUInt32BE(data.length);chunk.write('IDAT',4);chunk.set(data,8);const end=Buffer.alloc(12);end.write('IEND',4);
 vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation(callback=>callback(new Blob([header,chunk,end])));
 const pdf=await PDFDocument.load(await renderScorePdf(stored,score,new AbortController().signal));expect(pdf.getPageCount()).toBe(2);expect(pdf.context.enumerateIndirectObjects().some(([,object])=>object.toString().includes('/Predictor 15'))).toBe(true);
});
it.each(['missing','encode'])('画布不可用或编码失败不返回PDF：%s',async mode=>{mocks.canvasMode=mode;await expect(renderScorePdf(stored,score,new AbortController().signal)).rejects.toThrow('PDF');expect(URL.revokeObjectURL).toHaveBeenCalledOnce();});
it('图片加载失败或超时会清理URL',async()=>{mocks.imageMode='error';await expect(renderScorePdf(stored,score,new AbortController().signal)).rejects.toThrow('图片生成失败');mocks.imageMode='pending';vi.useFakeTimers();const result=renderScorePdf(stored,score,new AbortController().signal),failed=expect(result).rejects.toThrow('超时');await vi.runAllTimersAsync();await failed;expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);});
it('开始前或图片加载中取消不会交付文件',async()=>{const before=new AbortController();before.abort();await expect(renderScorePdf(stored,score,before.signal)).rejects.toThrow('取消');expect(mocks.render).not.toHaveBeenCalled();mocks.imageMode='pending';const during=new AbortController(),result=renderScorePdf(stored,score,during.signal);await vi.waitFor(()=>expect(URL.createObjectURL).toHaveBeenCalled());during.abort();await expect(result).rejects.toThrow('取消');expect(URL.revokeObjectURL).toHaveBeenCalledOnce();});
