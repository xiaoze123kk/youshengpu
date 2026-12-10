import assert from 'node:assert/strict';

/** Assertions shared by the native/headless B0 probes; not part of application behavior. */
export function assertLayoutCoverage(snapshot,expectedBars){
 assert(Number.isInteger(expectedBars)&&expectedBars>0);
 assert(Number.isInteger(snapshot.systemCount)&&snapshot.systemCount>0);
 assert.deepEqual(snapshot.sourceBarIndices,Array.from({length:expectedBars},(_,index)=>index));
 assert.deepEqual(snapshot.sourceSystemIndices,Array.from({length:snapshot.systemCount},(_,index)=>index));
 assert.deepEqual(snapshot.allSystems,snapshot.sourceSystemIndices,'分页谱行必须与引擎谱行逐项一致，不得重复、遗漏或乱序');
 assert.deepEqual(snapshot.allBars,snapshot.sourceBarIndices,'分页小节必须与源谱小节逐项一致，不得重复、遗漏或乱序');
}
export function isExpectedTeardownFailure(failure,startedGeneration,currentGeneration){return failure==='net::ERR_ABORTED'&&Number.isInteger(startedGeneration)&&startedGeneration<currentGeneration;}
