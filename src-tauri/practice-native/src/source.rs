use base64::Engine;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::{Mutex,atomic::{AtomicU64,Ordering}};
use tauri::{AppHandle, Manager, Runtime};

const SOURCE_WINDOW: &str = "yopu-source";
const CHUNK_BYTES: usize = 32768;
const MAX_BYTES: usize = 2 * 1024 * 1024;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenSourceArgs { pub operation_id: String, pub target_id: String, pub url: String }
#[derive(Clone, Debug)]
struct Capture { id: String, bytes: usize, chunks: usize }
#[derive(Clone, Debug)]
struct Session { operation_id: String, target_id: String, window_label: String, capture: Option<Capture> }
#[derive(Default)]
pub struct SourceState(Mutex<Option<Session>>,AtomicU64,Mutex<()>);
fn take_if_current(active:&mut Option<Session>, operation:&str)->Option<Session>{if active.as_ref().is_some_and(|s|s.operation_id==operation){active.take()}else{None}}
fn invalidate_source(state:&SourceState)->Option<Session> {state.1.fetch_add(1,Ordering::SeqCst);state.0.lock().ok()?.take()}
#[cfg(not(target_os="android"))]
pub fn close_sources<R:Runtime>(app:&AppHandle<R>) {
    if let Some(state)=app.try_state::<SourceState>() {
        if let Some(session)=invalidate_source(&state) {
            if let Some(window)=app.get_webview_window(&session.window_label) {let _=window.close();}
        }
    }
}

