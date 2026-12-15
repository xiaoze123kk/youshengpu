fn main() {
    tauri_plugin::Builder::new(&["open_source","poll_source","read_source_chunk","release_source","cancel_source","decode_source_response","acquire_audio_focus","release_audio_focus","set_lifecycle_listener","clear_lifecycle_listener","selected_file_info","storage_list_directories","storage_read_bytes","storage_write_bytes","storage_create_directory","storage_commit_directory","storage_remove_directory","storage_read_library_state","storage_write_library_state","storage_remove_score"])
        .android_path("android").build();
}
