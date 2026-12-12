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
} from "@/types/editor";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function detectFileTypeFromName(name: string): FileType {
  const lower = name.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".mdx")) {
    return "markdown";
  }
  if (lower.endsWith(".csv") || lower.endsWith(".tsv")) {
    return "csv";
  }
  if (lower.endsWith(".json") || lower.endsWith(".jsonl") || lower.endsWith(".geojson")) {
    return "json";
  }
  return "text";
}

export function defaultViewModeForType(fileType: FileType): "text" | "split" | "table" {
  if (fileType === "markdown") return "split";
  return "text";
}

export async function openFilesDialog(): Promise<string[] | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    multiple: true,
    filters: [
      {
        name: "Supported Text Files",
        extensions: ["txt", "md", "markdown", "csv", "tsv", "json", "log", "yaml", "yml", "xml"],
      },
      { name: "All Files", extensions: ["*"] },
    ],
  });
  if (!selected) return null;
  return Array.isArray(selected) ? selected : [selected];
}

export async function saveFileDialog(defaultPath?: string | null): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await save({
    defaultPath: defaultPath ?? undefined,
    filters: [
      { name: "All Files", extensions: ["*"] },
      { name: "Markdown", extensions: ["md"] },
      { name: "CSV", extensions: ["csv"] },
      { name: "JSON", extensions: ["json"] },
      { name: "Plain Text", extensions: ["txt"] },
    ],
  });
  return selected;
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
  jsonPath: JsonPathStep[] = []
): Promise<TableDataResult> {
  if (!isTauriRuntime()) {
    return fallbackParseTableBrowser(content, fileType, jsonPath);
  }
  return invoke<TableDataResult>("parse_table_data", {
    content,
    fileType,
    filePath,
    jsonPath,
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
  jsonPath: JsonPathStep[] = []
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
  });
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
      return { activeTabId: null, confirmOnClose: false, theme: "dark", tabs: [], warnings: [] };
    }
    try {
      const parsed = JSON.parse(raw) as PersistedSession;
      return {
        activeTabId: parsed.activeTabId,
        confirmOnClose: parsed.confirmOnClose,
        theme: parsed.theme ?? "dark",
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
      return { activeTabId: null, confirmOnClose: false, theme: "dark", tabs: [], warnings: [] };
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
  jsonPath: JsonPathStep[] = []
): TableDataResult {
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
      };
    }
  }
  const lines = content.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length === 0) {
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
    };
  }
  const parsed = lines.map((l) => l.split(","));
  const expected = parsed[0].length;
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
      };
    }
  }
  return {
    valid: true,
    error: null,
    errorLine: null,
    errorColumn: null,
    headers: parsed[0],
    rows: parsed.slice(1),
    cellTypes: null,
    totalRows: parsed.length - 1,
    jsonKind: null,
    delimiter: ",",
  };
}
