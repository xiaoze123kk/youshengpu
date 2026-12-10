// Independent reader for the version-1 columnar score payload. No site code is executed.
// Keep the original .yopu.json alongside the model: unknown columns remain in that source.
export type Fields=Record<string,number|string|null>;
export interface YopuNote {fields:Fields;bends:Fields[];}
export interface YopuBeat {fields:Fields;notes:YopuNote[];automations:Fields[];lyrics:Fields[];whammy:Fields[];}
export interface YopuVoice {fields:Fields;beats:YopuBeat[];}
export interface YopuBar {fields:Fields;voices:YopuVoice[];}
export interface YopuChord {fields:Fields;barres:number[];strings:Fields[];}
export interface YopuStaff {fields:Fields;tuning:number[];bars:YopuBar[];chords:YopuChord[];}
export interface YopuTrack {fields:Fields;staves:YopuStaff[];}
export interface YopuMasterBar {fields:Fields;section:Fields|null;automations:Fields[];}
export interface YopuScore {fields:Fields;masterBars:YopuMasterBar[];tracks:YopuTrack[];}

type Spec=readonly [name:string,id:number,kind:'n'|'s'|'u'|'nullable'|readonly number[],fallback:number|string|null];
const duration=[6,4,0,5,8,2,9,3,1,10,7] as const;
const octave=[4,3,0,2,1] as const;
const fingers=[3,2,1,4,-2,-1,0] as const;
const zigzag=(v:number)=>v%2===0?v/2:-(v+1)/2;
const invalid=()=>new Error('有谱么曲谱数据损坏、结构超限或版本不受支持');

class Cursor {
  position=0;
  constructor(readonly bytes:Uint8Array,readonly float=false){}
  uint():number {
    let value=0,multiplier=1;
    for(let i=0;i<8;i++){
      if(this.position>=this.bytes.length)throw invalid();
      const byte=this.bytes[this.position++];value+=(byte%128)*multiplier;
      if(!Number.isSafeInteger(value))throw invalid();
      if(byte<128)return value;
      multiplier*=128;
    }
    throw invalid();
  }
  number():number {
    if(!this.float)return zigzag(this.uint());
    const data=this.take(8);const value=new DataView(data.buffer,data.byteOffset,8).getFloat64(0,true);
    if(!Number.isFinite(value))throw invalid();return value;
  }
  take(length:number):Uint8Array {
    if(length>this.bytes.length-this.position)throw invalid();
    const data=this.bytes.subarray(this.position,this.position+length);this.position+=length;return data;
  }
}

class Columns {
  private streams=new Map<number,Cursor>();
  private used=new Set<number>();
  private strings:string[]=[];
  private nodes=0;
  constructor(bytes:Uint8Array){
    if(bytes.length<3||bytes.length>8*1024*1024||bytes[0]!==1)throw invalid();
    const root=new Cursor(bytes);root.position=1;
    const count=root.uint();if(count>65536)throw invalid();
    const decoder=new TextDecoder('utf-8',{fatal:true});
    for(let i=0;i<count;i++)this.strings.push(decoder.decode(root.take(root.uint())));
    const streamCount=root.uint();if(streamCount>512)throw invalid();
    for(let i=0;i<streamCount;i++){
      const tag=root.uint(),id=Math.floor(tag/2),length=root.uint();
      if(this.streams.has(id))throw invalid();
      this.streams.set(id,new Cursor(root.take(length),tag%2===1));
    }
    if(root.position!==bytes.length)throw invalid();
  }
  count(id:number,limit=10000):number {
    const value=this.value(id,'u',0) as number;
    this.nodes+=value;
    if(value>limit||this.nodes>200000)throw invalid();return value;
  }
  value(id:number,kind:Spec[2],fallback:Spec[3]):number|string|null {
    const stream=this.streams.get(id);
    if(!stream||stream.bytes.length===0)return fallback;
    this.used.add(id);
    if(kind==='n')return stream.number();
    const raw=stream.uint();
    if(kind==='u')return raw;
    if(kind==='nullable')return raw===0?null:zigzag(raw-1);
    if(kind==='s'){
      if(raw===0)return null;
      if(raw>this.strings.length)throw invalid();return this.strings[raw-1];
    }
    if(raw>=kind.length)throw invalid();return kind[raw];
  }
  fields(specs:readonly Spec[]):Fields {
    return Object.fromEntries(specs.map(([name,id,kind,fallback])=>[name,this.value(id,kind,fallback)]));
  }
  list<T>(id:number,read:()=>T,limit?:number):T[]{return Array.from({length:this.count(id,limit)},read);}
  finish(){for(const id of this.used){const stream=this.streams.get(id)!;if(stream.position!==stream.bytes.length)throw invalid();}}
}

