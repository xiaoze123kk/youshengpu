/** Read only: pass this function to the authorized browser's DOM evaluation API. */
export function captureRenderedDom() {
  const sheet=document.querySelector('.nier-sheet,.xhe-sheet');
  if(!sheet)throw new Error('当前页面没有可见谱面');
  const html=sheet.outerHTML;
  const chunks:string[]=[];
  for(let start=0;start<html.length;start+=32000)chunks.push(html.slice(start,start+32000));
  return {url:location.href,characters:html.length,svgCount:sheet.querySelectorAll('svg').length,chunks};
}

export function restoreCaptureChunks(chunks:readonly string[],expectedCharacters:number):string {
  if(!Number.isSafeInteger(expectedCharacters)||expectedCharacters<=0||chunks.length===0||chunks.some(chunk=>chunk.length>32000||chunk.includes('[Truncated]')))throw new Error('谱面分段校验失败');
  const html=chunks.join('');
  if(html.length!==expectedCharacters)throw new Error('谱面分段校验失败');
  return html;
}
