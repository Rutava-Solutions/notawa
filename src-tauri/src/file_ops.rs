use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Read;
use std::path::Path;
use std::time::UNIX_EPOCH;

pub const MAX_FILE_SIZE_BYTES: u64 = 50 * 1024 * 1024; // 50 MB

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileReadPayload {
    pub path: String,
    pub name: String,
    pub content: String,
    pub size_bytes: u64,
    pub modified_ms: Option<u64>,
    pub file_type: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileWritePayload {
    pub path: String,
    pub name: String,
    pub size_bytes: u64,
    pub modified_ms: Option<u64>,
    pub file_type: String,
}

pub fn detect_file_type(path: &Path) -> String {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    match ext.as_str() {
        "md" | "markdown" | "mdx" => "markdown".to_string(),
        "csv" | "tsv" => "csv".to_string(),
        "json" | "jsonl" | "geojson" => "json".to_string(),
        _ => "text".to_string(),
    }
}

pub fn is_tsv_path(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|s| s.eq_ignore_ascii_case("tsv"))
        .unwrap_or(false)
}

fn modified_time_ms(meta: &fs::Metadata) -> Option<u64> {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
}

pub fn read_file_sync(path_str: &str) -> Result<FileReadPayload, String> {
    let path = Path::new(path_str);
    let meta = fs::metadata(path).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => format!("File not found: {}", path_str),
        std::io::ErrorKind::PermissionDenied => format!("Permission denied reading: {}", path_str),
        _ => format!("Failed to access '{}': {}", path_str, e),
    })?;

    if meta.is_dir() {
        return Err(format!("Cannot open directory '{}'", path_str));
    }

    let size_bytes = meta.len();
    if size_bytes > MAX_FILE_SIZE_BYTES {
        let size_mb = size_bytes as f64 / (1024.0 * 1024.0);
        return Err(format!(
            "File '{}' is {:.1} MB, which exceeds the 50 MB limit.",
            path_str, size_mb
        ));
    }

    let mut file = fs::File::open(path).map_err(|e| match e.kind() {
        std::io::ErrorKind::PermissionDenied => format!("Permission denied opening: {}", path_str),
        _ => format!("Failed to open '{}': {}", path_str, e),
    })?;

    let mut buffer = Vec::with_capacity(size_bytes as usize);
    file.read_to_end(&mut buffer)
        .map_err(|e| format!("Failed to read '{}': {}", path_str, e))?;

    // Check first 8 KB for null bytes to reject binary formats cleanly.
    let probe_len = buffer.len().min(8192);
    if buffer[..probe_len].contains(&0) {
        return Err(format!(
            "Unsupported binary file '{}'. Notawa supports text, Markdown, CSV, and JSON files.",
            path.file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(path_str)
        ));
    }

    let mut content = String::from_utf8(buffer).map_err(|_| {
        format!(
            "Unsupported text encoding in '{}'. Only UTF-8 text files are supported.",
            path_str
        )
    })?;

    // Strip UTF-8 BOM if present.
    if content.starts_with('\u{FEFF}') {
        content.remove(0);
    }

    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Untitled")
        .to_string();

    Ok(FileReadPayload {
        path: path_str.to_string(),
        name,
        content,
        size_bytes,
        modified_ms: modified_time_ms(&meta),
        file_type: detect_file_type(path),
    })
}

pub fn write_file_sync(path_str: &str, content: &str) -> Result<FileWritePayload, String> {
    let path = Path::new(path_str);
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent directory: {}", e))?;
        }
    }

    fs::write(path, content.as_bytes()).map_err(|e| match e.kind() {
        std::io::ErrorKind::PermissionDenied => format!("Permission denied writing: {}", path_str),
        _ => format!("Failed to save '{}': {}", path_str, e),
    })?;

    let meta = fs::metadata(path).ok();
    let size_bytes = meta.as_ref().map(|m| m.len()).unwrap_or(content.len() as u64);
    let modified_ms = meta.as_ref().and_then(modified_time_ms);
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Untitled")
        .to_string();

    Ok(FileWritePayload {
        path: path_str.to_string(),
        name,
        size_bytes,
        modified_ms,
        file_type: detect_file_type(path),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_supported_file_types() {
        assert_eq!(detect_file_type(Path::new("README.md")), "markdown");
        assert_eq!(detect_file_type(Path::new("data.CSV")), "csv");
        assert_eq!(detect_file_type(Path::new("config.json")), "json");
        assert_eq!(detect_file_type(Path::new("notes.log")), "text");
    }

    #[test]
    fn rejects_binary_files_and_missing_files() {
        let missing = read_file_sync("definitely_non_existent_notawa_file_12345.txt");
        assert!(missing.is_err());
        assert!(missing.unwrap_err().contains("File not found"));

        let tmp = std::env::temp_dir().join("notawa_binary_test.bin");
        fs::write(&tmp, &[0x89, 0x50, 0x4E, 0x47, 0x00, 0x01]).unwrap();
        let res = read_file_sync(tmp.to_str().unwrap());
        let _ = fs::remove_file(&tmp);
        assert!(res.is_err());
        assert!(res.unwrap_err().contains("Unsupported binary file"));
    }
}
