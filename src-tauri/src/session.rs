use crate::file_ops::{detect_file_type, read_file_sync};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

fn default_font_size() -> u16 {
    14
}

fn default_true() -> bool {
    true
}

fn default_theme() -> String {
    "dark".to_string()
}

fn default_nav_layout() -> String {
    "sidebar".to_string()
}

fn default_editor_font_family() -> String {
    "mono".to_string()
}

fn default_editor_line_height() -> String {
    "comfortable".to_string()
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SessionTabMeta {
    pub id: String,
    pub file_path: Option<String>,
    pub title: String,
    pub is_dirty: bool,
    pub file_type: String,
    pub view_mode: String,
    pub cursor_line: Option<usize>,
    pub cursor_col: Option<usize>,
    pub scroll_top: Option<f64>,
    pub missing_on_disk: Option<bool>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedSession {
    pub active_tab_id: Option<String>,
    #[serde(default = "default_true")]
    pub confirm_on_close: bool,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_font_size")]
    pub font_size: u16,
    #[serde(default)]
    pub high_contrast: bool,
    #[serde(default)]
    pub reduced_motion: bool,
    #[serde(default)]
    pub setup_completed: bool,
    #[serde(default = "default_nav_layout")]
    pub nav_layout: String,
    #[serde(default = "default_editor_font_family")]
    pub editor_font_family: String,
    #[serde(default = "default_editor_line_height")]
    pub editor_line_height: String,
    #[serde(default = "default_true")]
    pub show_line_numbers: bool,
    #[serde(default = "default_true")]
    pub show_status_bar: bool,
    pub tabs: Vec<SessionTabMeta>,
}

impl Default for PersistedSession {
    fn default() -> Self {
        Self {
            active_tab_id: None,
            confirm_on_close: true,
            theme: default_theme(),
            font_size: default_font_size(),
            high_contrast: false,
            reduced_motion: false,
            setup_completed: false,
            nav_layout: default_nav_layout(),
            editor_font_family: default_editor_font_family(),
            editor_line_height: default_editor_line_height(),
            show_line_numbers: true,
            show_status_bar: true,
            tabs: Vec::new(),
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoredTab {
    pub id: String,
    pub file_path: Option<String>,
    pub title: String,
    pub content: String,
    pub saved_content: String,
    pub is_dirty: bool,
    pub file_type: String,
    pub view_mode: String,
    pub size_bytes: u64,
    pub cursor_line: Option<usize>,
    pub cursor_col: Option<usize>,
    pub scroll_top: Option<f64>,
    pub missing_on_disk: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoredSession {
    pub active_tab_id: Option<String>,
    pub confirm_on_close: bool,
    pub theme: String,
    pub font_size: u16,
    pub high_contrast: bool,
    pub reduced_motion: bool,
    pub setup_completed: bool,
    pub nav_layout: String,
    pub editor_font_family: String,
    pub editor_line_height: String,
    pub show_line_numbers: bool,
    pub show_status_bar: bool,
    pub tabs: Vec<RestoredTab>,
    pub warnings: Vec<String>,
}

fn recovery_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {}", e))?;
    let dir = base.join("recovery");
    if !dir.exists() {
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Failed to create recovery directory: {}", e))?;
    }
    Ok(dir)
}

fn drafts_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = recovery_dir(app)?.join("drafts");
    if !dir.exists() {
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Failed to create drafts directory: {}", e))?;
    }
    Ok(dir)
}

fn sanitize_id(id: &str) -> String {
    id.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

fn atomic_write(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = target.with_extension("tmp");
    fs::write(&tmp, bytes).map_err(|e| format!("Failed to write temp file: {}", e))?;
    fs::rename(&tmp, target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Failed to finalize recovery write: {}", e)
    })?;
    Ok(())
}

pub fn save_draft_sync(app: &AppHandle, tab_id: &str, content: &str) -> Result<(), String> {
    let dir = drafts_dir(app)?;
    let path = dir.join(format!("{}.draft", sanitize_id(tab_id)));
    atomic_write(&path, content.as_bytes())
}

pub fn delete_draft_sync(app: &AppHandle, tab_id: &str) -> Result<(), String> {
    let dir = drafts_dir(app)?;
    let path = dir.join(format!("{}.draft", sanitize_id(tab_id)));
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("Failed to remove draft: {}", e))?;
    }
    Ok(())
}

pub fn save_session_sync(app: &AppHandle, session: &PersistedSession) -> Result<(), String> {
    let rec_dir = recovery_dir(app)?;
    let session_path = rec_dir.join("session.json");
    let json = serde_json::to_vec_pretty(session)
        .map_err(|e| format!("Failed to serialize session: {}", e))?;
    atomic_write(&session_path, &json)?;

    // Prune orphaned draft files that are no longer referenced by any dirty or untitled tab.
    let active_drafts: HashSet<String> = session
        .tabs
        .iter()
        .filter(|t| t.is_dirty || t.file_path.is_none())
        .map(|t| format!("{}.draft", sanitize_id(&t.id)))
        .collect();

    let d_dir = drafts_dir(app)?;
    if let Ok(entries) = fs::read_dir(&d_dir) {
        for entry in entries.flatten() {
            let file_name = entry.file_name().to_string_lossy().to_string();
            if file_name.ends_with(".draft") && !active_drafts.contains(&file_name) {
                let _ = fs::remove_file(entry.path());
            }
        }
    }

    Ok(())
}

pub fn restore_session_sync(app: &AppHandle) -> Result<RestoredSession, String> {
    let rec_dir = recovery_dir(app)?;
    let session_path = rec_dir.join("session.json");

    if !session_path.exists() {
        return Ok(RestoredSession {
            active_tab_id: None,
            confirm_on_close: true,
            theme: "dark".to_string(),
            font_size: 14,
            high_contrast: false,
            reduced_motion: false,
            setup_completed: false,
            nav_layout: default_nav_layout(),
            editor_font_family: default_editor_font_family(),
            editor_line_height: default_editor_line_height(),
            show_line_numbers: true,
            show_status_bar: true,
            tabs: Vec::new(),
            warnings: Vec::new(),
        });
    }

    let raw = fs::read_to_string(&session_path)
        .map_err(|e| format!("Failed to read session recovery file: {}", e))?;
    let persisted: PersistedSession = match serde_json::from_str(&raw) {
        Ok(s) => s,
        Err(e) => {
            return Ok(RestoredSession {
                active_tab_id: None,
                confirm_on_close: true,
                theme: "dark".to_string(),
                font_size: 14,
                high_contrast: false,
                reduced_motion: false,
                setup_completed: true,
                nav_layout: default_nav_layout(),
                editor_font_family: default_editor_font_family(),
                editor_line_height: default_editor_line_height(),
                show_line_numbers: true,
                show_status_bar: true,
                tabs: Vec::new(),
                warnings: vec![format!("Previous session metadata was corrupted and reset: {}", e)],
            });
        }
    };

    let d_dir = drafts_dir(app)?;
    let mut restored_tabs: Vec<RestoredTab> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();

    for tab in persisted.tabs {
        let draft_path = d_dir.join(format!("{}.draft", sanitize_id(&tab.id)));
        let has_draft = draft_path.exists();

        if tab.is_dirty || tab.file_path.is_none() {
            let draft_content = if has_draft {
                match fs::read_to_string(&draft_path) {
                    Ok(c) => c,
                    Err(e) => {
                        warnings.push(format!(
                            "Could not recover unsaved draft for '{}': {}",
                            tab.title, e
                        ));
                        continue;
                    }
                }
            } else if let Some(ref p) = tab.file_path {
                match read_file_sync(p) {
                    Ok(payload) => payload.content,
                    Err(e) => {
                        warnings.push(e);
                        continue;
                    }
                }
            } else {
                String::new()
            };

            let mut missing_on_disk = false;
            let mut saved_content = String::new();
            if let Some(ref p) = tab.file_path {
                if Path::new(p).exists() {
                    if let Ok(disk) = read_file_sync(p) {
                        saved_content = disk.content;
                    }
                } else {
                    missing_on_disk = true;
                    warnings.push(format!(
                        "'{}' was moved or deleted on disk; unsaved changes were restored from recovery.",
                        tab.title
                    ));
                }
            }

            let size_bytes = draft_content.len() as u64;
            let file_type = tab
                .file_path
                .as_deref()
                .map(|p| detect_file_type(Path::new(p)))
                .unwrap_or(tab.file_type.clone());

            restored_tabs.push(RestoredTab {
                id: tab.id,
                file_path: tab.file_path,
                title: tab.title,
                content: draft_content,
                saved_content,
                is_dirty: tab.is_dirty || missing_on_disk,
                file_type,
                view_mode: tab.view_mode,
                size_bytes,
                cursor_line: tab.cursor_line,
                cursor_col: tab.cursor_col,
                scroll_top: tab.scroll_top,
                missing_on_disk,
            });
        } else if let Some(ref p) = tab.file_path {
            match read_file_sync(p) {
                Ok(payload) => {
                    restored_tabs.push(RestoredTab {
                        id: tab.id,
                        file_path: Some(payload.path),
                        title: payload.name,
                        saved_content: payload.content.clone(),
                        content: payload.content,
                        is_dirty: false,
                        file_type: payload.file_type,
                        view_mode: tab.view_mode,
                        size_bytes: payload.size_bytes,
                        cursor_line: tab.cursor_line,
                        cursor_col: tab.cursor_col,
                        scroll_top: tab.scroll_top,
                        missing_on_disk: false,
                    });
                }
                Err(err) => {
                    warnings.push(format!("Could not reopen '{}': {}", tab.title, err));
                }
            }
        }
    }

    Ok(RestoredSession {
        active_tab_id: persisted.active_tab_id,
        confirm_on_close: persisted.confirm_on_close,
        theme: if persisted.theme.is_empty() {
            "dark".to_string()
        } else {
            persisted.theme
        },
        font_size: persisted.font_size.clamp(12, 22),
        high_contrast: persisted.high_contrast,
        reduced_motion: persisted.reduced_motion,
        setup_completed: persisted.setup_completed,
        nav_layout: persisted.nav_layout,
        editor_font_family: persisted.editor_font_family,
        editor_line_height: persisted.editor_line_height,
        show_line_numbers: persisted.show_line_numbers,
        show_status_bar: persisted.show_status_bar,
        tabs: restored_tabs,
        warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn persisted_session_defaults_enable_confirm_on_close_and_appearance() {
        let s = PersistedSession::default();
        assert!(s.confirm_on_close);
        assert_eq!(s.nav_layout, "sidebar");
        assert_eq!(s.editor_font_family, "mono");
        assert_eq!(s.editor_line_height, "comfortable");
        assert!(s.show_line_numbers);
        assert!(s.show_status_bar);

        let partial = r#"{"activeTabId": null, "tabs": []}"#;
        let decoded: PersistedSession = serde_json::from_str(partial).unwrap();
        assert!(decoded.confirm_on_close);
        assert_eq!(decoded.nav_layout, "sidebar");
        assert!(decoded.show_line_numbers);
        assert!(decoded.show_status_bar);
    }
}
