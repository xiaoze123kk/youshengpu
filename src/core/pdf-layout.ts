import type {SystemGeometry} from './contracts';
import {paginateSystems} from '../reader/pagination';

// A4 with 12mm margins, measured in CSS px (96dpi), independent of screen zoom.
export const PDF_WIDTH=186*96/25.4;
export const PDF_HEIGHT=273*96/25.4;
export const PDF_HEADER=68;
export const PDF_FOOTER=24;
export function pdfPages(systems:readonly SystemGeometry[],totalHeight:number){
 if(!systems.length)throw new Error('没有可导出的完整谱行');
 const height=PDF_HEIGHT-PDF_HEADER-PDF_FOOTER;
 return paginateSystems([...systems],height,totalHeight).map(page=>({...page,scale:Math.min(1,height/Math.max(1,page.bottom-page.top))}));
}