const rootSpec:Spec[]=[['title',51,'s',''],['subtitle',83,'s',''],['artist',132,'s',''],['album',126,'s',''],['words',17,'s',''],['music',97,'s',''],['copyright',84,'s',''],['tab',139,'s',''],['instructions',44,'s',''],['notices',94,'s',''],['tempo',117,'n',120]];
const masterSpec:Spec[]=[['alternateEndings',85,'n',0],['number',48,'n',-1],['key',67,[-2,1,-7,2,-4,7,0,5,-1,3,6,4,-6,-5,-3],0],['keyType',100,[1,0],0],['repeatCount',119,'n',0],['numerator',123,'n',4],['denominator',50,'n',4],['tripletFeel',38,[2,4,1,5,6,0,3],0],['flags',137,'u',0]];
const trackSpec:Spec[]=[['volume',101,'n',15],['balance',20,'n',8],['port',14,'n',1],['program',108,'n',0],['channel',26,'n',0],['secondaryChannel',64,'n',0],['color',1,'n',0],['name',116,'s',''],['shortName',124,'s',''],['flags',59,'u',0]];
const staffSpec:Spec[]=[['capo',46,'n',0],['transposition',39,'n',0],['displayTransposition',37,'n',0],['type',58,[1,3,0,2],1],['lines',21,'n',5]];
const barSpec:Spec[]=[['clef',4,[2,4,1,3,0],4],['octave',22,octave,2],['simile',12,[2,0,3,1],0]];
const beatSpec:Spec[]=[['bendStyle',89,[0,1,2],0],['octave',11,octave,2],['duration',35,duration,6],['dots',127,'n',0],['text',75,'s',null],['brush',77,[2,0,4,1,5,3],0],['brushDuration',141,'n',0],['tupletDenominator',73,'n',-1],['tupletNumerator',60,'n',-1],['whammyType',28,[1,5,3,2,4,6,0],0],['vibrato',88,[2,0,1],0],['chord',57,'nullable',null],['beam',80,[3,4,2,0,1],0],['grace',118,[1,2,0,3],0],['pick',79,[1,2,0],0],['tremolo',120,'nullable',null],['crescendo',70,[0,2,1],0],['dynamics',107,[1,4,6,0,3,7,2,5],4],['stem',113,'nullable',null],['ottava',33,[1,2,0],0],['flags',34,'u',0]];
const noteSpec:Spec[]=[['accent',55,[2,0,1],0],['bendType',69,[7,0,1,2,5,8,4,6,3],0],['bendStyle',23,[0,1,2],0],['fret',6,'n',-1],['string',30,'n',-1],['octave',24,'n',-1],['tone',74,'n',-1],['percussion',8,'n',-1],['harmonicType',72,[6,4,2,3,0,5,1],0],['harmonicValue',91,'n',0],['slideIn',128,[0,1,2],0],['slideOut',68,[2,5,4,0,1,3,6],0],['vibrato',92,[2,0,1],0],['tieOrigin',41,'nullable',null],['slurDestination',65,'nullable',null],['leftFinger',93,fingers,-2],['rightFinger',43,fingers,-2],['trillFret',121,'n',-1],['trillSpeed',56,duration,3],['durationPercent',138,'n',1],['accidental',95,[4,0,6,5,3,2,1],0],['flags',2,'u',0]];

export function readYopuScore(bytes:Uint8Array):YopuScore {
  const c=new Columns(bytes);
  const automation=(spec:readonly number[])=>c.fields([['type',spec[0],[0,1,2,3],0],['value',spec[1],'n',0],['ratio',spec[2],'n',0],['text',spec[3],'s',''],['flags',spec[4],'u',0]]);
  const note=():YopuNote=>({fields:c.fields(noteSpec),bends:c.list(18,()=>c.fields([['offset',122,'n',0],['value',130,'n',0]]))});
  const beat=():YopuBeat=>({fields:c.fields(beatSpec),notes:c.list(104,note,64),automations:c.list(10,()=>automation([5,87,54,98,66]),64),lyrics:c.list(131,()=>c.fields([['text',49,'s',''],['flags',114,'u',0]]),32),whammy:c.list(125,()=>c.fields([['offset',105,'n',0],['value',135,'n',0]]),64)});
  const voice=():YopuVoice=>({fields:c.fields([['flags',62,'u',0]]),beats:c.list(40,beat,1024)});
  const bar=():YopuBar=>({fields:c.fields(barSpec),voices:c.list(3,voice,16)});
  const chord=():YopuChord=>({fields:c.fields([['name',29,'s',''],['firstFret',133,'n',1]]),barres:c.list(25,()=>c.value(103,'n',0) as number,16),...chordTail()});
  function chordTail(){const fields=c.fields([['flags',78,'u',0]]);return {displayFlags:fields.flags,strings:c.list(129,()=>c.fields([['fret',0,'n',-1],['finger',82,fingers,-1]]),16)};}
  const staff=():YopuStaff=>{
    const fields=c.fields(staffSpec),tuning=c.list(96,()=>c.value(112,'n',0) as number,16),bars=c.list(99,bar),chords=c.list(86,chord,4096);
    return {fields,tuning,bars,chords};
  };
  const fields=c.fields(rootSpec);
  const masterBars=c.list(52,()=>{
    const fields=c.fields(masterSpec);
    const section=c.count(47,1)?c.fields([['marker',71,'s',''],['text',111,'s',''],['offset',115,'n',0]]):null;
    const automations=c.list(140,()=>automation([16,27,32,102,53]),128);
    // Retain alignment of optional sync/fermata data without treating it as note timing.
    c.list(36,()=>c.fields([['ratio',63,'n',0],['occurrence',136,'n',0],['time',109,'n',0],['unused',90,'n',0]]),128);
    c.list(15,()=>{c.value(9,'n',0);return c.fields([['type',45,[0,1,2],0],['length',61,'n',0]]);},128);
    return {fields,section,automations};
  });
  const tracks=c.list(13,()=>({fields:c.fields(trackSpec),staves:c.list(81,staff,8)}),64);
  if(!masterBars.length||!tracks.length)throw new Error('有谱么曲谱没有完整的音符播放结构');
  c.finish();return {fields,masterBars,tracks};
}
