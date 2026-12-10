import type {model} from '@coderline/alphatab';
import type {ScoreCapabilities} from '../../core/contracts';
import {inspectGuitarPro,inspectScore,type ScoreSummary} from './inspect';
import {readYopuPackage} from '../../sources/yopu/package';
import {readYopuScore} from '../../sources/yopu/score';
import {validateYopuCompleteness} from '../../sources/yopu/completeness';
import {convertYopuScore} from './yopu';

export interface PreparedScore {score:model.Score; selectedTrack:number; summary:ScoreSummary;}
export function prepareScore(bytes:Uint8Array,name:string,metadata?:Record<string,unknown>):{prepared:PreparedScore;title:string;barCount:number;capabilities:ScoreCapabilities} {
 const pack=/\.json$/i.test(name)?readYopuPackage(bytes):null;
 const prepared=pack?inspectScore(convertYopuScore(readYopuScore(pack.bytes),pack.title),name):inspectGuitarPro(bytes,name);
 if(pack)validateYopuCompleteness(metadata??pack.metadata,prepared.summary.barCount);
 return {prepared,title:prepared.summary.title,barCount:prepared.summary.barCount,capabilities:{canRender:true,canPlay:prepared.summary.noteCount>0}};
}
