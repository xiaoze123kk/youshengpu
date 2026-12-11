/** Drive the continuous range control without confusing it with browser zoom. */
export async function setScoreScale(page,scale){
 await page.getByRole('slider',{name:'谱面大小',exact:true}).evaluate((input,percent)=>{
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,String(percent));
  input.dispatchEvent(new Event('input',{bubbles:true}));
 },Math.round(Number(scale)*100));
}
