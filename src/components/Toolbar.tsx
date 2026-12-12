import React from "react";
import {
  Braces,
  Columns2,
  Eye,
  FileCode2,
  FilePlus2,
  FolderOpen,
  Minimize2,
  Moon,
  Save,
  SaveAll,
  Search,
  Settings,
  Sun,
  Table2,
  WrapText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import notawaLogo from "@/assets/notawa-logo.png";
import { cn } from "@/lib/utils";
import type { FileType, ThemePreference, ViewMode } from "@/types/editor";

interface ToolbarProps {
  fileType: FileType;
  viewMode: ViewMode;
  isDirty: boolean;
  wordWrap: boolean;
  theme: ThemePreference;
  isDarkResolved: boolean;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onFormatJson: (pretty: boolean) => void;
  onFindReplace: () => void;
  onToggleWordWrap: () => void;
  onCycleTheme: () => void;
  onOpenSettings: () => void;
}

const THEME_LABEL: Record<ThemePreference, string> = {
  dark: "Pitch Black",
  light: "Light",
  system: "System",
};

export const Toolbar: React.FC<ToolbarProps> = ({
  fileType,
  viewMode,
  isDirty,
  wordWrap,
  theme,
  isDarkResolved,
  onNew,
  onOpen,
  onSave,
  onSaveAs,
  onChangeViewMode,
  onFormatJson,
  onFindReplace,
  onToggleWordWrap,
  onCycleTheme,
  onOpenSettings,
}) => {
  return (
    <header className="flex h-10 items-center justify-between gap-4 border-b border-border bg-[var(--chrome)] px-3 select-none">
      {/* Leading: Brand mark + file actions */}
      <div className="flex items-center gap-4 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <img
            src={notawaLogo}
            alt="Notawa"
            className="h-5 w-5 shrink-0 object-contain"
            draggable={false}
          />
          <span className="hidden sm:inline text-xs font-semibold tracking-tight text-foreground">
            Notawa
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="sm" onClick={onNew} aria-label="New file">
                <FilePlus2 className="h-3.5 w-3.5" />
                <span className="hidden md:inline">New</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>New file (Ctrl+N)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="sm" onClick={onOpen} aria-label="Open file">
                <FolderOpen className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Open</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Open file (Ctrl+O)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={isDirty ? "secondary" : "ghost"}
                size="sm"
                onClick={onSave}
                aria-label="Save file"
              >
                <Save className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Save</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Save (Ctrl+S)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="sm" onClick={onSaveAs} aria-label="Save file as">
                <SaveAll className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Save as</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Save as (Ctrl+Shift+S)</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Center: Context-aware view mode & format controls */}
      <div className="flex items-center gap-3">
        {fileType === "markdown" && (
          <div
            role="group"
            aria-label="Markdown view mode"
            className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5"
          >
            <ViewSegment
              active={viewMode === "text"}
              onClick={() => onChangeViewMode("text")}
              icon={<FileCode2 className="h-3.5 w-3.5" />}
              label="Raw text"
            />
            <ViewSegment
              active={viewMode === "split"}
              onClick={() => onChangeViewMode("split")}
              icon={<Columns2 className="h-3.5 w-3.5" />}
              label="Split"
            />
            <ViewSegment
              active={viewMode === "preview"}
              onClick={() => onChangeViewMode("preview")}
              icon={<Eye className="h-3.5 w-3.5" />}
              label="Preview"
            />
          </div>
        )}

        {(fileType === "csv" || fileType === "json") && (
          <div className="flex items-center gap-2.5">
            <div
              role="group"
              aria-label="Structured data view mode"
              className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5"
            >
              <ViewSegment
                active={viewMode === "text"}
                onClick={() => onChangeViewMode("text")}
                icon={<FileCode2 className="h-3.5 w-3.5" />}
                label="Text view"
              />
              <ViewSegment
                active={viewMode === "table"}
                onClick={() => onChangeViewMode("table")}
                icon={<Table2 className="h-3.5 w-3.5" />}
                label="Table view"
              />
            </div>

            {fileType === "json" && viewMode === "text" && (
              <div className="flex items-center gap-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="outline" size="xs" onClick={() => onFormatJson(true)}>
                      <Braces className="h-3 w-3" />
                      Pretty
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Pretty-print JSON (Ctrl+Shift+F)</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="xs" onClick={() => onFormatJson(false)}>
                      <Minimize2 className="h-3 w-3" />
                      Minify
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Minify JSON</TooltipContent>
                </Tooltip>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Trailing: Editor utilities, theme, settings */}
      <div className="flex items-center gap-3">
        {viewMode !== "preview" && viewMode !== "table" && (
          <div className="flex items-center gap-0.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onFindReplace}
                  aria-label="Find and replace"
                >
                  <Search className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Find and replace (Ctrl+F / Ctrl+H)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant={wordWrap ? "secondary" : "ghost"}
                  size="icon"
                  onClick={onToggleWordWrap}
                  aria-label="Toggle word wrap"
                  aria-pressed={wordWrap}
                >
                  <WrapText className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Word wrap: {wordWrap ? "On" : "Off"}</TooltipContent>
            </Tooltip>
          </div>
        )}

        <div className="flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={onCycleTheme}
                aria-label={`Theme: ${THEME_LABEL[theme]}`}
              >
                {isDarkResolved ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>Theme: {THEME_LABEL[theme]}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={onOpenSettings}
                aria-label="Open settings"
              >
                <Settings className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Settings (Ctrl+,)</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </header>
  );
};

interface ViewSegmentProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}

const ViewSegment: React.FC<ViewSegmentProps> = ({ active, onClick, icon, label }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={cn(
      "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
      active
        ? "bg-secondary text-foreground"
        : "text-muted-foreground hover:text-foreground"
    )}
  >
    {icon}
    <span>{label}</span>
  </button>
);