fn navigation_allowed(url:&tauri::Url)->bool {
    if url.scheme()!="https" || url.port().is_some() || !url.username().is_empty() || url.password().is_some() {return false;}
    if url.host_str()==Some("yopu.co") {return true;}
    if url.host_str()!=Some("open.weixin.qq.com") || url.path()!="/connect/qrconnect" {return false;}
    let redirects:Vec<_>=url.query_pairs().filter(|(key,_)|key=="redirect_uri").collect();
    if redirects.len()!=1 {return false;}
    tauri::Url::parse(&redirects[0].1).is_ok_and(|callback|callback.scheme()=="https"&&callback.host_str()==Some("yopu.co")&&callback.port().is_none()&&callback.username().is_empty()&&callback.password().is_none()&&callback.path()=="/cb/wx")
}
fn valid_operation(value: &str) -> bool { !value.is_empty() && value.len() <= 128 && value.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') }
fn validate_args(args: &OpenSourceArgs) -> Result<(), String> {
    if !valid_operation(&args.operation_id) || args.target_id.len() != 8 || !args.target_id.bytes().all(|b| b.is_ascii_alphanumeric()) { return Err("invalid-source-identity".into()); }
    if args.url != format!("https://yopu.co/view/{}", args.target_id) { return Err("invalid-source-url".into()); }
    Ok(())
}
fn current(app: &AppHandle<impl Runtime>, operation: &str) -> Result<Session, String> {
    app.state::<SourceState>().0.lock().map_err(|_| "source-lock")?.as_ref().filter(|s| s.operation_id == operation).cloned().ok_or_else(|| "stale-source-operation".into())
}
fn check_identity(value: &Value, session: &Session) -> Result<(), String> {
    if value.get("version").and_then(Value::as_u64) != Some(1) || value.get("operationId").and_then(Value::as_str) != Some(session.operation_id.as_str()) || value.get("targetId").and_then(Value::as_str) != Some(session.target_id.as_str()) { return Err("source-identity-mismatch".into()); }
    Ok(())
}
fn validate_ready(value: &Value, session: &Session) -> Result<Option<Capture>, String> {
    if value.is_null() { return Ok(None); }
    check_identity(value,session)?;
    match value.get("status").and_then(Value::as_str) {
        Some("pending" | "cancelled") => Ok(None),
        Some("failed") => match value.get("code").and_then(Value::as_str) {
            Some("response-too-large" | "capture-read-failed") => Ok(None), _ => Err("invalid-source-status".into())
        },
        Some("ready") => {
            let id=value.get("captureId").and_then(Value::as_str).ok_or("invalid-capture")?;
            let bytes=value.get("totalBytes").and_then(Value::as_u64).ok_or("invalid-capture")? as usize;
            let chunks=value.get("chunkCount").and_then(Value::as_u64).ok_or("invalid-capture")? as usize;
            if !id.starts_with('c') || id.len() < 2 || id.len() > 24 || !id[1..].bytes().all(|b| b.is_ascii_digit()) || bytes == 0 || bytes > MAX_BYTES || chunks != bytes.div_ceil(CHUNK_BYTES) || value.get("chunkBytes").and_then(Value::as_u64) != Some(CHUNK_BYTES as u64) || value.get("encoding").and_then(Value::as_str) != Some("base64") { return Err("invalid-capture".into()); }
            Ok(Some(Capture {id:id.into(),bytes,chunks}))
        },
        _ => Err("invalid-source-status".into())
    }
}
fn validate_chunk(value: &Value, session: &Session, capture: &Capture, index: usize) -> Result<(), String> {
    check_identity(value,session)?;
    if index >= capture.chunks || value.get("captureId").and_then(Value::as_str) != Some(capture.id.as_str()) || value.get("index").and_then(Value::as_u64) != Some(index as u64) || value.get("totalBytes").and_then(Value::as_u64) != Some(capture.bytes as u64) || value.get("chunkCount").and_then(Value::as_u64) != Some(capture.chunks as u64) || value.get("chunkBytes").and_then(Value::as_u64) != Some(CHUNK_BYTES as u64) || value.get("encoding").and_then(Value::as_str) != Some("base64") { return Err("invalid-source-chunk".into()); }
    let data=value.get("data").and_then(Value::as_str).ok_or("invalid-source-chunk")?;
    if data.len() > CHUNK_BYTES.div_ceil(3)*4 { return Err("source-chunk-too-large".into()); }
    let decoded=base64::engine::general_purpose::STANDARD.decode(data).map_err(|_| "invalid-source-base64")?;
    let expected=(capture.bytes - index*CHUNK_BYTES).min(CHUNK_BYTES);
    if decoded.len()!=expected { return Err("source-chunk-length-mismatch".into()); }
    Ok(())
}
fn script_config(args: &OpenSourceArgs) -> String {
    let toolbar = r#"
(()=>{const target=globalThis.__YOUSHENGPU_CAPTURE_CONFIG__?.targetId;if(!target)return;
function mount(){if(document.getElementById('__youshengpu_source_toolbar'))return;const bar=document.createElement('div');bar.id='__youshengpu_source_toolbar';bar.style.cssText='position:fixed;right:12px;bottom:12px;z-index:2147483647;display:flex;gap:8px;padding:10px;background:#002fa7;border-radius:12px;box-shadow:0 2px 12px #0003';
for(const [label,path]of [['去有谱么登录','/start'],['打开目标曲谱','/view/'+target]]){const button=document.createElement('button');button.textContent=label;button.type='button';button.style.cssText='padding:10px 14px;border:0;border-radius:8px;background:white;color:#002fa7;font-size:14px;cursor:pointer';button.addEventListener('click',()=>{location.href='https://yopu.co'+path;});bar.append(button);}document.documentElement.append(bar);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();})();
"#;
    format!("globalThis.__YOUSHENGPU_CAPTURE_CONFIG__={};\n{}\n{}", json!({"version":1,"operationId":args.operation_id,"targetId":args.target_id}),include_str!("../../source-capture.js"),toolbar)
}

#[cfg(not(target_os="android"))]
async fn evaluate<R:Runtime>(app: &AppHandle<R>, session: &Session, method: &str, args: Value) -> Result<Value,String> {
    let window=app.get_webview_window(&session.window_label).ok_or("source-window-closed")?;
    let url=window.url().map_err(|_| "source-url-unavailable")?;
    if url.as_str()!=format!("https://yopu.co/view/{}",session.target_id) { return Ok(Value::Null); }
    let expression=format!("(()=>{{try{{const a=globalThis.__YOUSHENGPU_CAPTURE__;return a?a.{}(...{}):null;}}catch{{return null;}}}})()", method,args);
    let (tx,rx)=std::sync::mpsc::sync_channel(1);
    window.eval_with_callback(expression,move|value|{let _=tx.send(value);}).map_err(|_| "source-evaluation-failed")?;
    let raw=tauri::async_runtime::spawn_blocking(move||rx.recv_timeout(std::time::Duration::from_secs(5))).await.map_err(|_|"source-task-failed")?.map_err(|_| "source-evaluation-timeout")?;
    if raw.len()>65536 { return Err("source-evaluation-too-large".into()); }
    current(app,&session.operation_id)?;
    serde_json::from_str(&raw).map_err(|_|"invalid-source-evaluation".into())
}

pub fn open<R: Runtime>(app: AppHandle<R>, args: OpenSourceArgs) -> Result<Value,String> {
    validate_args(&args)?;
    let state=app.state::<SourceState>();
    let revision=state.1.fetch_add(1,Ordering::SeqCst)+1;
    // Serialize native creation, but keep the old usable session until the candidate exists.
    let _opening=state.2.lock().map_err(|_|"source-lock")?;
    if state.1.load(Ordering::SeqCst)!=revision {return Err("stale-source-operation".into());}
    let window_label=format!("{}-{}",SOURCE_WINDOW,revision);
    #[cfg(not(target_os="android"))]
    let candidate={
        let profile=app.path().app_data_dir().map_err(|_|"source-profile-unavailable")?.join("source-webview-profile");
        std::fs::create_dir_all(&profile).map_err(|_|"source-profile-unavailable")?;
        let navigation_app=app.clone();let navigation_label=window_label.clone();
        tauri::WebviewWindowBuilder::new(&app,&window_label,tauri::WebviewUrl::External(args.url.parse().map_err(|_|"invalid-source-url")?))
            .title("有声谱 · 有谱么来源登录").inner_size(1050.0,800.0).focused(false)
            .data_directory(profile).initialization_script(script_config(&args))
            .on_navigation(navigation_allowed)
            .on_new_window(move|url,_|{if navigation_allowed(&url){if let Some(window)=navigation_app.get_webview_window(&navigation_label){let _=window.navigate(url);}}tauri::webview::NewWindowResponse::Deny})
            .build().map_err(|error|format!("source-window-failed: {error}"))?
    };
    #[cfg(target_os="android")]
    { crate::mobile_call(&app,"openSource",json!({"operationId":args.operation_id,"targetId":args.target_id,"url":args.url,"script":script_config(&args)}))?; }
    let previous={
        let mut active=state.0.lock().map_err(|_|"source-lock")?;
        if state.1.load(Ordering::SeqCst)!=revision {
            #[cfg(not(target_os="android"))] {let _=candidate.close();}
            #[cfg(target_os="android")] {let _=crate::mobile_call(&app,"cancelSource",json!({"operationId":args.operation_id}));}
            return Err("stale-source-operation".into());
        }
        active.replace(Session {operation_id:args.operation_id.clone(),target_id:args.target_id.clone(),window_label,capture:None})
    };
    #[cfg(not(target_os="android"))]
    if let Some(previous)=previous {if let Some(old)=app.get_webview_window(&previous.window_label) {let _=old.close();}}
    #[cfg(target_os="android")] let _=previous;
    Ok(json!({"version":1,"operationId":args.operation_id,"targetId":args.target_id,"status":"pending"}))
}
pub async fn poll<R:Runtime>(app:AppHandle<R>, operation_id:String) -> Result<Value,String> {
    let session=current(&app,&operation_id)?;
    #[cfg(not(target_os="android"))]
    let value=evaluate(&app,&session,"poll",json!([operation_id])).await?;
    #[cfg(target_os="android")]
    let value=crate::mobile_call(&app,"evaluateSource",json!({"operationId":operation_id,"method":"poll","arguments":[operation_id]}))?;
    let capture=validate_ready(&value,&session)?;
    let state=app.state::<SourceState>();let mut active=state.0.lock().map_err(|_|"source-lock")?;
    let current=active.as_mut().filter(|s|s.operation_id==session.operation_id).ok_or("stale-source-operation")?;
    current.capture=capture;
    Ok(value)
}
pub async fn read<R:Runtime>(app:AppHandle<R>, operation_id:String,capture_id:String,index:usize)->Result<Value,String> {
    let session=current(&app,&operation_id)?;let capture=session.capture.clone().filter(|c|c.id==capture_id).ok_or("unknown-source-capture")?;
    if index>=capture.chunks { return Err("invalid-source-chunk-index".into()); }
    #[cfg(not(target_os="android"))]
    let value=evaluate(&app,&session,"read",json!([operation_id,capture_id,index])).await?;
    #[cfg(target_os="android")]
    let value=crate::mobile_call(&app,"evaluateSource",json!({"operationId":operation_id,"method":"read","arguments":[operation_id,capture_id,index]}))?;
    validate_chunk(&value,&session,&capture,index)?;current(&app,&session.operation_id)?;
    Ok(value)
}
pub async fn release<R:Runtime>(app:AppHandle<R>,operation_id:String,capture_id:String)->Result<bool,String> {
    let session=current(&app,&operation_id)?;
    if !session.capture.as_ref().is_some_and(|c|c.id==capture_id) { return Err("unknown-source-capture".into()); }
    #[cfg(not(target_os="android"))]
    let result=evaluate(&app,&session,"release",json!([operation_id,capture_id])).await?;
    #[cfg(target_os="android")]
    let result=crate::mobile_call(&app,"evaluateSource",json!({"operationId":operation_id,"method":"release","arguments":[operation_id,capture_id]}))?;
    let state=app.state::<SourceState>();let mut active=state.0.lock().map_err(|_|"source-lock")?;
    if let Some(s)=active.as_mut().filter(|s|s.operation_id==session.operation_id) {s.capture=None;}
    Ok(result.as_bool().unwrap_or(false))
}
pub async fn cancel<R:Runtime>(app:AppHandle<R>,operation_id:String)->Result<bool,String> {
    let session={let state=app.state::<SourceState>();let mut active=state.0.lock().map_err(|_|"source-lock")?;take_if_current(&mut active,&operation_id).ok_or("stale-source-operation")?};
    #[cfg(not(target_os="android"))]
    { let window=app.get_webview_window(&session.window_label);let _=evaluate(&app,&session,"cancel",json!([operation_id])).await;if let Some(window)=window {let _=window.close();} }
    #[cfg(target_os="android")]
    { let _=crate::mobile_call(&app,"cancelSource",json!({"operationId":operation_id})); }
    let state=app.state::<SourceState>();let mut active=state.0.lock().map_err(|_|"source-lock")?;
    if active.as_ref().is_some_and(|s|s.operation_id==session.operation_id) {*active=None;}
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn session()->Session {Session {operation_id:"test_1".into(),target_id:"6PMV0bzp".into(),window_label:"source-test".into(),capture:None}}
    #[test] fn main_shutdown_invalidates_inflight_open_and_takes_only_owned_source() {
        let state=SourceState::default();*state.0.lock().unwrap()=Some(session());let original=state.1.load(Ordering::SeqCst);
        assert_eq!(invalidate_source(&state).unwrap().window_label,"source-test");assert!(state.1.load(Ordering::SeqCst)>original);assert!(state.0.lock().unwrap().is_none());assert!(invalidate_source(&state).is_none());
    }
    #[test] fn allows_verified_wechat_qr_flow_but_not_arbitrary_external_navigation() {
        let qr=tauri::Url::parse("https://open.weixin.qq.com/connect/qrconnect?appid=public_app_id&redirect_uri=https%3A%2F%2Fyopu.co%2Fcb%2Fwx&response_type=code&scope=snsapi_login&state=test_nonce").unwrap();
        assert!(navigation_allowed(&qr));
        assert!(navigation_allowed(&tauri::Url::parse("https://yopu.co/cb/wx?code=test&state=test").unwrap()));
        for bad in ["https://open.weixin.qq.com.evil.test/connect/qrconnect?redirect_uri=https%3A%2F%2Fyopu.co%2Fcb%2Fwx","https://open.weixin.qq.com/connect/qrconnect?redirect_uri=https%3A%2F%2Fevil.test%2Fcb%2Fwx","https://open.weixin.qq.com/connect/qrconnect?redirect_uri=https%3A%2F%2Fyopu.co%2Fother","https://open.weixin.qq.com/other?redirect_uri=https%3A%2F%2Fyopu.co%2Fcb%2Fwx"] {assert!(!navigation_allowed(&tauri::Url::parse(bad).unwrap()));}
    }
    #[test] fn delayed_old_cancel_does_not_remove_replacement_session() {
        let old=session();let mut replacement=session();replacement.operation_id="new_operation".into();replacement.window_label="source-new".into();
        let mut active=Some(replacement);
        assert!(take_if_current(&mut active,&old.operation_id).is_none());
        assert_eq!(active.as_ref().unwrap().operation_id,"new_operation");
        assert!(take_if_current(&mut active,"new_operation").is_some());assert!(active.is_none());
    }
    #[test] fn only_exact_authorized_source_url_is_accepted() {
        let mut args=OpenSourceArgs {operation_id:"test_1".into(),target_id:"6PMV0bzp".into(),url:"https://yopu.co/view/6PMV0bzp".into()};
        validate_args(&args).unwrap();
        for invalid in ["https://evil.test/view/6PMV0bzp","https://yopu.co.evil.test/view/6PMV0bzp","https://yopu.co/view/6PMV0bzp?url=evil","http://yopu.co/view/6PMV0bzp"] {args.url=invalid.into();assert!(validate_args(&args).is_err());}
        args.url="https://yopu.co/view/6PMV0bzp".into();args.operation_id="bad\"operation".into();assert!(validate_args(&args).is_err());
    }
    #[test] fn validates_capture_nonce_total_and_each_decoded_chunk() {
        let s=session();let mut ready=json!({"version":1,"operationId":"test_1","targetId":"6PMV0bzp","status":"ready","captureId":"c1","totalBytes":3,"chunkBytes":32768,"chunkCount":1,"encoding":"base64"});
        let capture=validate_ready(&ready,&s).unwrap().unwrap();
        let mut chunk=json!({"version":1,"operationId":"test_1","targetId":"6PMV0bzp","captureId":"c1","index":0,"totalBytes":3,"chunkBytes":32768,"chunkCount":1,"encoding":"base64","data":"AQID"});
        validate_chunk(&chunk,&s,&capture,0).unwrap();
        chunk["data"]=json!("AQI=");assert!(validate_chunk(&chunk,&s,&capture,0).is_err());
        chunk["data"]=json!("AQID");chunk["operationId"]=json!("stale");assert!(validate_chunk(&chunk,&s,&capture,0).is_err());
        ready["totalBytes"]=json!(MAX_BYTES+1);assert!(validate_ready(&ready,&s).is_err());
        assert!(validate_ready(&Value::Null,&s).unwrap().is_none());
    }
}






