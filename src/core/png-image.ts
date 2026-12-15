export interface RgbPngImage {width:number;height:number;data:Uint8Array;}

/** Canvas PNG fast path: PDF can decode the same RGB scanlines and PNG predictors.
 * Other PNG encodings use the PDF library's general decoder. No pixel conversion. */
export function rgbPngImage(bytes:Uint8Array):RgbPngImage|null{
 if(bytes.length<45)return null;
 if(![137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value))return null;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(view.getUint32(8)!==13||view.getUint32(12)!==0x49484452)return null;
 if(![8,2,0,0,0].every((value,index)=>bytes[24+index]===value))return null;
 const width=view.getUint32(16),height=view.getUint32(20);
 if(!width||!height)return null;
 const parts:Uint8Array[]=[];let offset=33;
 while(offset+12<=bytes.length){
  const length=view.getUint32(offset),type=view.getUint32(offset+4);
  if(offset+12+length>bytes.length)return null;
  if(type===0x49444154)parts.push(bytes.subarray(offset+8,offset+8+length));
  if(type===0x49454e44){
   if(!parts.length)return null;
   const data=new Uint8Array(parts.reduce((sum,part)=>sum+part.length,0));let position=0;
   for(const part of parts){data.set(part,position);position+=part.length;}
   return {width,height,data};
  }
  offset+=12+length;
 }
 return null;
}
