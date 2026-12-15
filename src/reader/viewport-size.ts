export interface ViewportSize {width:number;height:number;}
export interface BrowserViewport extends ViewportSize {dpr:number;}

/** Browser zoom changes CSS pixels without changing the physical window. */
export class ReaderViewportSize {
 private previous:BrowserViewport|null=null;
 private layout:ViewportSize|null=null;
 private zoomed=false;
 measure(size:ViewportSize,viewport:BrowserViewport):ViewportSize|null {
  if(size.width<=0||size.height<=0)return this.layout;
  const previous=this.previous;
  if(previous){
   const tolerance=3*Math.max(previous.dpr,viewport.dpr);
   const resized=Math.abs(previous.width*previous.dpr-viewport.width*viewport.dpr)>tolerance||Math.abs(previous.height*previous.dpr-viewport.height*viewport.dpr)>tolerance;
   if(resized)this.zoomed=false;
   else if(previous.dpr!==viewport.dpr)this.zoomed=true;
  }
  this.previous=viewport;
  if(!this.zoomed||!this.layout)this.layout=size;
  return this.layout;
 }
}
