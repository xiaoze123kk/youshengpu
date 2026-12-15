export type Query=(sql:string,bind?:Array<string|Uint8Array>)=>Record<string,unknown>[];
/** SQLite storage preserves the repository's staging/immutable commit contract. */
export class SqliteStorage {
 constructor(private query:Query){query('CREATE TABLE IF NOT EXISTS entries(path TEXT PRIMARY KEY, bytes BLOB)');}
 listDirectories(path:string):string[]{return this.query("SELECT substr(path, length(?) + 2) AS name FROM entries WHERE bytes IS NULL AND substr(path,1,length(?) + 1)=? || '/' AND instr(substr(path,length(?) + 2),'/')=0 ORDER BY path",[path,path,path,path]).map(row=>String(row.name));}
 readBytes(path:string):Uint8Array{const row=this.query('SELECT bytes FROM entries WHERE path=?',[path])[0];if(!(row?.bytes instanceof Uint8Array))throw new Error('保存的曲谱文件不存在');return row.bytes;}
 writeBytes(path:string,bytes:Uint8Array){const parent=path.slice(0,path.lastIndexOf('/'));if(!this.query('SELECT path FROM entries WHERE path=? AND bytes IS NULL',[parent]).length)throw new Error('曲谱目录不存在');this.query('INSERT INTO entries(path,bytes) VALUES(?,?) ON CONFLICT(path) DO UPDATE SET bytes=excluded.bytes',[path,bytes]);}
 createDirectory(path:string){this.query('INSERT INTO entries(path,bytes) VALUES(?,NULL)',[path]);}
 commitDirectory(staging:string,final:string){
  this.query('BEGIN IMMEDIATE');
  try{
   if(!this.query('SELECT path FROM entries WHERE path=? AND bytes IS NULL',[staging]).length)throw new Error('暂存曲谱不存在');
   this.query("INSERT INTO entries(path,bytes) SELECT ? || substr(path,length(?) + 1),bytes FROM entries WHERE path=? OR substr(path,1,length(?) + 1)=? || '/'",[final,staging,staging,staging,staging]);
   this.removeDirectory(staging);this.query('COMMIT');
  }catch(error){this.query('ROLLBACK');throw error;}
 }
 removeDirectory(path:string){this.query("DELETE FROM entries WHERE path=? OR substr(path,1,length(?) + 1)=? || '/'",[path,path,path]);}
 readLibraryState():Uint8Array|null{try{return this.readBytes('library-state/state.json');}catch{return null;}}
 writeLibraryState(bytes:Uint8Array){try{this.createDirectory('library-state');}catch{}this.writeBytes('library-state/state.json',bytes);}
}
