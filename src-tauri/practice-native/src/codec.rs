use serde::Serialize;
use serde_json::Value;

pub const MAX_RESPONSE_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_METADATA_BYTES: usize = 1024 * 1024;
pub const MAX_SCORE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Serialize)]
pub struct DecodedResponse {
    pub metadata: Value,
    pub score: Option<Vec<u8>>,
}

fn decompress_limited(input: &[u8], limit: usize, label: &str) -> Result<Vec<u8>, String> {
    use std::io::Read;
    let mut output = Vec::new();
    brotli::Decompressor::new(input, 4096).take((limit + 1) as u64).read_to_end(&mut output)
        .map_err(|_| "decompression-failed".to_string())?;
    if output.len() > limit { return Err(format!("{label}-too-large")); }
    Ok(output)
}

pub fn decode_response(input: &[u8], expected_id: &str) -> Result<DecodedResponse, String> {
    if expected_id.len() != 8 || !expected_id.bytes().all(|byte| byte.is_ascii_alphanumeric()) {
        return Err("invalid-source-id".into());
    }
    if input.len() > MAX_RESPONSE_BYTES { return Err("response-too-large".into()); }
    if input.len() < 4 { return Err("invalid-container".into()); }
    let mut bytes = input.to_vec();
    let mut state = bytes.len() as i64 % 65536;
    for _ in 1..bytes.len() { state = (state * 601 + 11) % 65536; }
    for i in 1..bytes.len() {
        let other = (state as usize * (i + 1)) / 65536;
        bytes.swap(i, other);
        state = ((state - 11) * 9705).rem_euclid(65536);
    }
    let metadata_length = u32::from_le_bytes(bytes[..4].try_into().unwrap()) as usize;
    let end = 4usize.checked_add(metadata_length).ok_or("invalid-container")?;
    if metadata_length == 0 || end > bytes.len() { return Err("invalid-container".into()); }
    let metadata_bytes = decompress_limited(&bytes[4..end], MAX_METADATA_BYTES, "metadata")?;
    let metadata: Value = serde_json::from_slice(&metadata_bytes).map_err(|_| "invalid-metadata")?;
    let record = metadata.as_object().ok_or("invalid-metadata")?;
    if record.get("quotaExceeded").and_then(Value::as_bool) == Some(true) { return Err("quota-exceeded".into()); }
    if record.get("sheetGone").and_then(Value::as_bool) == Some(true) { return Err("source-unavailable".into()); }
    if record.get("id").and_then(Value::as_str) != Some(expected_id) { return Err("source-id-mismatch".into()); }
    if !record.get("title").is_some_and(Value::is_string) || !record.get("format").is_some_and(Value::is_string) {
        return Err("invalid-metadata".into());
    }
    let score = if end == bytes.len() { None } else { Some(decompress_limited(&bytes[end..], MAX_SCORE_BYTES-metadata_bytes.len(), "decoded-response")?) };
    Ok(DecodedResponse { metadata, score })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn compress(input: &[u8]) -> Vec<u8> {
        let mut output = Vec::new();
        { let mut writer = brotli::CompressorWriter::new(&mut output, 4096, 5, 22); writer.write_all(input).unwrap(); }
        output
    }
    fn container(metadata: &[u8], score: Option<&[u8]>) -> Vec<u8> {
        let encoded = compress(metadata);
        let mut bytes = (encoded.len() as u32).to_le_bytes().to_vec();
        bytes.extend(encoded);
        if let Some(score) = score { bytes.extend(compress(score)); }
        let mut state = bytes.len() as i64 % 65536;
        for _ in 1..bytes.len() { state = (state * 601 + 11) % 65536; }
        let mut swaps = Vec::new();
        for i in 1..bytes.len() {
            swaps.push((i, (state as usize * (i + 1)) / 65536));
            state = ((state - 11) * 9705).rem_euclid(65536);
        }
        for (i,j) in swaps.into_iter().rev() { bytes.swap(i,j); }
        bytes
    }
    fn meta() -> &'static [u8] { br#"{"id":"6PMV0bzp","title":"Test","format":"guitar"}"# }

    #[test]
    fn decodes_both_streams_without_mutating_original() {
        let input = container(meta(), Some(&[1,2,3,4])); let original = input.clone();
        let result = decode_response(&input, "6PMV0bzp").unwrap();
        assert_eq!(result.metadata["title"], "Test"); assert_eq!(result.score.unwrap(), vec![1,2,3,4]); assert_eq!(input, original);
    }
    #[test]
    fn supports_metadata_only_without_fabricating_score() {
        assert!(decode_response(&container(meta(), None), "6PMV0bzp").unwrap().score.is_none());
    }
    #[test]
    fn rejects_wrong_source_and_access_limit() {
        assert!(decode_response(&container(meta(), None), "AAAAAAAA").unwrap_err().contains("source-id-mismatch"));
        let quota = br#"{"quotaExceeded":true}"#;
        assert!(decode_response(&container(quota,None), "6PMV0bzp").unwrap_err().contains("quota-exceeded"));
        assert!(decode_response(&container(br#"{"sheetGone":true}"#,None), "6PMV0bzp").unwrap_err().contains("source-unavailable"));
    }
    #[test]
    fn rejects_malformed_metadata_and_invalid_container() {
        for metadata in [b"[]".as_slice(), b"null".as_slice(), b"{broken".as_slice(), br#"{"id":"6PMV0bzp"}"#.as_slice(), &[255]] {
            assert!(decode_response(&container(metadata,None), "6PMV0bzp").is_err());
        }
        assert!(decode_response(&[], "6PMV0bzp").is_err());
        assert!(decode_response(&[0,0,0,0], "6PMV0bzp").is_err());
        assert!(decode_response(&vec![0; MAX_RESPONSE_BYTES+1], "6PMV0bzp").unwrap_err().contains("response-too-large"));
    }
    #[test]
    fn rejects_combined_output_even_when_each_stream_is_under_its_own_limit() {
        let mut metadata=serde_json::from_slice::<Value>(meta()).unwrap();
        metadata["padding"]=Value::String("x".repeat(600*1024));
        let encoded_meta=serde_json::to_vec(&metadata).unwrap();
        assert!(encoded_meta.len()<MAX_METADATA_BYTES);
        let score=vec![0;MAX_SCORE_BYTES-300*1024];
        assert!(score.len()<MAX_SCORE_BYTES);
        assert!(decode_response(&container(&encoded_meta,Some(&score)),"6PMV0bzp").unwrap_err().contains("decoded-response-too-large"));
    }
    #[test]
    fn rejects_decompression_bombs_for_each_stream() {
        assert!(decode_response(&container(&vec![b' '; MAX_METADATA_BYTES+1],None), "6PMV0bzp").unwrap_err().contains("metadata-too-large"));
        assert!(decode_response(&container(meta(),Some(&vec![0;MAX_SCORE_BYTES+1])), "6PMV0bzp").unwrap_err().contains("decoded-response-too-large"));
    }
}
