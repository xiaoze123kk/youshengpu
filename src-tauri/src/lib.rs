#[cfg(windows)]
mod windows_data;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut context=tauri::generate_context!();
    #[cfg(windows)] {
        let root=windows_data::prepare_app_data_dir().unwrap_or_else(|error|windows_data::abort_startup(&error));
        context.config_mut().app.app_directories_override=Some(tauri::utils::config::AppDirectoriesOverride::Root(root));
    }
    let builder=tauri::Builder::default();
    #[cfg(windows)]
    let builder=builder.on_window_event(|window,event| {
        if window.label()=="main"&&matches!(event,tauri::WindowEvent::CloseRequested {..}) {
            use tauri::{Emitter,Manager};
            let _=window.app_handle().emit_to("main","native-main-closing",());
            tauri_plugin_practice_native::close_sources(window.app_handle());
        }
    });
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_practice_native::init())
        .run(context)
        .expect("failed to run 有声谱");
}

