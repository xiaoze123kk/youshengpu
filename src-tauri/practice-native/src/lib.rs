mod codec;
mod selected_file;
mod source;
use serde_json::{json, Value};
use tauri::{plugin::{Builder,TauriPlugin},AppHandle,Manager,Runtime,Webview};

#[cfg(target_os="android")]
struct Mobile<R:Runtime>(tauri::plugin::PluginHandle<R>);
#[cfg(target_os="android")]
fn mobile_call<R:Runtime>(app:&AppHandle<R>,command:&str,payload:Value)->Result<Value,String> {
    app.state::<Mobile<R>>().0.run_mobile_plugin(command,payload).map_err(|e|format!("native-platform: {e}"))
}
fn ensure_main<R:Runtime>(webview:&Webview<R>)->Result<(),String> {
    if webview.label()!="main" {return Err("trusted-reader-required".into());}
    Ok(())
}
#[tauri::command]
async fn open_source<R:Runtime>(app:AppHandle<R>,webview:Webview<R>,args:source::OpenSourceArgs)->Result<Value,String>{ensure_main(&webview)?;source::open(app,args)}
#[tauri::command]
async fn poll_source<R:Runtime>(app:AppHandle<R>,webview:Webview<R>,operation_id:String)->Result<Value,String>{ensure_main(&webview)?;source::poll(app,operation_id).await}
#[tauri::command]
async fn read_source_chunk<R:Runtime>(app:AppHandle<R>,webview:Webview<R>,operation_id:String,capture_id:String,index:usize)->Result<Value,String>{ensure_main(&webview)?;source::read(app,operation_id,capture_id,index).await}
#[tauri::command]
async fn release_source<R:Runtime>(app:AppHandle<R>,webview:Webview<R>,operation_id:String,capture_id:String)->Result<bool,String>{ensure_main(&webview)?;source::release(app,operation_id,capture_id).await}
#[tauri::command]
async fn cancel_source<R:Runtime>(app:AppHandle<R>,webview:Webview<R>,operation_id:String)->Result<bool,String>{ensure_main(&webview)?;source::cancel(app,operation_id).await}
#[tauri::command]
fn decode_source_response<R:Runtime>(webview:Webview<R>,bytes:Vec<u8>,expected_id:String)->Result<codec::DecodedResponse,String>{ensure_main(&webview)?;codec::decode_response(&bytes,&expected_id)}
#[tauri::command]
fn acquire_audio_focus<R:Runtime>(app:AppHandle<R>,webview:Webview<R>)->Result<Value,String>{
    ensure_main(&webview)?;
    #[cfg(target_os="android")] {mobile_call(&app,"acquireAudioFocus",json!({}))}
    #[cfg(not(target_os="android"))] {let _=app;Ok(json!({"granted":true}))}
}
#[tauri::command]
fn release_audio_focus<R:Runtime>(app:AppHandle<R>,webview:Webview<R>)->Result<(),String>{
    ensure_main(&webview)?;
    #[cfg(target_os="android")] {mobile_call(&app,"releaseAudioFocus",json!({}))?;}
    #[cfg(not(target_os="android"))] {let _=app;}
    Ok(())
}
#[tauri::command]
fn set_lifecycle_listener<R:Runtime>(app:AppHandle<R>,webview:Webview<R>,channel:tauri::ipc::Channel<Value>)->Result<(),String> {
    ensure_main(&webview)?;
    #[cfg(target_os="android")] {mobile_call(&app,"setLifecycleListener",json!({"channel":channel}))?;}
    #[cfg(not(target_os="android"))] {let _=(app,channel);}
    Ok(())
}
#[tauri::command]
fn clear_lifecycle_listener<R:Runtime>(app:AppHandle<R>,webview:Webview<R>)->Result<(),String> {
    ensure_main(&webview)?;
    #[cfg(target_os="android")] {mobile_call(&app,"clearLifecycleListener",json!({}))?;}
    #[cfg(not(target_os="android"))] {let _=app;}
    Ok(())
}
#[tauri::command]
fn selected_file_info<R:Runtime>(app:AppHandle<R>,webview:Webview<R>,uri:String)->Result<Value,String> {
    ensure_main(&webview)?;selected_file::validate_content_uri(&uri).map_err(str::to_string)?;
    #[cfg(target_os="android")] {mobile_call(&app,"selectedFileInfo",json!({"uri":uri}))}
    #[cfg(not(target_os="android"))] {let _=app;Err("android-file-info-only".into())}
}
pub fn init<R:Runtime>()->TauriPlugin<R> {
    Builder::new("practice-native")
        .invoke_handler(tauri::generate_handler![open_source,poll_source,read_source_chunk,release_source,cancel_source,decode_source_response,acquire_audio_focus,release_audio_focus,set_lifecycle_listener,clear_lifecycle_listener,selected_file_info])
        .setup(|app,_api| {
            app.manage(source::SourceState::default());
            #[cfg(target_os="android")] {let handle=_api.register_android_plugin("com.youshengpu.nativepractice","PracticeNativePlugin")?;app.manage(Mobile(handle));}
            Ok(())
        }).build()
}
