use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::io::{Cursor, Read, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

const BASE64_ALPHABET: &[u8; 64] =
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NoteImageAsset {
    pub name: String,
    pub mime: String,
    pub data_url: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NoteDocument {
    pub format: String,
    pub version: u32,
    pub markdown: String,
    #[serde(default)]
    pub images: BTreeMap<String, NoteImageAsset>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ZipManifestEntry {
    path: String,
    name: String,
    mime: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ZipNoteManifest {
    format: String,
    version: u32,
    #[serde(default)]
    images: BTreeMap<String, ZipManifestEntry>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageDataUrlPayload {
    pub name: String,
    pub mime: String,
    pub data_url: String,
}

pub fn encode_base64(input: &[u8]) -> String {
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;

        out.push(BASE64_ALPHABET[((n >> 18) & 0x3f) as usize] as char);
        out.push(BASE64_ALPHABET[((n >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            BASE64_ALPHABET[((n >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            BASE64_ALPHABET[(n & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}

pub fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let mut vals = Vec::with_capacity(input.len());
    for byte in input.bytes() {
        if byte.is_ascii_whitespace() {
            continue;
        }
        if byte == b'=' {
            vals.push(255u8);
            continue;
        }
        let idx = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return Err(format!("Invalid base64 byte '{}'", byte as char)),
        };
        vals.push(idx);
    }

    if vals.len() % 4 != 0 {
        return Err("Invalid base64 payload length".to_string());
    }

    let mut out = Vec::with_capacity((vals.len() / 4) * 3);
    for chunk in vals.chunks_exact(4) {
        if chunk[0] == 255 || chunk[1] == 255 {
            return Err("Invalid base64 padding".to_string());
        }
        let n0 = chunk[0] as u32;
        let n1 = chunk[1] as u32;
        let n2 = if chunk[2] == 255 { 0 } else { chunk[2] as u32 };
        let n3 = if chunk[3] == 255 { 0 } else { chunk[3] as u32 };
        let n = (n0 << 18) | (n1 << 12) | (n2 << 6) | n3;

        out.push(((n >> 16) & 0xff) as u8);
        if chunk[2] != 255 {
            out.push(((n >> 8) & 0xff) as u8);
        }
        if chunk[3] != 255 {
            out.push((n & 0xff) as u8);
        }
    }
    Ok(out)
}

fn mime_from_extension(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        _ => "image/png",
    }
}

fn extension_from_mime(mime: &str) -> &'static str {
    match mime.to_ascii_lowercase().as_str() {
        "image/png" => "png",
        "image/jpeg" | "image/jpg" => "jpg",
        "image/gif" => "gif",
        "image/webp" => "webp",
        "image/avif" => "avif",
        "image/bmp" => "bmp",
        "image/svg+xml" => "svg",
        _ => "png",
    }
}

fn sanitize_asset_id(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "img".to_string()
    } else {
        cleaned
    }
}

fn parse_data_url(data_url: &str) -> Result<(String, Vec<u8>), String> {
    let rest = data_url
        .strip_prefix("data:")
        .ok_or_else(|| "Image asset must be a valid data URL".to_string())?;
    let (meta, body) = rest
        .split_once(";base64,")
        .ok_or_else(|| "Image asset must use base64 encoding".to_string())?;
    let mime = if meta.is_empty() {
        "image/png".to_string()
    } else {
        meta.to_string()
    };
    let bytes = decode_base64(body)?;
    Ok((mime, bytes))
}

pub fn read_image_data_url_sync(path_str: &str) -> Result<ImageDataUrlPayload, String> {
    let path = Path::new(path_str);
    let meta = fs::metadata(path).map_err(|e| format!("Failed to read image '{}': {}", path_str, e))?;
    if meta.len() > 25 * 1024 * 1024 {
        return Err("Image exceeds the 25 MB per-image limit.".to_string());
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_ascii_lowercase();
    match ext.as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "avif" | "bmp" | "svg" => {}
        _ => return Err(format!("Unsupported image format '.{}'", ext)),
    }

    let bytes = fs::read(path).map_err(|e| format!("Failed reading image '{}': {}", path_str, e))?;
    let mime = mime_from_extension(&ext).to_string();
    let data_url = format!("data:{};base64,{}", mime, encode_base64(&bytes));
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("image")
        .to_string();

    Ok(ImageDataUrlPayload {
        name,
        mime,
        data_url,
    })
}

pub fn read_note_sync(path_str: &str) -> Result<String, String> {
    let bytes = fs::read(path_str).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => format!("File not found: {}", path_str),
        std::io::ErrorKind::PermissionDenied => format!("Permission denied reading: {}", path_str),
        _ => format!("Failed to read '{}': {}", path_str, e),
    })?;

    if bytes.is_empty() {
        let doc = NoteDocument {
            format: "notawa-note".to_string(),
            version: 1,
            markdown: String::new(),
            images: BTreeMap::new(),
        };
        return serde_json::to_string(&doc).map_err(|e| e.to_string());
    }

    // ZIP container (.note package: manifest.json + content.md + assets/*)
    if bytes.len() >= 4 && &bytes[..4] == b"PK\x03\x04" {
        let reader = Cursor::new(bytes);
        let mut archive = ZipArchive::new(reader)
            .map_err(|e| format!("Invalid .note archive '{}': {}", path_str, e))?;

        let mut markdown = String::new();
        for md_name in ["content.md", "note.md"] {
            if let Ok(mut f) = archive.by_name(md_name) {
                f.read_to_string(&mut markdown)
                    .map_err(|e| format!("Failed reading {} from '{}': {}", md_name, path_str, e))?;
                break;
            }
        }

        let mut manifest: Option<ZipNoteManifest> = None;
        if let Ok(mut mf) = archive.by_name("manifest.json") {
            let mut raw_mf = String::new();
            if mf.read_to_string(&mut raw_mf).is_ok() {
                manifest = serde_json::from_str(&raw_mf).ok();
            }
        }

        let mut file_bytes_map: HashMap<String, Vec<u8>> = HashMap::new();
        for i in 0..archive.len() {
            if let Ok(mut entry) = archive.by_index(i) {
                let entry_name = entry.name().to_string();
                if entry_name.starts_with("assets/") && !entry.is_dir() {
                    let mut buf = Vec::with_capacity(entry.size() as usize);
                    if entry.read_to_end(&mut buf).is_ok() {
                        file_bytes_map.insert(entry_name, buf);
                    }
                }
            }
        }

        let mut images = BTreeMap::new();
        if let Some(mf) = manifest {
            for (id, entry) in mf.images {
                if let Some(raw) = file_bytes_map.remove(&entry.path) {
                    let b64 = encode_base64(&raw);
                    images.insert(
                        id,
                        NoteImageAsset {
                            name: entry.name,
                            mime: entry.mime.clone(),
                            data_url: format!("data:{};base64,{}", entry.mime, b64),
                        },
                    );
                }
            }
        }

        // Fallback if assets exist without manifest entries
        for (asset_path, raw) in file_bytes_map {
            let p = Path::new(&asset_path);
            let stem = p
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("img")
                .to_string();
            let ext = p.extension().and_then(|s| s.to_str()).unwrap_or("png");
            let mime = mime_from_extension(ext).to_string();
            let b64 = encode_base64(&raw);
            images.entry(stem.clone()).or_insert_with(|| NoteImageAsset {
                name: p
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or(&asset_path)
                    .to_string(),
                mime: mime.clone(),
                data_url: format!("data:{};base64,{}", mime, b64),
            });
        }

        let doc = NoteDocument {
            format: "notawa-note".to_string(),
            version: 1,
            markdown,
            images,
        };
        return serde_json::to_string(&doc).map_err(|e| e.to_string());
    }

    // Legacy or external UTF-8 JSON / plain text .note support
    let mut text = String::from_utf8(bytes)
        .map_err(|_| format!("Unsupported encoding in .note file '{}'", path_str))?;
    if text.starts_with('\u{FEFF}') {
        text.remove(0);
    }

    if let Ok(parsed) = serde_json::from_str::<NoteDocument>(&text) {
        if parsed.format == "notawa-note" {
            return serde_json::to_string(&parsed).map_err(|e| e.to_string());
        }
    }

    let doc = NoteDocument {
        format: "notawa-note".to_string(),
        version: 1,
        markdown: text,
        images: BTreeMap::new(),
    };
    serde_json::to_string(&doc).map_err(|e| e.to_string())
}

pub fn write_note_sync(path_str: &str, content: &str) -> Result<(), String> {
    let doc: NoteDocument = match serde_json::from_str::<NoteDocument>(content) {
        Ok(d) if d.format == "notawa-note" => d,
        _ => NoteDocument {
            format: "notawa-note".to_string(),
            version: 1,
            markdown: content.to_string(),
            images: BTreeMap::new(),
        },
    };

    let tmp_path = format!("{}.tmp", path_str);
    let file = fs::File::create(&tmp_path).map_err(|e| match e.kind() {
        std::io::ErrorKind::PermissionDenied => format!("Permission denied writing: {}", path_str),
        _ => format!("Failed to create '{}': {}", path_str, e),
    })?;

    let mut zip = ZipWriter::new(file);
    let text_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let bin_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);

    let mut manifest = ZipNoteManifest {
        format: "notawa-note".to_string(),
        version: 1,
        images: BTreeMap::new(),
    };

    for (id, asset) in &doc.images {
        // Only write assets still referenced in note markdown (or preserve if raw markdown check matches)
        let ref_marker = format!("note-img://{}", id);
        if !doc.markdown.contains(&ref_marker) {
            continue;
        }
        let (mime, raw_bytes) = parse_data_url(&asset.data_url)?;
        let effective_mime = if asset.mime.is_empty() { mime } else { asset.mime.clone() };
        let ext = extension_from_mime(&effective_mime);
        let safe_id = sanitize_asset_id(id);
        let zip_asset_path = format!("assets/{}.{}", safe_id, ext);

        let opts = if ext == "svg" { text_opts } else { bin_opts };
        zip.start_file(&zip_asset_path, opts)
            .map_err(|e| format!("Failed writing image asset to .note: {}", e))?;
        zip.write_all(&raw_bytes)
            .map_err(|e| format!("Failed writing image bytes to .note: {}", e))?;

        manifest.images.insert(
            id.clone(),
            ZipManifestEntry {
                path: zip_asset_path,
                name: asset.name.clone(),
                mime: effective_mime,
            },
        );
    }

    zip.start_file("content.md", text_opts)
        .map_err(|e| format!("Failed writing content.md to .note: {}", e))?;
    zip.write_all(doc.markdown.as_bytes())
        .map_err(|e| format!("Failed writing markdown bytes to .note: {}", e))?;

    let manifest_json = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    zip.start_file("manifest.json", text_opts)
        .map_err(|e| format!("Failed writing manifest.json to .note: {}", e))?;
    zip.write_all(manifest_json.as_bytes())
        .map_err(|e| format!("Failed writing manifest bytes to .note: {}", e))?;

    zip.finish()
        .map_err(|e| format!("Failed finalizing .note archive '{}': {}", path_str, e))?;

    fs::rename(&tmp_path, path_str).or_else(|_| {
        // Fallback when rename across existing file fails on some Windows setups
        let _ = fs::remove_file(path_str);
        fs::rename(&tmp_path, path_str)
    }).map_err(|e| format!("Failed replacing '{}': {}", path_str, e))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_round_trips_all_byte_values() {
        let data: Vec<u8> = (0..=255).collect();
        let encoded = encode_base64(&data);
        let decoded = decode_base64(&encoded).unwrap();
        assert_eq!(decoded, data);
    }

    #[test]
    fn round_trips_note_archive_with_text_and_images() {
        let tmp = std::env::temp_dir().join("notawa_roundtrip_test.note");
        let path_str = tmp.to_str().unwrap();

        let sample_png: Vec<u8> = vec![0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];
        let b64 = encode_base64(&sample_png);

        let mut images = BTreeMap::new();
        images.insert(
            "img_1".to_string(),
            NoteImageAsset {
                name: "diagram.png".to_string(),
                mime: "image/png".to_string(),
                data_url: format!("data:image/png;base64,{}", b64),
            },
        );
        images.insert(
            "unused_img".to_string(),
            NoteImageAsset {
                name: "unused.png".to_string(),
                mime: "image/png".to_string(),
                data_url: format!("data:image/png;base64,{}", b64),
            },
        );

        let doc = NoteDocument {
            format: "notawa-note".to_string(),
            version: 1,
            markdown: "# Field Notes\n\n![Architecture](note-img://img_1)".to_string(),
            images,
        };
        let payload = serde_json::to_string(&doc).unwrap();
        write_note_sync(path_str, &payload).unwrap();

        let restored_json = read_note_sync(path_str).unwrap();
        let _ = fs::remove_file(&tmp);

        let restored: NoteDocument = serde_json::from_str(&restored_json).unwrap();
        assert_eq!(restored.markdown, doc.markdown);
        assert!(restored.images.contains_key("img_1"));
        assert!(!restored.images.contains_key("unused_img"));
        assert_eq!(
            restored.images.get("img_1").unwrap().data_url,
            format!("data:image/png;base64,{}", b64)
        );
    }

    #[test]
    fn reads_plain_text_note_fallback() {
        let tmp = std::env::temp_dir().join("notawa_plain_fallback.note");
        let path_str = tmp.to_str().unwrap();
        fs::write(&tmp, "# Simple Legacy Note\n\nPlain text works too.").unwrap();

        let restored_json = read_note_sync(path_str).unwrap();
        let _ = fs::remove_file(&tmp);

        let restored: NoteDocument = serde_json::from_str(&restored_json).unwrap();
        assert_eq!(
            restored.markdown,
            "# Simple Legacy Note\n\nPlain text works too."
        );
        assert!(restored.images.is_empty());
    }
}
