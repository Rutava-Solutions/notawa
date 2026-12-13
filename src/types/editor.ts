export type FileType =
  | "text"
  | "markdown"
  | "csv"
  | "json"
  | "svg"
  | "excel"
  | "docx";

export type ViewMode = "text" | "preview" | "split" | "table";

export type ThemePreference = "dark" | "obsidian" | "monokai" | "light" | "system";

export interface TabDocument {
  id: string;
  filePath: string | null;
  title: string;
  content: string;
  savedContent: string;
  isDirty: boolean;
  fileType: FileType;
  viewMode: ViewMode;
  sizeBytes: number;
  cursorLine: number;
  cursorCol: number;
  scrollTop: number;
  missingOnDisk: boolean;
}

export type JsonPathStep =
  | { type: "key"; key: string }
  | { type: "index"; index: number };

export interface TableDataResult {
  valid: boolean;
  error: string | null;
  errorLine: number | null;
  errorColumn: number | null;
  headers: string[];
  rows: string[][];
  cellTypes: string[][] | null;
  totalRows: number;
  jsonKind: string | null;
  delimiter: string | null;
  sheetNames: string[] | null;
  activeSheetIndex: number | null;
}

export interface FileReadPayload {
  path: string;
  name: string;
  content: string;
  sizeBytes: number;
  modifiedMs: number | null;
  fileType: FileType;
}

export interface FileWritePayload {
  path: string;
  name: string;
  sizeBytes: number;
  modifiedMs: number | null;
  fileType: FileType;
}

export interface WindowsIntegrationStatus {
  supported: boolean;
  contextMenuEnabled: boolean;
  defaultAppRegistered: boolean;
  exePath: string;
}

export interface SessionTabMeta {
  id: string;
  filePath: string | null;
  title: string;
  isDirty: boolean;
  fileType: FileType;
  viewMode: ViewMode;
  cursorLine: number | null;
  cursorCol: number | null;
  scrollTop: number | null;
  missingOnDisk: boolean | null;
}

export interface PersistedSession {
  activeTabId: string | null;
  confirmOnClose: boolean;
  theme: ThemePreference;
  fontSize: number;
  highContrast: boolean;
  reducedMotion: boolean;
  setupCompleted: boolean;
  tabs: SessionTabMeta[];
}

export interface RestoredTab {
  id: string;
  filePath: string | null;
  title: string;
  content: string;
  savedContent: string;
  isDirty: boolean;
  fileType: FileType;
  viewMode: ViewMode;
  sizeBytes: number;
  cursorLine: number | null;
  cursorCol: number | null;
  scrollTop: number | null;
  missingOnDisk: boolean;
}

export interface RestoredSession {
  activeTabId: string | null;
  confirmOnClose: boolean;
  theme: ThemePreference;
  fontSize: number;
  highContrast: boolean;
  reducedMotion: boolean;
  setupCompleted: boolean;
  tabs: RestoredTab[];
  warnings: string[];
}
