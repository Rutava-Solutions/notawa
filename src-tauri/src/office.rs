use calamine::{open_workbook_auto, Data, Reader};
use quick_xml::events::{BytesEnd, BytesStart, BytesText, Event};
use quick_xml::{Reader as XmlReader, Writer as XmlWriter};
use rust_xlsxwriter::{Format, Workbook};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Cursor, Read, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{ZipArchive, ZipWriter};

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ExcelSheet {
    pub name: String,
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ExcelWorkbookPayload {
    pub sheets: Vec<ExcelSheet>,
    pub active_sheet_index: usize,
}

fn format_calamine_cell(cell: &Data) -> String {
    match cell {
        Data::Empty => String::new(),
        Data::String(s) => s.clone(),
        Data::Int(i) => i.to_string(),
        Data::Float(f) => {
            if f.fract() == 0.0 && f.abs() < (i64::MAX as f64) {
                format!("{}", *f as i64)
            } else {
                f.to_string()
            }
        }
        Data::Bool(b) => b.to_string(),
        Data::DateTime(dt) => dt.to_string(),
        Data::DateTimeIso(s) => s.clone(),
        Data::DurationIso(s) => s.clone(),
        Data::Error(e) => format!("#ERR:{:?}", e),
    }
}

pub fn read_excel_to_json_sync(path_str: &str) -> Result<String, String> {
    let mut workbook = open_workbook_auto(path_str)
        .map_err(|e| format!("Failed to open Excel file '{}': {}", path_str, e))?;

    let sheet_names = workbook.sheet_names();
    let mut sheets: Vec<ExcelSheet> = Vec::with_capacity(sheet_names.len());

    for name in sheet_names {
        let range = match workbook.worksheet_range(&name) {
            Ok(r) => r,
            Err(_) => continue,
        };

        let mut all_rows: Vec<Vec<String>> = range
            .rows()
            .map(|r| r.iter().map(format_calamine_cell).collect())
            .collect();

        if all_rows.is_empty() {
            sheets.push(ExcelSheet {
                name,
                headers: vec!["Col 1".to_string()],
                rows: Vec::new(),
            });
            continue;
        }

        let max_cols = all_rows.iter().map(|r| r.len()).max().unwrap_or(1).max(1);
        let mut headers = all_rows.remove(0);
        while headers.len() < max_cols {
            headers.push(format!("Col {}", headers.len() + 1));
        }
        for (idx, h) in headers.iter_mut().enumerate() {
            if h.trim().is_empty() {
                *h = format!("Col {}", idx + 1);
            }
        }

        for row in &mut all_rows {
            while row.len() < max_cols {
                row.push(String::new());
            }
        }

        sheets.push(ExcelSheet {
            name,
            headers,
            rows: all_rows,
        });
    }

    if sheets.is_empty() {
        sheets.push(ExcelSheet {
            name: "Sheet1".to_string(),
            headers: vec!["Col 1".to_string()],
            rows: Vec::new(),
        });
    }

    let payload = ExcelWorkbookPayload {
        sheets,
        active_sheet_index: 0,
    };

    serde_json::to_string_pretty(&payload)
        .map_err(|e| format!("Failed to encode workbook data: {}", e))
}

pub fn write_excel_from_json_sync(path_str: &str, json_content: &str) -> Result<(), String> {
    let payload: ExcelWorkbookPayload = serde_json::from_str(json_content)
        .map_err(|e| format!("Invalid Excel workbook state: {}", e))?;

    let ext = Path::new(path_str)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if ext == "xls" || ext == "ods" {
        return Err(format!(
            "Saving legacy .{} is not supported directly; use Save As to export as modern .xlsx.",
            ext
        ));
    }

    let mut workbook = Workbook::new();
    let header_format = Format::new().set_bold();

    for sheet_data in &payload.sheets {
        let worksheet = workbook.add_worksheet();
        let safe_name: String = sheet_data
            .name
            .chars()
            .filter(|c| !matches!(c, '[' | ']' | '*' | '?' | '/' | '\\' | ':'))
            .take(31)
            .collect();
        let final_name = if safe_name.trim().is_empty() {
            "Sheet".to_string()
        } else {
            safe_name
        };
        worksheet
            .set_name(&final_name)
            .map_err(|e| format!("Invalid sheet name '{}': {}", final_name, e))?;

        for (col_idx, header) in sheet_data.headers.iter().enumerate() {
            worksheet
                .write_string_with_format(0, col_idx as u16, header, &header_format)
                .map_err(|e| format!("Failed writing Excel header: {}", e))?;
        }

        for (row_offset, row) in sheet_data.rows.iter().enumerate() {
            let r = (row_offset + 1) as u32;
            for (col_idx, cell) in row.iter().enumerate() {
                let c = col_idx as u16;
                let trimmed = cell.trim();
                if trimmed.is_empty() {
                    continue;
                }
                if trimmed.eq_ignore_ascii_case("true") {
                    worksheet
                        .write_boolean(r, c, true)
                        .map_err(|e| format!("Failed writing Excel cell: {}", e))?;
                } else if trimmed.eq_ignore_ascii_case("false") {
                    worksheet
                        .write_boolean(r, c, false)
                        .map_err(|e| format!("Failed writing Excel cell: {}", e))?;
                } else if let Ok(num) = trimmed.parse::<f64>() {
                    if num.is_finite() && !trimmed.starts_with('0') || trimmed == "0" || trimmed.starts_with("0.") {
                        worksheet
                            .write_number(r, c, num)
                            .map_err(|e| format!("Failed writing Excel number: {}", e))?;
                    } else {
                        worksheet
                            .write_string(r, c, cell)
                            .map_err(|e| format!("Failed writing Excel string: {}", e))?;
                    }
                } else {
                    worksheet
                        .write_string(r, c, cell)
                        .map_err(|e| format!("Failed writing Excel string: {}", e))?;
                }
            }
        }
    }

    workbook
        .save(path_str)
        .map_err(|e| format!("Failed to save Excel file '{}': {}", path_str, e))
}

fn local_name(name: &[u8]) -> &[u8] {
    match name.iter().rposition(|&b| b == b':') {
        Some(pos) => &name[pos + 1..],
        None => name,
    }
}

pub fn read_docx_to_markdown_sync(path_str: &str) -> Result<String, String> {
    let ext = Path::new(path_str)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    if ext == "doc" {
        return read_legacy_doc_sync(path_str);
    }

    let file = fs::File::open(path_str)
        .map_err(|e| format!("Failed to open DOCX '{}': {}", path_str, e))?;
    let mut archive = ZipArchive::new(file)
        .map_err(|e| format!("Invalid DOCX archive '{}': {}", path_str, e))?;

    let mut doc_xml = String::new();
    archive
        .by_name("word/document.xml")
        .map_err(|_| "DOCX is missing word/document.xml.".to_string())?
        .read_to_string(&mut doc_xml)
        .map_err(|e| format!("Failed reading document.xml: {}", e))?;

    let mut reader = XmlReader::from_str(&doc_xml);
    reader.config_mut().trim_text(false);

    let mut blocks: Vec<String> = Vec::new();
    let mut in_paragraph = false;
    let mut in_table = false;
    let mut in_table_row = false;
    let mut in_table_cell = false;
    let mut in_run = false;
    let mut in_text = false;
    let mut run_bold = false;
    let mut run_italic = false;
    let mut para_heading_level: usize = 0;
    let mut para_is_list = false;
    let mut para_buf = String::new();
    let mut cell_buf = String::new();
    let mut current_row: Vec<String> = Vec::new();
    let mut current_table: Vec<Vec<String>> = Vec::new();

    loop {
        match reader.read_event() {
            Ok(Event::Start(e)) => {
                let name_bytes = e.name().as_ref().to_vec();
                let lname = local_name(&name_bytes);
                match lname {
                    b"tbl" => {
                        in_table = true;
                        current_table.clear();
                    }
                    b"tr" if in_table => {
                        in_table_row = true;
                        current_row.clear();
                    }
                    b"tc" if in_table_row => {
                        in_table_cell = true;
                        cell_buf.clear();
                    }
                    b"p" => {
                        in_paragraph = true;
                        para_heading_level = 0;
                        para_is_list = false;
                        para_buf.clear();
                    }
                    b"r" if in_paragraph => {
                        in_run = true;
                        run_bold = false;
                        run_italic = false;
                    }
                    b"t" if in_run => {
                        in_text = true;
                    }
                    b"numPr" if in_paragraph => {
                        para_is_list = true;
                    }
                    b"pStyle" if in_paragraph => {
                        for attr in e.attributes().flatten() {
                            if local_name(attr.key.as_ref()) == b"val" {
                                let val = String::from_utf8_lossy(&attr.value).to_string();
                                if let Some(lvl) = val
                                    .strip_prefix("Heading")
                                    .and_then(|n| n.parse::<usize>().ok())
                                {
                                    para_heading_level = lvl.min(6);
                                }
                            }
                        }
                    }
                    b"b" if in_run => run_bold = true,
                    b"i" if in_run => run_italic = true,
                    b"tab" if in_run => para_buf.push('\t'),
                    b"br" if in_run => para_buf.push('\n'),
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => {
                let name_bytes = e.name().as_ref().to_vec();
                let lname = local_name(&name_bytes);
                match lname {
                    b"pStyle" if in_paragraph => {
                        for attr in e.attributes().flatten() {
                            if local_name(attr.key.as_ref()) == b"val" {
                                let val = String::from_utf8_lossy(&attr.value).to_string();
                                if let Some(lvl) = val
                                    .strip_prefix("Heading")
                                    .and_then(|n| n.parse::<usize>().ok())
                                {
                                    para_heading_level = lvl.min(6);
                                }
                            }
                        }
                    }
                    b"numPr" if in_paragraph => para_is_list = true,
                    b"b" if in_run => run_bold = true,
                    b"i" if in_run => run_italic = true,
                    b"tab" if in_run => para_buf.push('\t'),
                    b"br" if in_run => para_buf.push('\n'),
                    _ => {}
                }
            }
            Ok(Event::Text(e)) if in_text => {
                let txt = e
                    .unescape()
                    .map(|c| c.to_string())
                    .unwrap_or_default();
                if !txt.is_empty() {
                    if run_bold && run_italic {
                        para_buf.push_str(&format!("***{}***", txt));
                    } else if run_bold {
                        para_buf.push_str(&format!("**{}**", txt));
                    } else if run_italic {
                        para_buf.push_str(&format!("*{}*", txt));
                    } else {
                        para_buf.push_str(&txt);
                    }
                }
            }
            Ok(Event::End(e)) => {
                let name_bytes = e.name().as_ref().to_vec();
                let lname = local_name(&name_bytes);
                match lname {
                    b"t" => in_text = false,
                    b"r" => in_run = false,
                    b"p" if in_paragraph => {
                        in_paragraph = false;
                        let trimmed = para_buf.trim().to_string();
                        if in_table_cell {
                            if !trimmed.is_empty() {
                                if !cell_buf.is_empty() {
                                    cell_buf.push(' ');
                                }
                                cell_buf.push_str(&trimmed.replace('|', "\\|"));
                            }
                        } else if !trimmed.is_empty() {
                            if para_heading_level > 0 {
                                blocks.push(format!(
                                    "{} {}",
                                    "#".repeat(para_heading_level),
                                    trimmed
                                ));
                            } else if para_is_list {
                                blocks.push(format!("- {}", trimmed));
                            } else {
                                blocks.push(trimmed);
                            }
                        }
                    }
                    b"tc" if in_table_cell => {
                        in_table_cell = false;
                        current_row.push(cell_buf.trim().to_string());
                    }
                    b"tr" if in_table_row => {
                        in_table_row = false;
                        if !current_row.is_empty() {
                            current_table.push(current_row.clone());
                        }
                    }
                    b"tbl" if in_table => {
                        in_table = false;
                        if !current_table.is_empty() {
                            let col_count = current_table.iter().map(|r| r.len()).max().unwrap_or(1);
                            let mut md_tbl = Vec::new();
                            for (r_idx, row) in current_table.iter().enumerate() {
                                let mut padded = row.clone();
                                while padded.len() < col_count {
                                    padded.push(String::new());
                                }
                                md_tbl.push(format!("| {} |", padded.join(" | ")));
                                if r_idx == 0 {
                                    let sep = vec!["---"; col_count].join(" | ");
                                    md_tbl.push(format!("| {} |", sep));
                                }
                            }
                            blocks.push(md_tbl.join("\n"));
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(format!("Failed parsing DOCX XML: {}", e)),
            _ => {}
        }
    }

    Ok(blocks.join("\n\n"))
}

fn read_legacy_doc_sync(path_str: &str) -> Result<String, String> {
    let file = fs::File::open(path_str)
        .map_err(|e| format!("Failed to open DOC '{}': {}", path_str, e))?;
    let mut comp = cfb::CompoundFile::open(file)
        .map_err(|e| format!("Invalid legacy .doc compound file '{}': {}", path_str, e))?;

    let mut stream = comp
        .open_stream("WordDocument")
        .map_err(|_| "Unsupported .doc file: missing WordDocument stream.".to_string())?;
    let mut raw = Vec::new();
    stream
        .read_to_end(&mut raw)
        .map_err(|e| format!("Failed reading .doc stream: {}", e))?;

    // Extract readable UTF-16LE / ASCII runs cleanly for legacy .doc files
    let mut out = String::new();
    let mut run = String::new();
    for &b in &raw {
        if b == b'\r' || b == b'\n' || b == b'\t' || (0x20..=0x7E).contains(&b) {
            run.push(if b == b'\r' { '\n' } else { b as char });
        } else {
            if run.trim().len() >= 4 {
                out.push_str(run.trim());
                out.push('\n');
            }
            run.clear();
        }
    }
    if run.trim().len() >= 4 {
        out.push_str(run.trim());
    }

    if out.trim().is_empty() {
        return Err(
            "Could not extract plain text from this legacy .doc file. Convert to .docx for full structured support."
                .to_string(),
        );
    }

    Ok(out)
}

pub fn write_docx_from_markdown_sync(path_str: &str, markdown: &str) -> Result<(), String> {
    let ext = Path::new(path_str)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if ext == "doc" {
        return Err(
            "Legacy binary .doc writing is not supported; use Save As to export as modern .docx."
                .to_string(),
        );
    }

    let mut writer = XmlWriter::new(Cursor::new(Vec::new()));
    writer
        .write_event(Event::Decl(quick_xml::events::BytesDecl::new(
            "1.0",
            Some("UTF-8"),
            Some("yes"),
        )))
        .map_err(|e| e.to_string())?;

    let mut doc_el = BytesStart::new("w:document");
    doc_el.push_attribute(("xmlns:w", "http://schemas.openxmlformats.org/wordprocessingml/2006/main"));
    writer.write_event(Event::Start(doc_el)).map_err(|e| e.to_string())?;
    writer
        .write_event(Event::Start(BytesStart::new("w:body")))
        .map_err(|e| e.to_string())?;

    for line in markdown.lines() {
        let trimmed = line.trim_end();
        if trimmed.is_empty() {
            continue;
        }

        let (style_id, text_body) = if let Some(rest) = trimmed.strip_prefix("### ") {
            (Some("Heading3"), rest)
        } else if let Some(rest) = trimmed.strip_prefix("## ") {
            (Some("Heading2"), rest)
        } else if let Some(rest) = trimmed.strip_prefix("# ") {
            (Some("Heading1"), rest)
        } else if let Some(rest) = trimmed.strip_prefix("- ") {
            (None, rest)
        } else {
            (None, trimmed)
        };

        let is_bullet = trimmed.starts_with("- ");
        let final_text = if is_bullet {
            format!("• {}", text_body)
        } else {
            text_body.to_string()
        };

        writer
            .write_event(Event::Start(BytesStart::new("w:p")))
            .map_err(|e| e.to_string())?;

        if let Some(style) = style_id {
            writer
                .write_event(Event::Start(BytesStart::new("w:pPr")))
                .map_err(|e| e.to_string())?;
            let mut p_style = BytesStart::new("w:pStyle");
            p_style.push_attribute(("w:val", style));
            writer
                .write_event(Event::Empty(p_style))
                .map_err(|e| e.to_string())?;
            writer
                .write_event(Event::End(BytesEnd::new("w:pPr")))
                .map_err(|e| e.to_string())?;
        }

        for (seg_text, is_bold, is_italic) in split_inline_markdown(&final_text) {
            writer
                .write_event(Event::Start(BytesStart::new("w:r")))
                .map_err(|e| e.to_string())?;
            if is_bold || is_italic {
                writer
                    .write_event(Event::Start(BytesStart::new("w:rPr")))
                    .map_err(|e| e.to_string())?;
                if is_bold {
                    writer
                        .write_event(Event::Empty(BytesStart::new("w:b")))
                        .map_err(|e| e.to_string())?;
                }
                if is_italic {
                    writer
                        .write_event(Event::Empty(BytesStart::new("w:i")))
                        .map_err(|e| e.to_string())?;
                }
                writer
                    .write_event(Event::End(BytesEnd::new("w:rPr")))
                    .map_err(|e| e.to_string())?;
            }

            let mut wt = BytesStart::new("w:t");
            wt.push_attribute(("xml:space", "preserve"));
            writer.write_event(Event::Start(wt)).map_err(|e| e.to_string())?;
            writer
                .write_event(Event::Text(BytesText::new(&seg_text)))
                .map_err(|e| e.to_string())?;
            writer
                .write_event(Event::End(BytesEnd::new("w:t")))
                .map_err(|e| e.to_string())?;
            writer
                .write_event(Event::End(BytesEnd::new("w:r")))
                .map_err(|e| e.to_string())?;
        }

        writer
            .write_event(Event::End(BytesEnd::new("w:p")))
            .map_err(|e| e.to_string())?;
    }

    writer
        .write_event(Event::End(BytesEnd::new("w:body")))
        .map_err(|e| e.to_string())?;
    writer
        .write_event(Event::End(BytesEnd::new("w:document")))
        .map_err(|e| e.to_string())?;

    let doc_xml_bytes = writer.into_inner().into_inner();

    let out_file = fs::File::create(path_str)
        .map_err(|e| format!("Failed creating DOCX '{}': {}", path_str, e))?;
    let mut zip = ZipWriter::new(out_file);
    let opts = SimpleFileOptions::default();

    zip.start_file("[Content_Types].xml", opts).map_err(|e| e.to_string())?;
    zip.write_all(
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>"#,
    )
    .map_err(|e| e.to_string())?;

    zip.start_file("_rels/.rels", opts).map_err(|e| e.to_string())?;
    zip.write_all(
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#,
    )
    .map_err(|e| e.to_string())?;

    zip.start_file("word/_rels/document.xml.rels", opts)
        .map_err(|e| e.to_string())?;
    zip.write_all(
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"#,
    )
    .map_err(|e| e.to_string())?;

    zip.start_file("word/styles.xml", opts).map_err(|e| e.to_string())?;
    zip.write_all(
        br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:rPr><w:b/><w:sz w:val="36"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:rPr><w:b/><w:sz w:val="28"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:rPr><w:b/><w:sz w:val="24"/></w:rPr>
  </w:style>
</w:styles>"#,
    )
    .map_err(|e| e.to_string())?;

    zip.start_file("word/document.xml", opts)
        .map_err(|e| e.to_string())?;
    zip.write_all(&doc_xml_bytes).map_err(|e| e.to_string())?;

    zip.finish().map_err(|e| e.to_string())?;
    Ok(())
}

fn split_inline_markdown(input: &str) -> Vec<(String, bool, bool)> {
    let mut result = Vec::new();
    let mut remaining = input;

    while !remaining.is_empty() {
        if let Some(start) = remaining.find("**") {
            if start > 0 {
                result.push((remaining[..start].to_string(), false, false));
            }
            let after_open = &remaining[start + 2..];
            if let Some(end) = after_open.find("**") {
                result.push((after_open[..end].to_string(), true, false));
                remaining = &after_open[end + 2..];
            } else {
                result.push((remaining[start..].to_string(), false, false));
                break;
            }
        } else if let Some(start) = remaining.find('*') {
            if start > 0 {
                result.push((remaining[..start].to_string(), false, false));
            }
            let after_open = &remaining[start + 1..];
            if let Some(end) = after_open.find('*') {
                result.push((after_open[..end].to_string(), false, true));
                remaining = &after_open[end + 1..];
            } else {
                result.push((remaining[start..].to_string(), false, false));
                break;
            }
        } else {
            result.push((remaining.to_string(), false, false));
            break;
        }
    }

    if result.is_empty() {
        result.push((String::new(), false, false));
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_excel_workbook() {
        let tmp = std::env::temp_dir().join("notawa_test_book.xlsx");
        let payload = ExcelWorkbookPayload {
            sheets: vec![
                ExcelSheet {
                    name: "Metrics".into(),
                    headers: vec!["Tool".into(), "SizeMB".into(), "Fast".into()],
                    rows: vec![vec!["Notawa".into(), "4.37".into(), "true".into()]],
                },
                ExcelSheet {
                    name: "Notes".into(),
                    headers: vec!["Item".into()],
                    rows: vec![vec!["Second sheet".into()]],
                },
            ],
            active_sheet_index: 0,
        };
        let json = serde_json::to_string(&payload).unwrap();
        write_excel_from_json_sync(tmp.to_str().unwrap(), &json).unwrap();
        let read_back = read_excel_to_json_sync(tmp.to_str().unwrap()).unwrap();
        let _ = fs::remove_file(&tmp);

        let decoded: ExcelWorkbookPayload = serde_json::from_str(&read_back).unwrap();
        assert_eq!(decoded.sheets.len(), 2);
        assert_eq!(decoded.sheets[0].name, "Metrics");
        assert_eq!(decoded.sheets[0].rows[0], vec!["Notawa", "4.37", "true"]);
        assert_eq!(decoded.sheets[1].name, "Notes");
    }

    #[test]
    fn round_trips_docx_markdown() {
        let tmp = std::env::temp_dir().join("notawa_test_doc.docx");
        let md = "# Notawa Report\n\nHello **bold** world.\n\n- First item";
        write_docx_from_markdown_sync(tmp.to_str().unwrap(), md).unwrap();
        let extracted = read_docx_to_markdown_sync(tmp.to_str().unwrap()).unwrap();
        let _ = fs::remove_file(&tmp);

        assert!(extracted.contains("# Notawa Report"));
        assert!(extracted.contains("**bold**"));
        assert!(extracted.contains("First item"));
    }
}
