use crate::office::{ExcelSheet, ExcelWorkbookPayload};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::HashSet;

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum JsonPathStep {
    Key { key: String },
    Index { index: usize },
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TableDataResult {
    pub valid: bool,
    pub error: Option<String>,
    pub error_line: Option<usize>,
    pub error_column: Option<usize>,
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub cell_types: Option<Vec<Vec<String>>>,
    pub total_rows: usize,
    pub json_kind: Option<String>,
    pub delimiter: Option<String>,
    pub sheet_names: Option<Vec<String>>,
    pub active_sheet_index: Option<usize>,
}

fn empty_table_error(
    error: String,
    error_line: Option<usize>,
    error_column: Option<usize>,
    delimiter: Option<String>,
) -> TableDataResult {
    TableDataResult {
        valid: false,
        error: Some(error),
        error_line,
        error_column,
        headers: Vec::new(),
        rows: Vec::new(),
        cell_types: None,
        total_rows: 0,
        json_kind: None,
        delimiter,
        sheet_names: None,
        active_sheet_index: None,
    }
}

fn json_value_type(val: &Value) -> &'static str {
    match val {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

fn format_json_cell(val: &Value) -> String {
    match val {
        Value::Null => "null".to_string(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        Value::String(s) => s.clone(),
        Value::Array(_) | Value::Object(_) => serde_json::to_string(val).unwrap_or_default(),
    }
}

fn parse_cell_back_to_json(raw: &str) -> Value {
    let trimmed = raw.trim();
    if trimmed == "null" {
        return Value::Null;
    }
    if trimmed == "true" {
        return Value::Bool(true);
    }
    if trimmed == "false" {
        return Value::Bool(false);
    }
    if let Ok(i) = trimmed.parse::<i64>() {
        if trimmed == i.to_string() {
            return Value::Number(i.into());
        }
    }
    if let Ok(f) = trimmed.parse::<f64>() {
        if f.is_finite()
            && (trimmed.contains('.') || trimmed.contains('e') || trimmed.contains('E'))
        {
            if let Some(num) = serde_json::Number::from_f64(f) {
                return Value::Number(num);
            }
        }
    }
    if (trimmed.starts_with('{') && trimmed.ends_with('}'))
        || (trimmed.starts_with('[') && trimmed.ends_with(']'))
    {
        if let Ok(parsed) = serde_json::from_str::<Value>(trimmed) {
            return parsed;
        }
    }
    Value::String(raw.to_string())
}

pub fn parse_csv_sync(content: &str, is_tsv: bool) -> TableDataResult {
    let delimiter_byte = if is_tsv { b'\t' } else { b',' };
    let delimiter_label = if is_tsv { "\t" } else { "," }.to_string();

    if content.trim().is_empty() {
        return TableDataResult {
            valid: true,
            error: None,
            error_line: None,
            error_column: None,
            headers: Vec::new(),
            rows: Vec::new(),
            cell_types: None,
            total_rows: 0,
            json_kind: None,
            delimiter: Some(delimiter_label),
            sheet_names: None,
            active_sheet_index: None,
        };
    }

    let mut reader = csv::ReaderBuilder::new()
        .has_headers(false)
        .flexible(false)
        .delimiter(delimiter_byte)
        .from_reader(content.as_bytes());

    let mut all_records: Vec<Vec<String>> = Vec::new();
    for result in reader.records() {
        match result {
            Ok(record) => {
                all_records.push(record.iter().map(|s| s.to_string()).collect());
            }
            Err(err) => {
                let line = err.position().map(|p| p.line() as usize);
                let message = match err.kind() {
                    csv::ErrorKind::UnequalLengths {
                        expected_len, len, ..
                    } => {
                        let line_label = line.map(|l| format!(" on line {}", l)).unwrap_or_default();
                        format!(
                            "Inconsistent CSV columns{}: expected {} columns, found {}.",
                            line_label, expected_len, len
                        )
                    }
                    _ => format!("CSV syntax error: {}", err),
                };
                return empty_table_error(message, line, None, Some(delimiter_label));
            }
        }
    }

    if all_records.is_empty() {
        return TableDataResult {
            valid: true,
            error: None,
            error_line: None,
            error_column: None,
            headers: Vec::new(),
            rows: Vec::new(),
            cell_types: None,
            total_rows: 0,
            json_kind: None,
            delimiter: Some(delimiter_label),
            sheet_names: None,
            active_sheet_index: None,
        };
    }

    let headers = all_records.remove(0);
    let total_rows = all_records.len();

    TableDataResult {
        valid: true,
        error: None,
        error_line: None,
        error_column: None,
        headers,
        rows: all_records,
        cell_types: None,
        total_rows,
        json_kind: None,
        delimiter: Some(delimiter_label),
        sheet_names: None,
        active_sheet_index: None,
    }
}

pub fn serialize_csv_sync(
    headers: Vec<String>,
    rows: Vec<Vec<String>>,
    is_tsv: bool,
) -> Result<String, String> {
    let delimiter_byte = if is_tsv { b'\t' } else { b',' };
    let mut writer = csv::WriterBuilder::new()
        .delimiter(delimiter_byte)
        .from_writer(Vec::new());

    if !headers.is_empty() {
        writer
            .write_record(&headers)
            .map_err(|e| format!("Failed to serialize CSV headers: {}", e))?;
    }

    for row in rows {
        writer
            .write_record(&row)
            .map_err(|e| format!("Failed to serialize CSV row: {}", e))?;
    }

    let bytes = writer
        .into_inner()
        .map_err(|e| format!("Failed to finalize CSV output: {}", e))?;

    String::from_utf8(bytes).map_err(|e| format!("Invalid UTF-8 in CSV output: {}", e))
}

pub fn parse_excel_sync(content: &str, sheet_index: Option<usize>) -> TableDataResult {
    let payload: ExcelWorkbookPayload = if content.trim().is_empty() {
        ExcelWorkbookPayload {
            sheets: vec![ExcelSheet {
                name: "Sheet1".to_string(),
                headers: vec!["Col 1".to_string(), "Col 2".to_string()],
                rows: Vec::new(),
            }],
            active_sheet_index: 0,
        }
    } else {
        match serde_json::from_str(content) {
            Ok(p) => p,
            Err(err) => {
                return empty_table_error(
                    format!("Invalid Excel workbook data: {}", err),
                    Some(err.line()),
                    Some(err.column()),
                    None,
                );
            }
        }
    };

    if payload.sheets.is_empty() {
        return TableDataResult {
            valid: true,
            error: None,
            error_line: None,
            error_column: None,
            headers: Vec::new(),
            rows: Vec::new(),
            cell_types: None,
            total_rows: 0,
            json_kind: None,
            delimiter: None,
            sheet_names: Some(Vec::new()),
            active_sheet_index: Some(0),
        };
    }

    let idx = sheet_index
        .unwrap_or(payload.active_sheet_index)
        .min(payload.sheets.len() - 1);
    let sheet_names: Vec<String> = payload.sheets.iter().map(|s| s.name.clone()).collect();
    let sheet = &payload.sheets[idx];
    let total_rows = sheet.rows.len();

    TableDataResult {
        valid: true,
        error: None,
        error_line: None,
        error_column: None,
        headers: sheet.headers.clone(),
        rows: sheet.rows.clone(),
        cell_types: None,
        total_rows,
        json_kind: None,
        delimiter: None,
        sheet_names: Some(sheet_names),
        active_sheet_index: Some(idx),
    }
}

pub fn serialize_excel_sheet_sync(
    original_json: &str,
    sheet_index: usize,
    headers: Vec<String>,
    rows: Vec<Vec<String>>,
) -> Result<String, String> {
    let mut payload: ExcelWorkbookPayload = if original_json.trim().is_empty() {
        ExcelWorkbookPayload {
            sheets: vec![ExcelSheet {
                name: "Sheet1".to_string(),
                headers: headers.clone(),
                rows: rows.clone(),
            }],
            active_sheet_index: 0,
        }
    } else {
        serde_json::from_str(original_json)
            .map_err(|e| format!("Failed parsing Excel workbook state: {}", e))?
    };

    if sheet_index >= payload.sheets.len() {
        return Err(format!("Sheet index {} out of range.", sheet_index));
    }
    payload.sheets[sheet_index].headers = headers;
    payload.sheets[sheet_index].rows = rows;
    payload.active_sheet_index = sheet_index;

    serde_json::to_string_pretty(&payload)
        .map_err(|e| format!("Failed serializing Excel workbook state: {}", e))
}

pub fn add_excel_sheet_sync(original_json: &str, sheet_name: String) -> Result<String, String> {
    let mut payload: ExcelWorkbookPayload = if original_json.trim().is_empty() {
        ExcelWorkbookPayload {
            sheets: Vec::new(),
            active_sheet_index: 0,
        }
    } else {
        serde_json::from_str(original_json)
            .map_err(|e| format!("Failed parsing Excel workbook state: {}", e))?
    };

    let clean_name = if sheet_name.trim().is_empty() {
        format!("Sheet{}", payload.sheets.len() + 1)
    } else {
        sheet_name.trim().to_string()
    };
    payload.sheets.push(ExcelSheet {
        name: clean_name,
        headers: vec!["Col 1".to_string(), "Col 2".to_string(), "Col 3".to_string()],
        rows: vec![vec![String::new(), String::new(), String::new()]],
    });
    payload.active_sheet_index = payload.sheets.len() - 1;

    serde_json::to_string_pretty(&payload)
        .map_err(|e| format!("Failed serializing Excel workbook state: {}", e))
}

fn resolve_json_path<'a>(
    mut current: &'a Value,
    path: &[JsonPathStep],
) -> Result<&'a Value, String> {
    for step in path {
        current = match step {
            JsonPathStep::Key { key } => current
                .get(key)
                .ok_or_else(|| format!("Key '{}' not found at nested path.", key))?,
            JsonPathStep::Index { index } => current
                .get(*index)
                .ok_or_else(|| format!("Index [{}] out of bounds at nested path.", index))?,
        };
    }
    Ok(current)
}

fn resolve_json_path_mut<'a>(
    mut current: &'a mut Value,
    path: &[JsonPathStep],
) -> Result<&'a mut Value, String> {
    for step in path {
        current = match step {
            JsonPathStep::Key { key } => current
                .get_mut(key)
                .ok_or_else(|| format!("Key '{}' not found at nested path.", key))?,
            JsonPathStep::Index { index } => current
                .get_mut(*index)
                .ok_or_else(|| format!("Index [{}] out of bounds at nested path.", index))?,
        };
    }
    Ok(current)
}

