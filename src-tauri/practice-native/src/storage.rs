use std::{fs::{self,OpenOptions},io::{Read,Write},path::{Path,PathBuf}};

const MAX_FILE_BYTES:usize=20*1024*1024;
pub fn storage_root(default:PathBuf,override_root:Option<PathBuf>)->Result<PathBuf,String> {
    let root=match override_root {
        None=>default,
        Some(path)=>{
            if !path.is_absolute()||path.components().any(|c|matches!(c,std::path::Component::ParentDir)) {return Err("absolute-private-data-root-required".into())}
            #[cfg(windows)] {
                use std::path::{Component,Prefix};
                if !matches!(path.components().next(),Some(Component::Prefix(prefix)) if matches!(prefix.kind(),Prefix::Disk(b'D'|b'd')|Prefix::VerbatimDisk(b'D'|b'd'))) {return Err("private-test-data-root-must-use-D".into())}
            }
            path
        }
    };
    Ok(root.join("library"))
}
fn failure(error:std::io::Error)->String {format!("private-storage: {error}")}
fn token(value:&str)->bool {
    if value.is_empty()||value.len()>128||!value.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_'||b==b'-') {return false}
    let upper=value.to_ascii_uppercase();
    !matches!(upper.as_str(),"CON"|"PRN"|"AUX"|"NUL")&&!((upper.starts_with("COM")||upper.starts_with("LPT"))&&upper.len()==4&&matches!(upper.as_bytes()[3],b'1'..=b'9'))
}
fn score_id(value:&str)->bool {value.len()==67&&(value.starts_with("gp-")||value.starts_with("yp-"))&&value.as_bytes()[3..].iter().all(|b|b.is_ascii_digit()||matches!(b,b'a'..=b'f'))}
fn parts(path:&str)->Result<Vec<&str>,String> {
    if path.len()>256||path.contains('\\')||path.contains(':')||path.chars().any(char::is_control) {return Err("invalid-private-path".into())}
    let parts:Vec<_>=path.split('/').collect();
    if !(1..=3).contains(&parts.len())||!matches!(parts[0],"staging"|"scores"|"library-state") {return Err("invalid-private-path".into())}
    if parts[0]=="library-state" {if parts.len()!=2||parts[1]!="state.json" {return Err("invalid-private-path".into())};return Ok(parts)}
    if parts.len()>1&&!if parts[0]=="staging" {token(parts[1])} else {score_id(parts[1])} {return Err("invalid-private-path".into())}
    if parts.len()==3&&!matches!(parts[2],"document.json"|"original.bin"|"bad.json") {return Err("invalid-private-path".into())}
    Ok(parts)
}
fn is_link(metadata:&fs::Metadata)->bool {
    #[cfg(windows)] {use std::os::windows::fs::MetadataExt; metadata.file_attributes()&0x400!=0}
    #[cfg(not(windows))] {metadata.file_type().is_symlink()}
}
fn ensure_directory(path:&Path)->Result<(),String> {
    let metadata=fs::symlink_metadata(path).map_err(failure)?;
    if is_link(&metadata)||!metadata.is_dir() {return Err("private-directory-required".into())} Ok(())
}

#[cfg(windows)]
fn rename_no_replace(from:&Path,to:&Path)->Result<(),String> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name="kernel32")]
    unsafe extern "system" {fn MoveFileExW(existing:*const u16,new:*const u16,flags:u32)->i32;}
    let from:Vec<_>=from.as_os_str().encode_wide().chain(Some(0)).collect();
    let to:Vec<_>=to.as_os_str().encode_wide().chain(Some(0)).collect();
    // Same private root/volume; WRITE_THROUGH and deliberately no REPLACE_EXISTING.
    if unsafe {MoveFileExW(from.as_ptr(),to.as_ptr(),0x8)}==0 {return Err(failure(std::io::Error::last_os_error()))} Ok(())
}
#[cfg(not(windows))]
fn rename_no_replace(_from:&Path,_to:&Path)->Result<(),String> {Err("atomic-storage-platform-not-verified".into())}

