mod file_ops;
mod note;
mod office;
mod parser;
mod session;
mod win_integration;

use file_ops::{is_tsv_path, read_file_sync, write_file_sync, FileReadPayload, FileWritePayload};
use note::{read_image_data_url_sync, ImageDataUrlPayload};
use parser::{
    add_excel_sheet_sync, format_json_sync, parse_csv_sync, parse_excel_sync, parse_json_sync,
    serialize_csv_sync, serialize_excel_sheet_sync, serialize_table_to_json_sync, JsonPathStep,
    TableDataResult,
};
use session::{
    delete_draft_sync, restore_session_sync, save_draft_sync, save_session_sync, PersistedSession,
    RestoredSession,
};
use std::path::Path;
use tauri::AppHandle;
use win_integration::{
    get_integration_status, register_and_open_default_apps, set_context_menu,
    WindowsIntegrationStatus,
};

#[tauri::command]
async fn read_file_fast(path: String) -> Result<FileReadPayload, String> {
    tauri::async_runtime::spawn_blocking(move || read_file_sync(&path))
        .await
        .map_err(|e| format!("Background file read failed: {}", e))?
}

#[tauri::command]
async fn write_file_fast(path: String, content: String) -> Result<FileWritePayload, String> {
    tauri::async_runtime::spawn_blocking(move || write_file_sync(&path, &content))
        .await
        .map_err(|e| format!("Background file write failed: {}", e))?
}

#[tauri::command]
async fn parse_table_data(
    content: String,
    file_type: String,
    file_path: Option<String>,
    json_path: Option<Vec<JsonPathStep>>,
    sheet_index: Option<usize>,
) -> Result<TableDataResult, String> {
    tauri::async_runtime::spawn_blocking(move || match file_type.as_str() {
        "csv" => {
            let is_tsv = file_path
                .as_deref()
                .map(|p| is_tsv_path(Path::new(p)))
                .unwrap_or(false);
            parse_csv_sync(&content, is_tsv)
        }
        "json" => parse_json_sync(&content, &json_path.unwrap_or_default()),
        "excel" => parse_excel_sync(&content, sheet_index),
        _ => TableDataResult {
            valid: false,
            error: Some(format!("Unsupported table file type: {}", file_type)),
            error_line: None,
            error_column: None,
            headers: Vec::new(),
            rows: Vec::new(),
            cell_types: None,
            total_rows: 0,
            json_kind: None,
            delimiter: None,
            sheet_names: None,
            active_sheet_index: None,
        },
    })
    .await
    .map_err(|e| format!("Background parser failed: {}", e))
}

#[tauri::command]
async fn format_json_text(content: String, pretty: bool) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || format_json_sync(&content, pretty))
        .await
        .map_err(|e| format!("Background JSON formatter failed: {}", e))?
}

#[tauri::command]
async fn serialize_table_data(
    file_type: String,
    headers: Vec<String>,
    rows: Vec<Vec<String>>,
    json_kind: Option<String>,
    file_path: Option<String>,
    original_json: Option<String>,
    json_path: Option<Vec<JsonPathStep>>,
    sheet_index: Option<usize>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || match file_type.as_str() {
        "csv" => {
            let is_tsv = file_path
                .as_deref()
                .map(|p| is_tsv_path(Path::new(p)))
                .unwrap_or(false);
            serialize_csv_sync(headers, rows, is_tsv)
        }
        "json" => serialize_table_to_json_sync(
            original_json.as_deref(),
            &json_path.unwrap_or_default(),
            headers,
            rows,
            json_kind.unwrap_or_else(|| "array_of_objects".to_string()),
        ),
        "excel" => serialize_excel_sheet_sync(
            original_json.as_deref().unwrap_or(""),
            sheet_index.unwrap_or(0),
            headers,
            rows,
        ),
        _ => Err(format!("Cannot serialize table for '{}'", file_type)),
    })
    .await
    .map_err(|e| format!("Background table serializer failed: {}", e))?
}

#[tauri::command]
async fn add_excel_sheet(content: String, sheet_name: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || add_excel_sheet_sync(&content, sheet_name))
        .await
        .map_err(|e| format!("Excel sheet creation failed: {}", e))?
}

#[tauri::command]
async fn save_draft(app: AppHandle, tab_id: String, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || save_draft_sync(&app, &tab_id, &content))
        .await
        .map_err(|e| format!("Draft snapshot task failed: {}", e))?
}

#[tauri::command]
async fn delete_draft(app: AppHandle, tab_id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || delete_draft_sync(&app, &tab_id))
        .await
        .map_err(|e| format!("Draft cleanup task failed: {}", e))?
}

#[tauri::command]
async fn save_session(app: AppHandle, session: PersistedSession) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || save_session_sync(&app, &session))
        .await
        .map_err(|e| format!("Session save task failed: {}", e))?
}

#[tauri::command]
async fn restore_session(app: AppHandle) -> Result<RestoredSession, String> {
    tauri::async_runtime::spawn_blocking(move || restore_session_sync(&app))
        .await
        .map_err(|e| format!("Session restore task failed: {}", e))?
}

#[tauri::command]
fn get_launch_files() -> Vec<String> {
    std::env::args()
        .skip(1)
        .filter(|arg| !arg.starts_with('-') && Path::new(arg).is_file())
        .collect()
}

#[tauri::command]
async fn read_image_data_url(path: String) -> Result<ImageDataUrlPayload, String> {
    tauri::async_runtime::spawn_blocking(move || read_image_data_url_sync(&path))
        .await
        .map_err(|e| format!("Image load task failed: {}", e))?
}

#[tauri::command]
fn get_windows_integration_status() -> WindowsIntegrationStatus {
    get_integration_status()
}

#[tauri::command]
fn set_windows_context_menu(enabled: bool) -> Result<WindowsIntegrationStatus, String> {
    set_context_menu(enabled)
}

#[tauri::command]
fn register_windows_default_app() -> Result<WindowsIntegrationStatus, String> {
    register_and_open_default_apps()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            read_file_fast,
            write_file_fast,
            parse_table_data,
            format_json_text,
            serialize_table_data,
            add_excel_sheet,
            save_draft,
            delete_draft,
            save_session,
            restore_session,
            get_launch_files,
            read_image_data_url,
            get_windows_integration_status,
            set_windows_context_menu,
            register_windows_default_app,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Notawa");
}
