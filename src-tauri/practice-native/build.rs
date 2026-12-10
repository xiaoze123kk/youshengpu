fn main() {
    tauri_plugin::Builder::new(&["open_source","poll_source","read_source_chunk","release_source","cancel_source","decode_source_response","acquire_audio_focus","release_audio_focus","set_lifecycle_listener","clear_lifecycle_listener","selected_file_info"])
        .android_path("android").build();
}
