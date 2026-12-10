pub fn validate_content_uri(uri: &str) -> Result<(), &'static str> {
    if uri.len()>8192 || uri.chars().any(|c|c.is_control()) { return Err("invalid-selected-content-uri"); }
    let suffix=uri.strip_prefix("content://").ok_or("invalid-selected-content-uri")?;
    let authority=suffix.split(['/', '?', '#']).next().unwrap_or("");
    if authority.is_empty() {return Err("invalid-selected-content-uri");}
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn accepts_opaque_document_and_work_profile_uris() {
        validate_content_uri("content://com.android.providers.downloads.documents/document/opaque-123").unwrap();
        validate_content_uri("content://10@com.android.externalstorage.documents/document/primary%3ADownload%2Fscore.gp").unwrap();
    }
    #[test] fn rejects_non_content_missing_authority_and_oversized_values() {
        for uri in ["file:///D:/score.gp", "https://example.test/score.gp", "content:///score.gp", "content:/provider/path", "content://", "content://provider/a\0b"] {assert!(validate_content_uri(uri).is_err());}
        assert!(validate_content_uri(&format!("content://provider/{}", "a".repeat(8192))).is_err());
    }
}
