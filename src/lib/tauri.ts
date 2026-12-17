import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  FileReadPayload,
  FileType,
  FileWritePayload,
  JsonPathStep,
  PersistedSession,
  RestoredSession,
  TableDataResult,
  WindowsIntegrationStatus,
} from "@/types/editor";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function detectFileTypeFromName(name: string): FileType {
  const lower = name.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".mdx")) {
    return "markdown";
  }
  if (lower.endsWith(".note")) {
    return "note";
  }
  if (lower.endsWith(".html") || lower.endsWith(".htm")) {
    return "html";
  }
  if (lower.endsWith(".csv") || lower.endsWith(".tsv")) {
    return "csv";
  }
  if (lower.endsWith(".json") || lower.endsWith(".jsonl") || lower.endsWith(".geojson")) {
    return "json";
  }
  if (lower.endsWith(".svg")) {
    return "svg";
  }
  if (
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xls") ||
    lower.endsWith(".xlsm") ||
    lower.endsWith(".xlsb") ||
    lower.endsWith(".ods")
  ) {
    return "excel";
  }
  if (lower.endsWith(".docx") || lower.endsWith(".doc")) {
    return "docx";
  }
  return "text";
}

export function defaultViewModeForType(fileType: FileType): "text" | "preview" | "split" | "table" {
  if (fileType === "note") return "preview";
  if (
    fileType === "markdown" ||
    fileType === "html" ||
    fileType === "svg" ||
    fileType === "docx"
  ) {
    return "split";
  }
  if (fileType === "excel") return "table";
  return "text";
}

export async function openFilesDialog(): Promise<string[] | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    multiple: true,
    filters: [
      {
        name: "All Supported Files",
        extensions: [
          "txt",
          "log",
          "md",
          "markdown",
          "note",
          "html",
          "htm",
          "csv",
          "tsv",
          "json",
          "svg",
          "xlsx",
          "xls",
          "ods",
          "docx",
          "doc",
          "yaml",
          "yml",
          "xml",
        ],
      },
      { name: "Notawa Notes", extensions: ["note"] },
      { name: "Spreadsheets & Data", extensions: ["xlsx", "xls", "ods", "csv", "tsv", "json"] },
      { name: "Documents & Vector", extensions: ["note", "docx", "doc", "md", "html", "htm", "txt", "svg"] },
      { name: "All Files", extensions: ["*"] },
    ],
  });
  if (!selected) return null;
  return Array.isArray(selected) ? selected : [selected];
}

export async function saveFileDialog(defaultPath?: string | null): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const isNoteDefault = defaultPath?.toLowerCase().endsWith(".note");
  const filters = isNoteDefault
    ? [
        { name: "Notawa Note", extensions: ["note"] },
        { name: "Markdown", extensions: ["md"] },
        { name: "Word Document", extensions: ["docx"] },
        { name: "All Files", extensions: ["*"] },
      ]
    : [
        { name: "All Files", extensions: ["*"] },
        { name: "Notawa Note", extensions: ["note"] },
        { name: "Excel Workbook", extensions: ["xlsx"] },
        { name: "Word Document", extensions: ["docx"] },
        { name: "SVG Vector", extensions: ["svg"] },
        { name: "Markdown", extensions: ["md"] },
        { name: "HTML", extensions: ["html", "htm"] },
        { name: "CSV", extensions: ["csv"] },
        { name: "JSON", extensions: ["json"] },
        { name: "Plain Text", extensions: ["txt"] },
      ];
  const selected = await save({
    defaultPath: defaultPath ?? undefined,
    filters,
  });
  return selected;
}

export async function readImageDataUrl(
  path: string
): Promise<{ name: string; mime: string; dataUrl: string }> {
  return invoke("read_image_data_url", { path });
}

export async function readFileFast(path: string): Promise<FileReadPayload> {
  return invoke<FileReadPayload>("read_file_fast", { path });
}

export async function writeFileFast(path: string, content: string): Promise<FileWritePayload> {
  return invoke<FileWritePayload>("write_file_fast", { path, content });
}

