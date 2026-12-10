import {it,expect} from 'vitest';
import {createYopuPackage,readYopuPackage} from '../../src/sources/yopu/package';
it('来源完整metadata和解压原始score字节写入版本包，不丢重复/时序字段',()=>{
 const bytes=Uint8Array.from({length:40000},(_,i)=>i%256),metadata={id:'6PMV0bzp',title:'合法样本',format:'gp',totalBarNum:99,trailerBarNum:27,extra:{repeats:[1,2]}};
 const packed=createYopuPackage({sourceId:'6PMV0bzp',metadata,score:bytes});
 expect(readYopuPackage(packed)).toEqual({id:'6PMV0bzp',title:'合法样本',metadata,bytes});
 expect(JSON.parse(new TextDecoder().decode(packed)).source.url).toBe('https://yopu.co/view/6PMV0bzp');
});
it('空score、来源ID不符、不合法metadata和超大原始score不可封装',()=>{
 const metadata={id:'6PMV0bzp',title:'曲谱',format:'gp'};
 for(const patch of [{sourceId:'wrong'},{metadata:{...metadata,id:'abcdefgh'}},{metadata:null},{metadata:{id:'6PMV0bzp',title:1}},{score:new Uint8Array()},{score:new Uint8Array(8*1024*1024+1)}]){
  expect(()=>createYopuPackage({sourceId:'6PMV0bzp',metadata,score:new Uint8Array([1]),...patch} as never)).toThrow();
 }
 expect(()=>createYopuPackage({sourceId:'6PMV0bzp',metadata:{...metadata,extra:'a'.repeat(1024*1024)},score:Uint8Array.of(1)})).toThrow('元数据');
});
it('旧版本缺失或非对象metadata仍可读取原字节并返回空metadata',()=>{
 const valid=JSON.parse(new TextDecoder().decode(createYopuPackage({sourceId:'6PMV0bzp',metadata:{id:'6PMV0bzp',title:'x',format:'gp'},score:Uint8Array.of(1)})));
 for(const metadata of [null,[],undefined,'invalid'])expect(readYopuPackage(new TextEncoder().encode(JSON.stringify({...valid,metadata})))).toMatchObject({metadata:{},title:'有谱么曲谱'});
});
