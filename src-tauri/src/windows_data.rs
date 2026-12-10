use std::{path::{Path,PathBuf,Component,Prefix},ffi::c_void,os::windows::{ffi::OsStrExt,fs::MetadataExt},fs};
type Handle=*mut c_void;
#[link(name="kernel32")]
unsafe extern "system" {
    fn GetCurrentProcess()->Handle;
    fn CloseHandle(handle:Handle)->i32;
    fn LocalFree(memory:Handle)->Handle;
}
#[link(name="user32")]
unsafe extern "system" {fn MessageBoxW(window:Handle,text:*const u16,title:*const u16,flags:u32)->i32;}
#[link(name="advapi32")]
unsafe extern "system" {
    fn OpenProcessToken(process:Handle,access:u32,token:*mut Handle)->i32;
    fn GetTokenInformation(token:Handle,class:u32,information:Handle,length:u32,returned:*mut u32)->i32;
    fn ConvertSidToStringSidW(sid:Handle,string:*mut *mut u16)->i32;
    fn ConvertStringSecurityDescriptorToSecurityDescriptorW(string:*const u16,revision:u32,descriptor:*mut Handle,size:*mut u32)->i32;
    fn SetFileSecurityW(path:*const u16,information:u32,descriptor:Handle)->i32;
    #[cfg(test)] fn GetFileSecurityW(path:*const u16,information:u32,descriptor:Handle,length:u32,needed:*mut u32)->i32;
    #[cfg(test)] fn ConvertSecurityDescriptorToStringSecurityDescriptorW(descriptor:Handle,revision:u32,information:u32,string:*mut *mut u16,length:*mut u32)->i32;
}
fn os_error(action:&str)->String {format!("{action}: {}",std::io::Error::last_os_error())}
struct Token(Handle);
impl Drop for Token {fn drop(&mut self){unsafe {CloseHandle(self.0);}}}
struct Local(Handle);
impl Drop for Local {fn drop(&mut self){unsafe {LocalFree(self.0);}}}
fn wide(value:&std::ffi::OsStr)->Vec<u16>{value.encode_wide().chain(Some(0)).collect()}
fn valid_sid(sid:&str)->bool {sid.len()<185&&sid.starts_with("S-1-")&&sid[4..].split('-').all(|part|!part.is_empty()&&part.bytes().all(|b|b.is_ascii_digit()))}

