const uint=(v:number):number[]=>{const out=[];do{const b=v%128;v=Math.floor(v/128);out.push(b+(v?128:0));}while(v);return out;};
export function sourceBytes(columns:Record<number,number[]>,strings:string[]=[]):Uint8Array {
  const out=[1,...uint(strings.length)];
  for(const text of strings){const b=new TextEncoder().encode(text);out.push(...uint(b.length),...b);}
  out.push(...uint(Object.keys(columns).length));
  for(const [id,values] of Object.entries(columns)){const bytes=values.flatMap(uint);out.push(...uint(Number(id)*2),...uint(bytes.length),...bytes);}
  return Uint8Array.from(out);
}
export const minimalColumns=()=>({52:[1],13:[1],81:[1],99:[1],3:[1],40:[1],104:[1],96:[6],112:[80,90,100,110,118,128],6:[6],30:[0],35:[3],29:[1],86:[1],129:[6],0:[0,2,0,4,6,1],57:[1]});
export const packageBytes=(bytes:Uint8Array)=>new TextEncoder().encode(JSON.stringify({schema:'youshengpu.source.yopu',version:1,source:{provider:'yopu',id:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'},metadata:{title:'原创测试'},content:{encoding:'base64',format:'yopu-internal',data:Buffer.from(bytes).toString('base64')}}));