export async function parseTableData(
  content: string,
  fileType: FileType,
  filePath: string | null,
  jsonPath: JsonPathStep[] = [],
  sheetIndex = 0
): Promise<TableDataResult> {
  if (!isTauriRuntime()) {
    return fallbackParseTableBrowser(content, fileType, jsonPath, sheetIndex);
  }
  return invoke<TableDataResult>("parse_table_data", {
    content,
    fileType,
    filePath,
    jsonPath,
    sheetIndex,
  });
}

export async function formatJsonText(content: string, pretty: boolean): Promise<string> {
  if (!isTauriRuntime()) {
    const parsed = JSON.parse(content);
    return pretty ? JSON.stringify(parsed, null, 2) : JSON.stringify(parsed);
  }
  return invoke<string>("format_json_text", { content, pretty });
}

export async function serializeTableData(
  fileType: FileType,
  headers: string[],
  rows: string[][],
  jsonKind: string | null,
  filePath: string | null,
  originalJson?: string,
  jsonPath: JsonPathStep[] = [],
  sheetIndex = 0
): Promise<string> {
  if (!isTauriRuntime()) {
    if (fileType === "csv") {
      return [headers, ...rows]
        .map((r) =>
          r
            .map((c) => (c.includes(",") || c.includes('"') ? `"${c.replace(/"/g, '""')}"` : c))
            .join(",")
        )
        .join("\n");
    }
    if (fileType === "excel") {
      const parsed = originalJson
        ? (JSON.parse(originalJson) as {
            sheets: Array<{ name: string; headers: string[]; rows: string[][] }>;
            activeSheetIndex: number;
          })
        : { sheets: [{ name: "Sheet1", headers, rows }], activeSheetIndex: 0 };
      if (parsed.sheets[sheetIndex]) {
        parsed.sheets[sheetIndex].headers = headers;
        parsed.sheets[sheetIndex].rows = rows;
        parsed.activeSheetIndex = sheetIndex;
      }
      return JSON.stringify(parsed, null, 2);
    }
    const replacement = buildJsonFromTableBrowser(headers, rows, jsonKind ?? "array_of_objects");
    if (jsonPath.length === 0 || !originalJson) {
      return JSON.stringify(replacement, null, 2);
    }
    const root = JSON.parse(originalJson);
    setAtJsonPathBrowser(root, jsonPath, replacement);
    return JSON.stringify(root, null, 2);
  }
  return invoke<string>("serialize_table_data", {
    fileType,
    headers,
    rows,
    jsonKind,
    filePath,
    originalJson,
    jsonPath,
    sheetIndex,
  });
}

export async function addExcelSheet(content: string, sheetName: string): Promise<string> {
  if (!isTauriRuntime()) {
    const parsed = content.trim()
      ? (JSON.parse(content) as {
          sheets: Array<{ name: string; headers: string[]; rows: string[][] }>;
          activeSheetIndex: number;
        })
      : { sheets: [], activeSheetIndex: 0 };
    parsed.sheets.push({
      name: sheetName.trim() || `Sheet${parsed.sheets.length + 1}`,
      headers: ["Col 1", "Col 2", "Col 3"],
      rows: [["", "", ""]],
    });
    parsed.activeSheetIndex = parsed.sheets.length - 1;
    return JSON.stringify(parsed, null, 2);
  }
  return invoke<string>("add_excel_sheet", { content, sheetName });
}

export async function getWindowsIntegrationStatus(): Promise<WindowsIntegrationStatus> {
  if (!isTauriRuntime()) {
    return {
      supported: false,
      contextMenuEnabled: false,
      defaultAppRegistered: false,
      exePath: "",
    };
  }
  return invoke<WindowsIntegrationStatus>("get_windows_integration_status");
}

export async function setWindowsContextMenu(enabled: boolean): Promise<WindowsIntegrationStatus> {
  return invoke<WindowsIntegrationStatus>("set_windows_context_menu", { enabled });
}

export async function registerWindowsDefaultApp(): Promise<WindowsIntegrationStatus> {
  return invoke<WindowsIntegrationStatus>("register_windows_default_app");
}

export async function saveDraft(tabId: string, content: string): Promise<void> {
  if (!isTauriRuntime()) {
    localStorage.setItem(`notawa_draft_${tabId}`, content);
    return;
  }
  return invoke("save_draft", { tabId, content });
}