fn extract_json_table(value: &Value) -> TableDataResult {
    match value {
        Value::Array(items) => {
            if items.is_empty() {
                return TableDataResult {
                    valid: true,
                    error: None,
                    error_line: None,
                    error_column: None,
                    headers: Vec::new(),
                    rows: Vec::new(),
                    cell_types: Some(Vec::new()),
                    total_rows: 0,
                    json_kind: Some("array_of_objects".to_string()),
                    delimiter: None,
                    sheet_names: None,
                    active_sheet_index: None,
                };
            }

            if items.iter().all(|v| v.is_object()) {
                let mut headers: Vec<String> = Vec::new();
                let mut seen: HashSet<String> = HashSet::new();

                for item in items {
                    if let Value::Object(map) = item {
                        for key in map.keys() {
                            if seen.insert(key.clone()) {
                                headers.push(key.clone());
                            }
                        }
                    }
                }

                let mut rows: Vec<Vec<String>> = Vec::with_capacity(items.len());
                let mut cell_types: Vec<Vec<String>> = Vec::with_capacity(items.len());

                for item in items {
                    if let Value::Object(map) = item {
                        let mut row = Vec::with_capacity(headers.len());
                        let mut types = Vec::with_capacity(headers.len());
                        for h in &headers {
                            match map.get(h) {
                                Some(v) => {
                                    row.push(format_json_cell(v));
                                    types.push(json_value_type(v).to_string());
                                }
                                None => {
                                    row.push(String::new());
                                    types.push("missing".to_string());
                                }
                            }
                        }
                        rows.push(row);
                        cell_types.push(types);
                    }
                }
                let total_rows = rows.len();

                TableDataResult {
                    valid: true,
                    error: None,
                    error_line: None,
                    error_column: None,
                    headers,
                    rows,
                    cell_types: Some(cell_types),
                    total_rows,
                    json_kind: Some("array_of_objects".to_string()),
                    delimiter: None,
                    sheet_names: None,
                    active_sheet_index: None,
                }
            } else if items.iter().all(|v| v.is_array()) {
                let max_cols = items
                    .iter()
                    .filter_map(|v| v.as_array().map(|a| a.len()))
                    .max()
                    .unwrap_or(0);
                let headers: Vec<String> = (1..=max_cols).map(|i| format!("Col {}", i)).collect();
                let mut rows = Vec::with_capacity(items.len());
                let mut cell_types = Vec::with_capacity(items.len());

                for v in items {
                    let arr = v.as_array().unwrap();
                    let mut row = Vec::with_capacity(max_cols);
                    let mut types = Vec::with_capacity(max_cols);
                    for idx in 0..max_cols {
                        match arr.get(idx) {
                            Some(cell_val) => {
                                row.push(format_json_cell(cell_val));
                                types.push(json_value_type(cell_val).to_string());
                            }
                            None => {
                                row.push(String::new());
                                types.push("missing".to_string());
                            }
                        }
                    }
                    rows.push(row);
                    cell_types.push(types);
                }
                let total_rows = rows.len();

                TableDataResult {
                    valid: true,
                    error: None,
                    error_line: None,
                    error_column: None,
                    headers,
                    rows,
                    cell_types: Some(cell_types),
                    total_rows,
                    json_kind: Some("array_of_arrays".to_string()),
                    delimiter: None,
                    sheet_names: None,
                    active_sheet_index: None,
                }
            } else {
                let headers = vec!["Index".to_string(), "Value".to_string()];
                let mut rows = Vec::with_capacity(items.len());
                let mut cell_types = Vec::with_capacity(items.len());
                for (idx, v) in items.iter().enumerate() {
                    rows.push(vec![idx.to_string(), format_json_cell(v)]);
                    cell_types.push(vec![
                        "number".to_string(),
                        json_value_type(v).to_string(),
                    ]);
                }
                let total_rows = rows.len();

                TableDataResult {
                    valid: true,
                    error: None,
                    error_line: None,
                    error_column: None,
                    headers,
                    rows,
                    cell_types: Some(cell_types),
                    total_rows,
                    json_kind: Some("array_of_primitives".to_string()),
                    delimiter: None,
                    sheet_names: None,
                    active_sheet_index: None,
                }
            }
        }
        Value::Object(map) => {
            let headers = vec!["Key".to_string(), "Value".to_string()];
            let mut rows = Vec::with_capacity(map.len());
            let mut cell_types = Vec::with_capacity(map.len());
            for (k, v) in map.iter() {
                rows.push(vec![k.clone(), format_json_cell(v)]);
                cell_types.push(vec![
                    "string".to_string(),
                    json_value_type(v).to_string(),
                ]);
            }
            let total_rows = rows.len();

            TableDataResult {
                valid: true,
                error: None,
                error_line: None,
                error_column: None,
                headers,
                rows,
                cell_types: Some(cell_types),
                total_rows,
                json_kind: Some("object".to_string()),
                delimiter: None,
                sheet_names: None,
                active_sheet_index: None,
            }
        }
        other => TableDataResult {
            valid: true,
            error: None,
            error_line: None,
            error_column: None,
            headers: vec!["Value".to_string()],
            rows: vec![vec![format_json_cell(other)]],
            cell_types: Some(vec![vec![json_value_type(other).to_string()]]),
            total_rows: 1,
            json_kind: Some("primitive".to_string()),
            delimiter: None,
            sheet_names: None,
            active_sheet_index: None,
        },
    }
}