pub fn select_root(sid:&str,override_root:Option<PathBuf>)->Result<PathBuf,String>{
    if !valid_sid(sid) {return Err("无法取得有效的本地用户标识".into())}
    let root=override_root.unwrap_or_else(||PathBuf::from(format!("D:\\有声谱数据\\{sid}\\v1")));
    if !root.is_absolute()||root.components().any(|c|matches!(c,Component::ParentDir))||!root.components().any(|c|matches!(c,Component::Normal(_)))
        ||!matches!(root.components().next(),Some(Component::Prefix(prefix)) if matches!(prefix.kind(),Prefix::Disk(b'D'|b'd')|Prefix::VerbatimDisk(b'D'|b'd'))) {return Err("应用数据目录必须是 D 盘的独立绝对目录，不支持根目录、网络目录或上级路径".into())}
    Ok(root)
}
pub fn current_user_sid()->Result<String,String>{
    let mut token=std::ptr::null_mut();
    if unsafe {OpenProcessToken(GetCurrentProcess(),8,&mut token)}==0 {return Err(os_error("读取当前用户失败"))} let token=Token(token);
    let mut length=0;unsafe {GetTokenInformation(token.0,1,std::ptr::null_mut(),0,&mut length);}
    if length<std::mem::size_of::<Handle>() as u32||length>65536 {return Err("当前用户令牌长度无效".into())}
    let mut buffer=vec![0u8;length as usize];
    if unsafe {GetTokenInformation(token.0,1,buffer.as_mut_ptr().cast(),length,&mut length)}==0 {return Err(os_error("读取当前用户标识失败"))}
    let sid=unsafe {std::ptr::read_unaligned(buffer.as_ptr().cast::<Handle>())};let mut text=std::ptr::null_mut();
    if unsafe {ConvertSidToStringSidW(sid,&mut text)}==0 {return Err(os_error("转换当前用户标识失败"))} let _text=Local(text.cast());
    let length=(0..256).find(|&index|unsafe {*text.add(index)==0}).ok_or("当前用户标识长度无效")?;
    let sid=String::from_utf16(unsafe {std::slice::from_raw_parts(text,length)}).map_err(|_|"当前用户标识编码无效")?;
    if !valid_sid(&sid) {return Err("当前用户标识无效".into())} Ok(sid)
}
fn check_parents(root:&Path)->Result<(),String> {
    let mut path=PathBuf::new();for component in root.components() {
        path.push(component.as_os_str());
        // A drive prefix alone is not a directory until followed by its root component.
        if matches!(component,Component::Prefix(_)) {continue}
        match fs::symlink_metadata(&path) {
            Ok(metadata)=>if metadata.file_attributes()&0x400!=0||!metadata.is_dir() {return Err("应用数据目录不能经过链接或已有文件".into())},
            Err(error) if error.kind()==std::io::ErrorKind::NotFound=>{},
            Err(error)=>return Err(format!("检查 D 盘数据目录失败: {error}")),
        }
    } Ok(())
}
fn secure_directory(root:&Path,sid:&str)->Result<(),String> {
    check_parents(root)?;fs::create_dir_all(root).map_err(|error|format!("创建 D 盘应用数据目录失败: {error}"))?;
    let descriptor=wide(std::ffi::OsStr::new(&format!("D:P(A;OICI;FA;;;{sid})(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)")));
    let mut security=std::ptr::null_mut();
    if unsafe {ConvertStringSecurityDescriptorToSecurityDescriptorW(descriptor.as_ptr(),1,&mut security,std::ptr::null_mut())}==0 {return Err(os_error("准备私有目录权限失败"))} let security=Local(security);
    if unsafe {SetFileSecurityW(wide(root.as_os_str()).as_ptr(),0x80000004,security.0)}==0 {return Err(os_error("设置私有目录权限失败"))} Ok(())
}
pub fn prepare_root(root:PathBuf,sid:&str)->Result<PathBuf,String>{
    let root=select_root(sid,Some(root))?;check_parents(&root)?;
    let marker=root.join(".youshengpu-data-root");
    if marker.try_exists().map_err(|error|error.to_string())? {
        let metadata=fs::symlink_metadata(&marker).map_err(|error|error.to_string())?;
        if metadata.file_attributes()&0x400!=0||!metadata.is_file()||metadata.len()!=b"youshengpu-data-root-v1\n".len() as u64||fs::read(&marker).map_err(|error|error.to_string())?!=b"youshengpu-data-root-v1\n" {return Err("应用数据目录标识无效".into())}
    } else if root.exists() {
        for entry in fs::read_dir(&root).map_err(|error|format!("读取数据目录失败: {error}"))? {
            let name=entry.map_err(|error|format!("读取数据目录失败: {error}"))?.file_name();
            if !matches!(name.to_str(),Some("library"|"source-webview-profile"|"caches"|"logs")) {return Err("指定的数据目录含其他文件，请选择专供有声谱使用的 D 盘目录".into())}
        }
    }
    // Protect the account container as well as v1, so another account cannot delete its children.
    if root.file_name()==Some(std::ffi::OsStr::new("v1"))&&root.parent().and_then(Path::file_name)==Some(std::ffi::OsStr::new(sid)) {secure_directory(root.parent().unwrap(),sid)?;}
    secure_directory(&root,sid)?;
    if !marker.exists() {use std::io::Write;let mut file=fs::OpenOptions::new().create_new(true).write(true).open(marker).map_err(|error|format!("创建数据目录标识失败: {error}"))?;file.write_all(b"youshengpu-data-root-v1\n").map_err(|error|error.to_string())?;file.sync_all().map_err(|error|error.to_string())?;}
    Ok(root)
}
pub fn prepare_app_data_dir()->Result<PathBuf,String>{let sid=current_user_sid()?;prepare_root(select_root(&sid,std::env::var_os("YOUSHENGPU_DATA_DIR").map(PathBuf::from))?,&sid)}
pub fn abort_startup(error:&str)->! {
    use std::io::Write;
    let message=format!("无法准备 D 盘有声谱私有数据目录。请检查 D 盘和目录权限。\n\n{error}\n\n应用不会改用 C 盘存储数据。");
    eprintln!("{message}");
    // A failed D drive may also prevent logging. Never fall back to C to record this error.
    let log=Path::new("D:\\有声谱数据\\startup-errors.log");
    let log_parent=log.parent().unwrap();
    let log_is_safe=match fs::symlink_metadata(log) {Ok(metadata)=>metadata.is_file()&&metadata.file_attributes()&0x400==0,Err(error)=>error.kind()==std::io::ErrorKind::NotFound};
    if check_parents(log_parent).is_ok()&&log_is_safe&&fs::create_dir_all(log_parent).is_ok() {
        if let Ok(mut file)=fs::OpenOptions::new().create(true).append(true).open(log) {let _=writeln!(file,"pid={} {message}",std::process::id());let _=file.sync_all();}
    }
    if std::env::var("YOUSHENGPU_HEADLESS_TEST").ok().as_deref()!=Some("1") {
        unsafe {MessageBoxW(std::ptr::null_mut(),wide(std::ffi::OsStr::new(&message)).as_ptr(),wide(std::ffi::OsStr::new("有声谱启动失败")).as_ptr(),0x10);}
    }
    std::process::exit(1)
}