export async function deleteDraft(tabId: string): Promise<void> {
  if (!isTauriRuntime()) {
    localStorage.removeItem(`notawa_draft_${tabId}`);
    return;
  }
  return invoke("delete_draft", { tabId });
}

export async function saveSession(session: PersistedSession): Promise<void> {
  if (!isTauriRuntime()) {
    localStorage.setItem("notawa_session", JSON.stringify(session));
    return;
  }
  return invoke("save_session", { session });
}

export async function restoreSession(): Promise<RestoredSession> {
  if (!isTauriRuntime()) {
    const raw = localStorage.getItem("notawa_session");
    if (!raw) {
      return {
        activeTabId: null,
        confirmOnClose: true,
        theme: "dark",
        fontSize: 14,
        highContrast: false,
        reducedMotion: false,
        setupCompleted: true,
        navLayout: "sidebar",
        editorFontFamily: "mono",
        editorLineHeight: "comfortable",
        showLineNumbers: true,
        showStatusBar: true,
        tabs: [],
        warnings: [],
      };
    }
    try {
      const parsed = JSON.parse(raw) as PersistedSession;
      return {
        activeTabId: parsed.activeTabId,
        confirmOnClose: parsed.confirmOnClose ?? true,
        theme: parsed.theme ?? "dark",
        fontSize: parsed.fontSize ?? 14,
        highContrast: Boolean(parsed.highContrast),
        reducedMotion: Boolean(parsed.reducedMotion),
        setupCompleted: parsed.setupCompleted ?? true,
        navLayout: parsed.navLayout ?? "sidebar",
        editorFontFamily: parsed.editorFontFamily ?? "mono",
        editorLineHeight: parsed.editorLineHeight ?? "comfortable",
        showLineNumbers: parsed.showLineNumbers ?? true,
        showStatusBar: parsed.showStatusBar ?? true,
        tabs: parsed.tabs.map((t) => {
          const content = localStorage.getItem(`notawa_draft_${t.id}`) ?? "";
          return {
            id: t.id,
            filePath: t.filePath,
            title: t.title,
            content,
            savedContent: t.isDirty ? "" : content,
            isDirty: t.isDirty,
            fileType: t.fileType,
            viewMode: t.viewMode,
            sizeBytes: content.length,
            cursorLine: t.cursorLine,
            cursorCol: t.cursorCol,
            scrollTop: t.scrollTop,
            missingOnDisk: Boolean(t.missingOnDisk),
          };
        }),
        warnings: [],
      };
    } catch {
      return {
        activeTabId: null,
        confirmOnClose: true,
        theme: "dark",
        fontSize: 14,
        highContrast: false,
        reducedMotion: false,
        setupCompleted: true,
        navLayout: "sidebar",
        editorFontFamily: "mono",
        editorLineHeight: "comfortable",
        showLineNumbers: true,
        showStatusBar: true,
        tabs: [],
        warnings: [],
      };
    }
  }
  return invoke<RestoredSession>("restore_session");
}

export async function getLaunchFiles(): Promise<string[]> {
  if (!isTauriRuntime()) return [];
  return invoke<string[]>("get_launch_files");
}

function browserJsonType(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

function browserFormatJsonCell(v: unknown): string {
  if (v === null) return "null";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return JSON.stringify(v);
}

function browserParseCell(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === "null") return null;
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (/^-?\d+$/.test(trimmed)) return Number(trimmed);
  if (/^-?\d+\.\d+([eE][+-]?\d+)?$/.test(trimmed)) return Number(trimmed);
  if (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }
  return raw;
}

function buildJsonFromTableBrowser(headers: string[], rows: string[][], kind: string): unknown {
  if (kind === "array_of_objects") {
    return rows.map((r) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        const cell = r[i] ?? "";
        if (cell !== "") obj[h] = browserParseCell(cell);
      });
      return obj;
    });
  }
  if (kind === "array_of_arrays") {
    return rows.map((r) => r.map(browserParseCell));
  }
  if (kind === "array_of_primitives") {
    return rows.map((r) => browserParseCell(r[1] ?? ""));
  }
  if (kind === "object") {
    const obj: Record<string, unknown> = {};
    rows.forEach((r) => {
      if (r[0] !== undefined) obj[r[0]] = browserParseCell(r[1] ?? "");
    });
    return obj;
  }
  return browserParseCell(rows[0]?.[0] ?? "null");
}

