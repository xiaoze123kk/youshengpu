import {PDFDocument,pushGraphicsState,popGraphicsState,concatTransformationMatrix,drawObject} from 'pdf-lib';
import type {LibraryScore} from '../../core/library';
import type {StoredScore} from '../../storage/score-repository';
import {PDF_WIDTH,PDF_HEIGHT,PDF_HEADER,pdfPages} from '../../core/pdf-layout';
import {checkExport} from '../../application/score-export';
import {renderScoreGraphic} from './score-preview';
import {rgbPngImage} from '../../core/png-image';

async function rasterize(svg:string,signal:AbortSignal):Promise<HTMLImageElement>{
 checkExport(signal);
 const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'}));
 try{return await new Promise<HTMLImageElement>((resolve,reject)=>{
  const image=new Image();let finished=false;
  const finish=(error?:Error)=>{if(finished)return;finished=true;clearTimeout(timeout);signal.removeEventListener('abort',abort);image.onload=null;image.onerror=null;if(error){image.src='';reject(error);}else resolve(image);};
  const abort=()=>finish(new Error('导出已取消'));
  const timeout=setTimeout(()=>finish(new Error('PDF 图片生成超时，请重试')),30000);
  signal.addEventListener('abort',abort,{once:true});image.onload=()=>finish();image.onerror=()=>finish(new Error('PDF 谱面图片生成失败'));image.src=url;
 });}finally{URL.revokeObjectURL(url);}
}
/** A silent, fixed-width layout. At most one 300dpi page canvas is alive. */
export async function renderScorePdf(stored:StoredScore,score:LibraryScore,signal:AbortSignal):Promise<Uint8Array>{
 checkExport(signal);
 const graphic=await renderScoreGraphic(stored,PDF_WIDTH,signal);
 checkExport(signal);await document.fonts.ready;checkExport(signal);
 const pages=pdfPages(graphic.layout.systems,graphic.height),pdf=await PDFDocument.create();
 pdf.setTitle(score.title);if(score.artist)pdf.setAuthor(score.artist);pdf.setCreator('有声谱');
 for(const [index,page] of pages.entries()){
  checkExport(signal);
  const scale=Math.min(page.scale,PDF_WIDTH/graphic.width);
  const fragments=graphic.layout.fragments.filter(part=>part.bounds.y<page.bottom&&part.bounds.y+part.bounds.height>page.top).map(part=>`<g transform="translate(${part.bounds.x} ${part.bounds.y})">${part.svg}</g>`).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${PDF_WIDTH}" height="${PDF_HEIGHT}" viewBox="0 0 ${PDF_WIDTH} ${PDF_HEIGHT}">${graphic.style}<svg x="0" y="${PDF_HEADER}" width="${PDF_WIDTH}" height="${(page.bottom-page.top)*scale}" viewBox="0 ${page.top} ${PDF_WIDTH/scale} ${page.bottom-page.top}">${fragments}</svg></svg>`;
  const image=await rasterize(svg,signal);checkExport(signal);
  const canvas=document.createElement('canvas'),ratio=300/96;
  canvas.width=Math.ceil(PDF_WIDTH*ratio);canvas.height=Math.ceil(PDF_HEIGHT*ratio);
  try{
   const context=canvas.getContext('2d',{alpha:false});if(!context)throw new Error('当前浏览器无法生成 PDF 图片');
   context.scale(ratio,ratio);context.fillStyle='#fff';context.fillRect(0,0,PDF_WIDTH,PDF_HEIGHT);context.drawImage(image,0,0,PDF_WIDTH,PDF_HEIGHT);
   if(index===0){context.fillStyle='#262b35';context.font='600 22px "Microsoft YaHei", sans-serif';context.fillText(score.title,8,28,PDF_WIDTH-16);if(score.artist){context.fillStyle='#656b76';context.font='13px "Microsoft YaHei", sans-serif';context.fillText(score.artist,8,51,PDF_WIDTH-16);}}
   context.fillStyle='#777';context.font='11px sans-serif';context.textAlign='center';context.fillText(`${index+1} / ${pages.length}`,PDF_WIDTH/2,PDF_HEIGHT-5);
   const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PDF 图片编码失败')),'image/png'));
   checkExport(signal);const bytes=new Uint8Array(await blob.arrayBuffer()),rgb=rgbPngImage(bytes);checkExport(signal);
   const sheet=pdf.addPage([210*72/25.4,297*72/25.4]),x=12*72/25.4,y=x,width=186*72/25.4,height=273*72/25.4;
   if(rgb){
    const ref=pdf.context.register(pdf.context.stream(rgb.data,{Type:'XObject',Subtype:'Image',Width:rgb.width,Height:rgb.height,ColorSpace:'DeviceRGB',BitsPerComponent:8,Filter:'FlateDecode',DecodeParms:pdf.context.obj({Predictor:15,Colors:3,BitsPerComponent:8,Columns:rgb.width})}));
    const name=sheet.node.newXObject('Score',ref);sheet.pushOperators(pushGraphicsState(),concatTransformationMatrix(width,0,0,height,x,y),drawObject(name),popGraphicsState());
   }else{
    const png=await pdf.embedPng(bytes);await png.embed();sheet.drawImage(png,{x,y,width,height});
   }
  }finally{canvas.width=0;canvas.height=0;image.src='';}
  // Give cancellation/navigation an opportunity between expensive pages.
  await new Promise<void>(resolve=>setTimeout(resolve,0));
 }
 checkExport(signal);const bytes=await pdf.save();checkExport(signal);return bytes;
}