pub fn parse_json_sync(content: &str, json_path: &[JsonPathStep]) -> TableDataResult {
    if content.trim().is_empty() {
        return empty_table_error("JSON document is empty.".to_string(), Some(1), Some(1), None);
    }

    let value: Value = match serde_json::from_str(content) {
        Ok(v) => v,
        Err(err) => {
            return empty_table_error(
                format!(
                    "Invalid JSON at line {}, column {}: {}",
                    err.line(),
                    err.column(),
                    err
                ),
                Some(err.line()),
                Some(err.column()),
                None,
            );
        }
    };

    match resolve_json_path(&value, json_path) {
        Ok(target) => extract_json_table(target),
        Err(err) => empty_table_error(err, None, None, None),
    }
}

pub fn format_json_sync(content: &str, pretty: bool) -> Result<String, String> {
    let value: Value = serde_json::from_str(content).map_err(|err| {
        format!(
            "Invalid JSON at line {}, column {}: {}",
            err.line(),
            err.column(),
            err
        )
    })?;

    if pretty {
        serde_json::to_string_pretty(&value).map_err(|e| format!("Failed to format JSON: {}", e))
    } else {
        serde_json::to_string(&value).map_err(|e| format!("Failed to minify JSON: {}", e))
    }
}

pub fn serialize_table_to_json_sync(
    original_json: Option<&str>,
    json_path: &[JsonPathStep],
    headers: Vec<String>,
    rows: Vec<Vec<String>>,
    json_kind: String,
) -> Result<String, String> {
    let replacement = match json_kind.as_str() {
        "array_of_objects" => {
            let arr: Vec<Value> = rows
                .into_iter()
                .map(|row| {
                    let mut map = Map::new();
                    for (idx, header) in headers.iter().enumerate() {
                        let cell = row.get(idx).map(|s| s.as_str()).unwrap_or("");
                        if !cell.is_empty() {
                            map.insert(header.clone(), parse_cell_back_to_json(cell));
                        }
                    }
                    Value::Object(map)
                })
                .collect();
            Value::Array(arr)
        }
        "array_of_arrays" => {
            let arr: Vec<Value> = rows
                .into_iter()
                .map(|row| {
                    Value::Array(row.into_iter().map(|c| parse_cell_back_to_json(&c)).collect())
                })
                .collect();
            Value::Array(arr)
        }
        "array_of_primitives" => {
            let arr: Vec<Value> = rows
                .into_iter()
                .map(|row| {
                    let cell = row.get(1).map(|s| s.as_str()).unwrap_or("");
                    parse_cell_back_to_json(cell)
                })
                .collect();
            Value::Array(arr)
        }
        "object" => {
            let mut map = Map::new();
            for row in rows {
                if let Some(key) = row.first() {
                    let val_str = row.get(1).map(|s| s.as_str()).unwrap_or("");
                    map.insert(key.clone(), parse_cell_back_to_json(val_str));
                }
            }
            Value::Object(map)
        }
        "primitive" => {
            let cell = rows
                .first()
                .and_then(|r| r.first())
                .map(|s| s.as_str())
                .unwrap_or("null");
            parse_cell_back_to_json(cell)
        }
        _ => return Err(format!("Unsupported JSON table kind: {}", json_kind)),
    };

    if json_path.is_empty() {
        return serde_json::to_string_pretty(&replacement)
            .map_err(|e| format!("Failed to serialize JSON: {}", e));
    }

    let raw_doc = original_json
        .ok_or_else(|| "Original JSON document is required for nested edits.".to_string())?;
    let mut root: Value = serde_json::from_str(raw_doc)
        .map_err(|e| format!("Failed to parse root JSON for nested edit: {}", e))?;
    let target = resolve_json_path_mut(&mut root, json_path)?;
    *target = replacement;
    serde_json::to_string_pretty(&root).map_err(|e| format!("Failed to serialize JSON: {}", e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_csv_and_rejects_inconsistent_columns() {
        let valid = parse_csv_sync("name,age\nAlice,30\nBob,25\n", false);
        assert!(valid.valid);
        assert_eq!(valid.headers, vec!["name", "age"]);
        assert_eq!(valid.total_rows, 2);

        let invalid = parse_csv_sync("name,age\nAlice,30\nBob\n", false);
        assert!(!invalid.valid);
        assert_eq!(invalid.error_line, Some(3));
        assert!(invalid.error.unwrap().contains("expected 2 columns, found 1"));
    }

    #[test]
    fn parses_json_array_of_objects_and_detects_syntax_errors() {
        let valid = parse_json_sync(
            r#"[{"id": 1, "name": "Notawa"}, {"id": 2, "active": true}]"#,
            &[],
        );
        assert!(valid.valid);
        assert_eq!(valid.headers, vec!["id", "name", "active"]);
        assert_eq!(valid.rows[0], vec!["1", "Notawa", ""]);
        assert_eq!(valid.rows[1], vec!["2", "", "true"]);

        let invalid = parse_json_sync("{\n  \"a\": 1,\n}", &[]);
        assert!(!invalid.valid);
        assert_eq!(invalid.error_line, Some(3));
    }

    #[test]
    fn drills_into_and_updates_nested_json_lists() {
        let doc = r#"{
            "meta": { "version": 2 },
            "users": [
                { "id": 1, "tags": ["rust", "tauri"] },
                { "id": 2, "tags": ["react"] }
            ]
        }"#;

        let users = parse_json_sync(doc, &[JsonPathStep::Key { key: "users".into() }]);
        assert!(users.valid);
        assert_eq!(users.headers, vec!["id", "tags"]);
        assert_eq!(users.cell_types.as_ref().unwrap()[0][1], "array");

        let tags = parse_json_sync(
            doc,
            &[
                JsonPathStep::Key { key: "users".into() },
                JsonPathStep::Index { index: 0 },
                JsonPathStep::Key { key: "tags".into() },
            ],
        );
        assert!(tags.valid);
        assert_eq!(tags.headers, vec!["Index", "Value"]);
        assert_eq!(tags.rows, vec![vec!["0", "rust"], vec!["1", "tauri"]]);

        let updated = serialize_table_to_json_sync(
            Some(doc),
            &[
                JsonPathStep::Key { key: "users".into() },
                JsonPathStep::Index { index: 0 },
                JsonPathStep::Key { key: "tags".into() },
            ],
            tags.headers,
            vec![
                vec!["0".into(), "rust".into()],
                vec!["1".into(), "tauri-v2".into()],
            ],
            "array_of_primitives".into(),
        )
        .unwrap();

        let parsed: Value = serde_json::from_str(&updated).unwrap();
        assert_eq!(parsed["meta"]["version"], 2);
        assert_eq!(parsed["users"][0]["tags"][1], "tauri-v2");
        assert_eq!(parsed["users"][1]["tags"][0], "react");
    }

    #[test]
    fn round_trips_table_edits_back_to_csv_and_json() {
        let csv_out = serialize_csv_sync(
            vec!["col1".into(), "col2".into()],
            vec![vec!["hello, world".into(), "42".into()]],
            false,
        )
        .unwrap();
        assert_eq!(csv_out.trim(), "col1,col2\n\"hello, world\",42");

        let json_out = serialize_table_to_json_sync(
            None,
            &[],
            vec!["id".into(), "ok".into()],
            vec![vec!["1".into(), "true".into()]],
            "array_of_objects".into(),
        )
        .unwrap();
        let parsed: Value = serde_json::from_str(&json_out).unwrap();
        assert_eq!(parsed[0]["id"], 1);
        assert_eq!(parsed[0]["ok"], true);
    }
}