function setAtJsonPathBrowser(root: unknown, path: JsonPathStep[], value: unknown): void {
  let curr: unknown = root;
  for (let i = 0; i < path.length - 1; i++) {
    const step = path[i];
    if (step.type === "key" && curr && typeof curr === "object" && !Array.isArray(curr)) {
      curr = (curr as Record<string, unknown>)[step.key];
    } else if (step.type === "index" && Array.isArray(curr)) {
      curr = curr[step.index];
    }
  }
  const last = path[path.length - 1];
  if (!last) return;
  if (last.type === "key" && curr && typeof curr === "object" && !Array.isArray(curr)) {
    (curr as Record<string, unknown>)[last.key] = value;
  } else if (last.type === "index" && Array.isArray(curr)) {
    curr[last.index] = value;
  }
}

function fallbackParseTableBrowser(
  content: string,
  fileType: FileType,
  jsonPath: JsonPathStep[] = [],
  sheetIndex = 0
): TableDataResult {
  if (fileType === "excel") {
    try {
      const parsed = content.trim()
        ? (JSON.parse(content) as {
            sheets: Array<{ name: string; headers: string[]; rows: string[][] }>;
            activeSheetIndex: number;
          })
        : {
            sheets: [{ name: "Sheet1", headers: ["Col 1", "Col 2"], rows: [] }],
            activeSheetIndex: 0,
          };
      const idx = Math.min(sheetIndex, Math.max(0, parsed.sheets.length - 1));
      const sheet = parsed.sheets[idx];
      return {
        valid: true,
        error: null,
        errorLine: null,
        errorColumn: null,
        headers: sheet?.headers ?? [],
        rows: sheet?.rows ?? [],
        cellTypes: null,
        totalRows: sheet?.rows?.length ?? 0,
        jsonKind: null,
        delimiter: null,
        sheetNames: parsed.sheets.map((s) => s.name),
        activeSheetIndex: idx,
      };
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : "Invalid Excel data",
        errorLine: 1,
        errorColumn: 1,
        headers: [],
        rows: [],
        cellTypes: null,
        totalRows: 0,
        jsonKind: null,
        delimiter: null,
        sheetNames: null,
        activeSheetIndex: null,
      };
    }
  }

  if (fileType === "json") {
    try {
      let val: unknown = JSON.parse(content);
      for (const step of jsonPath) {
        if (step.type === "key" && val && typeof val === "object" && !Array.isArray(val)) {
          val = (val as Record<string, unknown>)[step.key];
        } else if (step.type === "index" && Array.isArray(val)) {
          val = val[step.index];
        } else {
          throw new Error("Invalid nested path");
        }
      }

      if (Array.isArray(val)) {
        if (val.length === 0) {
          return {
            valid: true,
            error: null,
            errorLine: null,
            errorColumn: null,
            headers: [],
            rows: [],
            cellTypes: [],
            totalRows: 0,
            jsonKind: "array_of_objects",
            delimiter: null,
            sheetNames: null,
            activeSheetIndex: null,
          };
        }
        if (val.every((x) => x && typeof x === "object" && !Array.isArray(x))) {
          const headers = Array.from(
            new Set(val.flatMap((o) => Object.keys(o as Record<string, unknown>)))
          );
          const rows = val.map((o) =>
            headers.map((h) => {
              const rec = o as Record<string, unknown>;
              return rec[h] === undefined ? "" : browserFormatJsonCell(rec[h]);
            })
          );
          const cellTypes = val.map((o) =>
            headers.map((h) => {
              const rec = o as Record<string, unknown>;
              return rec[h] === undefined ? "missing" : browserJsonType(rec[h]);
            })
          );
          return {
            valid: true,
            error: null,
            errorLine: null,
            errorColumn: null,
            headers,
            rows,
            cellTypes,
            totalRows: rows.length,
            jsonKind: "array_of_objects",
            delimiter: null,
            sheetNames: null,
            activeSheetIndex: null,
          };
        }
        if (val.every((x) => Array.isArray(x))) {
          const maxCols = Math.max(0, ...val.map((a) => (a as unknown[]).length));
          const headers = Array.from({ length: maxCols }, (_, i) => `Col ${i + 1}`);
          const rows = val.map((a) =>
            Array.from({ length: maxCols }, (_, i) =>
              i < (a as unknown[]).length ? browserFormatJsonCell((a as unknown[])[i]) : ""
            )
          );
          const cellTypes = val.map((a) =>
            Array.from({ length: maxCols }, (_, i) =>
              i < (a as unknown[]).length ? browserJsonType((a as unknown[])[i]) : "missing"
            )
          );
          return {
            valid: true,
            error: null,
            errorLine: null,
            errorColumn: null,
            headers,
            rows,
            cellTypes,
            totalRows: rows.length,
            jsonKind: "array_of_arrays",
            delimiter: null,
            sheetNames: null,
            activeSheetIndex: null,
          };
        }
        return {
          valid: true,
          error: null,
          errorLine: null,
          errorColumn: null,
          headers: ["Index", "Value"],
          rows: val.map((v, i) => [String(i), browserFormatJsonCell(v)]),
          cellTypes: val.map((v) => ["number", browserJsonType(v)]),
          totalRows: val.length,
          jsonKind: "array_of_primitives",
          delimiter: null,
          sheetNames: null,
          activeSheetIndex: null,
        };
      }

      if (val && typeof val === "object") {
        const entries = Object.entries(val as Record<string, unknown>);
        return {
          valid: true,
          error: null,
          errorLine: null,
          errorColumn: null,
          headers: ["Key", "Value"],
          rows: entries.map(([k, v]) => [k, browserFormatJsonCell(v)]),
          cellTypes: entries.map(([, v]) => ["string", browserJsonType(v)]),
          totalRows: entries.length,
          jsonKind: "object",
          delimiter: null,
          sheetNames: null,
          activeSheetIndex: null,
        };
      }

      return {
        valid: true,
        error: null,
        errorLine: null,
        errorColumn: null,
        headers: ["Value"],
        rows: [[browserFormatJsonCell(val)]],
        cellTypes: [[browserJsonType(val)]],
        totalRows: 1,
        jsonKind: "primitive",
        delimiter: null,
        sheetNames: null,
        activeSheetIndex: null,
      };
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : "Invalid JSON",
        errorLine: 1,
        errorColumn: 1,
        headers: [],
        rows: [],
        cellTypes: null,
        totalRows: 0,
        jsonKind: null,
        delimiter: null,
        sheetNames: null,
        activeSheetIndex: null,
      };
    }
  }
  const trimmed = content.trim();
  if (!trimmed) {
    return {
      valid: true,
      error: null,
      errorLine: null,
      errorColumn: null,
      headers: [],
      rows: [],
      cellTypes: null,
      totalRows: 0,
      jsonKind: null,
      delimiter: ",",
      sheetNames: null,
      activeSheetIndex: null,
    };
  }
  const parsed = parseCsvBrowser(content);
  const expected = parsed[0]?.length ?? 0;
  for (let i = 1; i < parsed.length; i++) {
    if (parsed[i].length !== expected) {
      return {
        valid: false,
        error: `Inconsistent CSV columns on line ${i + 1}: expected ${expected}, found ${parsed[i].length}.`,
        errorLine: i + 1,
        errorColumn: null,
        headers: [],
        rows: [],
        cellTypes: null,
        totalRows: 0,
        jsonKind: null,
        delimiter: ",",
        sheetNames: null,
        activeSheetIndex: null,
      };
    }
  }
  return {
    valid: true,
    error: null,
    errorLine: null,
    errorColumn: null,
    headers: parsed[0] ?? [],
    rows: parsed.slice(1),
    cellTypes: null,
    totalRows: Math.max(0, parsed.length - 1),
    jsonKind: null,
    delimiter: ",",
    sheetNames: null,
    activeSheetIndex: null,
  };
}

function parseCsvBrowser(content: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (inQuotes) {
      if (ch === '"') {
        if (content[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\r") {
      // ignore CR before LF or standalone
      if (content[i + 1] !== "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      }
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  // Drop trailing empty row if caused by trailing newline
  if (rows.length > 0 && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === "") {
    rows.pop();
  }
  return rows;
}
