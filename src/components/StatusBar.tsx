import React from "react";
import { formatBytes } from "@/lib/utils";
import type { FileType, TabDocument } from "@/types/editor";

interface StatusBarProps {
  tab: TabDocument;
  onChangeFileType: (nextType: FileType) => void;
}

const FILE_TYPE_LABELS: Record<FileType, string> = {
  text: "Plain text",
  markdown: "Markdown",
  note: "Notawa Note (.note)",
  html: "HTML",
  csv: "CSV",
  json: "JSON",
  svg: "SVG",
  excel: "Excel",
  docx: "Word (DOCX)",
};

export const StatusBar: React.FC<StatusBarProps> = ({ tab, onChangeFileType }) => {
  return (
    <footer className="flex h-7 shrink-0 items-center justify-between border-t border-border bg-[var(--chrome)] px-3.5 text-[11px] text-muted-foreground select-none">
      <div className="flex items-center gap-3 min-w-0">
        <span className="truncate max-w-[40vw]" title={tab.filePath ?? "Unsaved untitled draft"}>
          {tab.filePath ?? "Untitled draft"}
        </span>
        {tab.missingOnDisk && (
          <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
            Missing on disk
          </span>
        )}
        {tab.isDirty && (
          <span className="hidden sm:inline-flex items-center gap-1.5 text-foreground/85 font-medium">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary" />
            Draft cached
          </span>
        )}
      </div>

      <div className="flex items-center gap-4 shrink-0 tabular-nums">
        <span>
          Ln {tab.cursorLine}, Col {tab.cursorCol}
        </span>
        <span>{formatBytes(tab.sizeBytes)}</span>
        <label className="inline-flex items-center cursor-pointer">
          <span className="sr-only">Document syntax mode</span>
          <select
            aria-label="Document syntax mode"
            value={tab.fileType}
            onChange={(e) => onChangeFileType(e.target.value as FileType)}
            className="rounded bg-transparent px-1 py-0.5 text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
          >
            {(Object.keys(FILE_TYPE_LABELS) as FileType[]).map((ft) => (
              <option key={ft} value={ft} className="bg-popover text-popover-foreground">
                {FILE_TYPE_LABELS[ft]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </footer>
  );
};
