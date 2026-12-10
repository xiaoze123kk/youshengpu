/** Preview data can be structurally valid; declared source length must still match the score. */
export function validateYopuCompleteness(metadata:Record<string,unknown>,barCount:number):void {
  if(!Number.isSafeInteger(barCount)||barCount<1)throw new Error('曲谱缺少有效小节，不能按谱播放');
  const total=metadata.totalBarNum,preview=metadata.trailerBarNum;
  if(total===undefined){
    if(preview!==undefined)throw new Error('来源缺少总小节数，无法确认曲谱完整性');
    return;
  }
  if(typeof total!=='number'||!Number.isSafeInteger(total)||total<1)throw new Error('来源声明的总小节数无效');
  if(preview!==undefined&&(typeof preview!=='number'||!Number.isSafeInteger(preview)||preview<0||preview>total))throw new Error('来源声明的预览小节数无效');
  if(barCount<total)throw new Error(`来源仅提供预览片段（${barCount}/${total} 小节），请在有谱么取得完整曲谱后重试`);
  if(barCount>total)throw new Error('来源曲谱与声明小节数不一致');
}