pub struct PrivateStorage {root:PathBuf}
impl PrivateStorage {
    pub fn new(root:PathBuf)->Result<Self,String>{fs::create_dir_all(&root).map_err(failure)?;ensure_directory(&root)?;Ok(Self{root:fs::canonicalize(root).map_err(failure)?})}
    fn checked(&self,parts:&[&str])->Result<PathBuf,String> {
        ensure_directory(&self.root)?;let mut current=self.root.clone();
        for (index,part) in parts.iter().enumerate() {
            current.push(part);
            match fs::symlink_metadata(&current) {
                Ok(metadata)=>{if is_link(&metadata) {return Err("private-links-forbidden".into())} if index+1<parts.len()&&!metadata.is_dir() {return Err("private-directory-required".into())}}
                Err(error) if error.kind()==std::io::ErrorKind::NotFound=>{},
                Err(error)=>return Err(failure(error)),
            }
        }
        Ok(current)
    }
    pub fn list_directories(&self,path:&str)->Result<Vec<String>,String>{
        let p=parts(path)?;if p.len()!=1 {return Err("private-base-required".into())} let full=self.checked(&p)?;
        let entries=match fs::read_dir(full) {Ok(entries)=>entries,Err(error) if error.kind()==std::io::ErrorKind::NotFound=>return Ok(vec![]),Err(error)=>return Err(failure(error))};
        let mut names=Vec::new();for entry in entries {let entry=entry.map_err(failure)?;let metadata=fs::symlink_metadata(entry.path()).map_err(failure)?;if !is_link(&metadata)&&metadata.is_dir() {names.push(entry.file_name().into_string().map_err(|_|"invalid-private-name")?);}}
        names.sort();Ok(names)
    }
    pub fn read_bytes(&self,path:&str)->Result<Vec<u8>,String>{
        let p=parts(path)?;if p.len()!=3&&p.as_slice()!=["library-state","state.json"] {return Err("private-file-required".into())} let full=self.checked(&p)?;let metadata=fs::metadata(&full).map_err(failure)?;
        if !metadata.is_file() {return Err("private-file-required".into())} if metadata.len()>MAX_FILE_BYTES as u64 {return Err("private-file-too-large".into())}
        let mut bytes=Vec::new();fs::File::open(full).map_err(failure)?.take(MAX_FILE_BYTES as u64+1).read_to_end(&mut bytes).map_err(failure)?;
        if bytes.len()>MAX_FILE_BYTES {return Err("private-file-too-large".into())} Ok(bytes)
    }
    pub fn write_bytes(&self,path:&str,bytes:&[u8])->Result<(),String>{
        let p=parts(path)?;if (p.len()!=3||(p[0]=="scores"&&p[2]!="bad.json"))&&p.as_slice()!=["library-state","state.json"] {return Err("private-write-forbidden".into())}
        if bytes.len()>MAX_FILE_BYTES {return Err("private-file-too-large".into())} let full=self.checked(&p)?;
        ensure_directory(full.parent().ok_or("private-parent-required")?)?;
        let mut file=OpenOptions::new().write(true).create_new(true).open(full).map_err(failure)?;file.write_all(bytes).map_err(failure)?;file.sync_all().map_err(failure)
    }
    pub fn create_directory(&self,path:&str)->Result<(),String>{
        let p=parts(path)?;if p.len()>2||(p.len()==2&&p[0]!="staging") {return Err("private-stage-required".into())} let full=self.checked(&p)?;
        if p.len()==1 {fs::create_dir_all(&full).map_err(failure)?;return ensure_directory(&full)}
        let base=self.checked(&p[..1])?;fs::create_dir_all(&base).map_err(failure)?;ensure_directory(&base)?;fs::create_dir(full).map_err(failure)
    }
    pub fn commit_directory(&self,staging:&str,destination:&str)->Result<(),String>{
        let source=parts(staging)?;let target=parts(destination)?;
        if source.len()!=2||source[0]!="staging"||target.len()!=2||target[0]!="scores" {return Err("private-commit-path-required".into())}
        let from=self.checked(&source)?;ensure_directory(&from)?;self.create_directory("scores")?;let to=self.checked(&target)?;
        if to.try_exists().map_err(failure)? {return Err("private-record-exists".into())} rename_no_replace(&from,&to)
    }
    pub fn remove_directory(&self,path:&str)->Result<(),String>{
        let p=parts(path)?;if p.len()!=2||p[0]!="staging" {return Err("private-stage-required".into())} let full=self.checked(&p)?;
        if !full.try_exists().map_err(failure)? {return Ok(())} ensure_directory(&full)?;
        // Staging is exclusively app-owned. remove_dir_all does not follow Windows reparse points.
        fs::remove_dir_all(full).map_err(failure)
    }
    pub fn read_library_state(&self)->Result<Vec<u8>,String>{self.read_bytes("library-state/state.json")}
    pub fn write_library_state(&self,bytes:&[u8])->Result<(),String>{
        if bytes.len()>MAX_FILE_BYTES{return Err("private-file-too-large".into())}
        let dir=self.checked(&["library-state"])?;if !dir.exists(){fs::create_dir_all(&dir).map_err(failure)?;}
        let full=self.checked(&["library-state","state.json"])?;
        if full.exists(){fs::remove_file(&full).map_err(failure)?;}
        fs::write(full,bytes).map_err(failure)
    }
    pub fn remove_score(&self,id:&str)->Result<(),String>{
        if !score_id(id){return Err("invalid-score-id".into())}
        let full=self.checked(&["scores",id])?;if full.exists(){ensure_directory(&full)?;fs::remove_dir_all(full).map_err(failure)?;}Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs,time::{SystemTime,UNIX_EPOCH}};
    struct Fixture {root:PathBuf,store:PrivateStorage}
    impl Fixture {
        fn new()->Self {
            let root=std::env::temp_dir().join(format!("ysp-storage-{}-{}",std::process::id(),SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
            fs::create_dir_all(&root).unwrap();let store=PrivateStorage::new(root.clone()).unwrap();Self{root,store}
        }
    }
    impl Drop for Fixture {fn drop(&mut self){let _=fs::remove_dir_all(&self.root);}}
    fn score_id()->String {format!("gp-{}","a".repeat(64))}
    #[test] fn process_data_override_is_absolute_and_stays_on_d() {
        assert_eq!(storage_root(PathBuf::from("default"),None).unwrap(),PathBuf::from("default").join("library"));
        assert!(storage_root(PathBuf::from("default"),Some(PathBuf::from("relative"))).is_err());
        #[cfg(windows)] {
            for invalid in ["C:/another-app","D:/private/../escape","//server/share/data"] {assert!(storage_root(PathBuf::new(),Some(PathBuf::from(invalid))).is_err());}
            assert_eq!(storage_root(PathBuf::new(),Some(PathBuf::from("D:/private-youshengpu-test"))).unwrap(),PathBuf::from("D:/private-youshengpu-test/library"));
        }
    }
    #[test] fn stages_flushes_and_atomically_commits_original_bytes() {
        let f=Fixture::new();assert!(f.store.list_directories("scores").unwrap().is_empty());
        f.store.create_directory("staging").unwrap();f.store.create_directory("staging").unwrap();
        f.store.create_directory("staging/op_1").unwrap();
        f.store.write_bytes("staging/op_1/original.bin",&[0,255,3]).unwrap();
        f.store.write_bytes("staging/op_1/document.json",b"{}").unwrap();
        assert!(f.store.create_directory("staging/op_1").is_err());
        let destination=format!("scores/{}",score_id());f.store.commit_directory("staging/op_1",&destination).unwrap();
        assert_eq!(f.store.read_bytes(&format!("{destination}/original.bin")).unwrap(),vec![0,255,3]);
        assert_eq!(f.store.list_directories("scores").unwrap(),vec![score_id()]);
        assert!(f.store.list_directories("staging").unwrap().is_empty());
        let restarted=PrivateStorage::new(f.root.clone()).unwrap();assert_eq!(restarted.read_bytes(&format!("{destination}/document.json")).unwrap(),b"{}");
    }
    #[test] fn refuses_existing_records_and_preserves_both_on_failed_commit() {
        let f=Fixture::new();let destination=format!("scores/{}",score_id());
        for token in ["first","second"] {f.store.create_directory(&format!("staging/{token}")).unwrap();f.store.write_bytes(&format!("staging/{token}/original.bin"),token.as_bytes()).unwrap();}
        f.store.commit_directory("staging/first",&destination).unwrap();
        assert!(f.store.commit_directory("staging/second",&destination).is_err());
        assert_eq!(f.store.read_bytes(&format!("{destination}/original.bin")).unwrap(),b"first");
        assert_eq!(f.store.read_bytes("staging/second/original.bin").unwrap(),b"second");
        assert!(f.store.write_bytes("staging/second/original.bin",b"overwrite").is_err());
        assert!(f.store.write_bytes(&format!("{destination}/original.bin"),b"overwrite").is_err());
        f.store.write_bytes(&format!("{destination}/bad.json"),b"{}").unwrap();
        assert!(f.store.write_bytes(&format!("{destination}/bad.json"),b"again").is_err());
    }
    #[test] fn rejects_escape_paths_and_invalid_names_without_touching_root() {
        let f=Fixture::new();
        for path in ["","../escape","/absolute","C:/absolute","staging\\op","staging/../scores","staging//op","staging/op/","staging/op:ads","staging/CON","scores/invalid"] {assert!(f.store.create_directory(path).is_err(),"{path}");}
        for path in ["staging","scores","staging/op/../escape","scores/not-id/bad.json"] {assert!(f.store.remove_directory(path).is_err(),"{path}");}
        assert!(fs::read_dir(&f.root).unwrap().next().is_none());
    }
    #[test] fn cleanup_is_limited_to_staging_and_missing_cleanup_is_idempotent() {
        let f=Fixture::new();f.store.create_directory("staging/clean").unwrap();f.store.write_bytes("staging/clean/document.json",b"{}").unwrap();
        f.store.remove_directory("staging/clean").unwrap();f.store.remove_directory("staging/clean").unwrap();
        assert!(!f.root.join("staging/clean").exists());
        assert!(f.store.list_directories("staging/clean").is_err());
        fs::create_dir_all(f.root.join("staging/wrong/original.bin")).unwrap();assert!(f.store.read_bytes("staging/wrong/original.bin").is_err());
    }
    #[test] fn bound_reads_and_writes_before_allocating_excessive_input() {
        let f=Fixture::new();f.store.create_directory("staging/bound").unwrap();
        assert!(f.store.write_bytes("staging/bound/original.bin",&vec![0;20*1024*1024+1]).is_err());
        let file=fs::File::create(f.root.join("staging/bound/original.bin")).unwrap();file.set_len(20*1024*1024+1).unwrap();
        assert!(f.store.read_bytes("staging/bound/original.bin").is_err());
    }
    #[test] fn concurrent_commits_publish_one_record_and_keep_losing_stage() {
        let f=Fixture::new();
        for name in ["left","right"] {f.store.create_directory(&format!("staging/{name}")).unwrap();f.store.write_bytes(&format!("staging/{name}/original.bin"),name.as_bytes()).unwrap();}
        let barrier=std::sync::Arc::new(std::sync::Barrier::new(2));
        let mut workers=Vec::new();for name in ["left","right"] {
            let root=f.root.clone();let barrier=barrier.clone();let target=format!("scores/{}",score_id());
            workers.push(std::thread::spawn(move || {let store=PrivateStorage::new(root).unwrap();barrier.wait();(name,store.commit_directory(&format!("staging/{name}"),&target).is_ok())}));
        }
        let outcomes:Vec<_>=workers.into_iter().map(|w|w.join().unwrap()).collect();assert_eq!(outcomes.iter().filter(|(_,ok)|*ok).count(),1);
        let winner=outcomes.iter().find(|(_,ok)|*ok).unwrap().0;let loser=outcomes.iter().find(|(_,ok)|!*ok).unwrap().0;
        assert_eq!(f.store.read_bytes(&format!("scores/{}/original.bin",score_id())).unwrap(),winner.as_bytes());
        assert_eq!(f.store.read_bytes(&format!("staging/{loser}/original.bin")).unwrap(),loser.as_bytes());
    }
    #[cfg(windows)]
    #[test] fn windows_junction_cannot_escape_private_storage() {
        use std::os::windows::process::CommandExt;
        let f=Fixture::new();let outside=Fixture::new();fs::write(outside.root.join("original.bin"),b"private-sentinel").unwrap();
        f.store.create_directory("staging").unwrap();let link=f.root.join("staging").join("linked");
        let output=std::process::Command::new("cmd.exe").args(["/d","/c","mklink","/J"]).arg(&link).arg(&outside.root).creation_flags(0x08000000).output().unwrap();assert!(output.status.success(),"junction fixture must be available: {} {}",String::from_utf8_lossy(&output.stdout),String::from_utf8_lossy(&output.stderr));
        assert!(f.store.read_bytes("staging/linked/original.bin").is_err());assert!(f.store.write_bytes("staging/linked/bad.json",b"bad").is_err());
        assert!(f.store.remove_directory("staging/linked").is_err());assert!(f.store.list_directories("staging").unwrap().is_empty());
        assert_eq!(fs::read(outside.root.join("original.bin")).unwrap(),b"private-sentinel");fs::remove_dir(link).unwrap();
        f.store.create_directory("staging/outer").unwrap();let nested=f.root.join("staging").join("outer").join("nested");
        let output=std::process::Command::new("cmd.exe").args(["/d","/c","mklink","/J"]).arg(&nested).arg(&outside.root).creation_flags(0x08000000).output().unwrap();assert!(output.status.success());
        f.store.remove_directory("staging/outer").unwrap();assert_eq!(fs::read(outside.root.join("original.bin")).unwrap(),b"private-sentinel");
    }
}