#[cfg(test)]
mod tests {
    use super::*;
    const SID:&str="S-1-5-21-1-2-3-1001";
    #[test] fn stable_sid_default_and_only_explicit_d_override() {
        assert_eq!(select_root(SID,None).unwrap(),PathBuf::from(format!("D:\\有声谱数据\\{SID}\\v1")));
        assert_eq!(select_root(SID,Some(PathBuf::from("D:/test-app-data"))).unwrap(),PathBuf::from("D:/test-app-data"));
        for value in ["C:/app","relative","D:/private/../escape","//host/share/data","D:/"] {assert!(select_root(SID,Some(PathBuf::from(value))).is_err());}
        for sid in ["","S-1-invalid","S-1-5/../escape","S-1-5-"] {assert!(select_root(sid,None).is_err());}
    }
    #[test] fn queries_actual_token_sid_and_protects_real_private_directory() {
        let sid=current_user_sid().unwrap();assert!(sid.starts_with("S-1-"));
        let root=std::env::temp_dir().join(format!("ysp-data-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let prepared=prepare_root(root.clone(),&sid).unwrap();assert_eq!(prepared,root);assert!(root.join(".youshengpu-data-root").is_file());
        let mut size=0;unsafe {GetFileSecurityW(wide(root.as_os_str()).as_ptr(),4,std::ptr::null_mut(),0,&mut size);}
        let mut descriptor=vec![0u8;size as usize];assert_ne!(unsafe {GetFileSecurityW(wide(root.as_os_str()).as_ptr(),4,descriptor.as_mut_ptr().cast(),size,&mut size)},0);
        let mut text=std::ptr::null_mut();let mut length=0;assert_ne!(unsafe {ConvertSecurityDescriptorToStringSecurityDescriptorW(descriptor.as_mut_ptr().cast(),1,4,&mut text,&mut length)},0);
        let _text=Local(text.cast());let acl=String::from_utf16(unsafe {std::slice::from_raw_parts(text,length as usize-1)}).unwrap();
        assert!(acl.starts_with("D:P"));assert_eq!(acl.matches("(A;").count(),3);assert!(acl.contains(&sid));assert!(acl.contains(";;;SY)"));assert!(acl.contains(";;;BA)"));
        prepare_root(root.clone(),&sid).unwrap();std::fs::remove_dir_all(root).unwrap();
    }
    #[test] fn refuses_claiming_an_existing_unrelated_directory() {
        let root=std::env::temp_dir().join(format!("ysp-data-unrelated-{}",std::process::id()));std::fs::create_dir_all(&root).unwrap();std::fs::write(root.join("user-file.txt"),b"keep").unwrap();
        assert!(prepare_root(root.clone(),SID).is_err());assert_eq!(std::fs::read(root.join("user-file.txt")).unwrap(),b"keep");std::fs::remove_dir_all(root).unwrap();
    }
}
