import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
// Regression fixture: reproduce the former lifetime-held OPFS handles without deleting data.
void (async()=>{
 const sqlite=await sqlite3InitModule(),pool=await sqlite.installOpfsSAHPoolVfs({name:'youshengpu-sqlite',initialCapacity:6,preserveOnInitFailure:true}),db=new pool.OpfsSAHPoolDb('/youshengpu.sqlite3');
 db.exec('CREATE TABLE IF NOT EXISTS entries(path TEXT PRIMARY KEY, bytes BLOB)');db.exec({sql:'INSERT OR REPLACE INTO entries(path,bytes) VALUES(?,?)',bind:['legacy-proof.bin',Uint8Array.of(11,22,33)]});
 self.onmessage=()=>{db.close();pool.pauseVfs();self.postMessage({released:true});};self.postMessage({ready:true});
})();
