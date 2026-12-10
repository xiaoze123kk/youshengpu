/** Fixed local fixtures only; query parameters never become arbitrary network or filesystem paths. */
export function selectSpikeSample(params:URLSearchParams):string{
 const sample=params.get('sample')||(params.get('gp')==='1'?'gp':'yopu');
 const samples:Readonly<Record<string,string>>={yopu:'/local-library/6PMV0bzp.yopu.json',gp:'/samples/afternoon.gp',repeats:'/local-library/reader-repeats.gp5'};
 if(!Object.hasOwn(samples,sample))throw new Error('未知的验证样本');
 return samples[sample];
}
