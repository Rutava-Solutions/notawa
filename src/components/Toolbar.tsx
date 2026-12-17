import React from "react";
import {
  Braces,
  ChevronRight,
  Columns2,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Minimize2,
  Moon,
  PanelLeftOpen,
  Save,
  SaveAll,
  Search,
  Settings,
  StickyNote,
  Sun,
  Table2,
  WrapText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { FileType, NavLayout, ViewMode } from "@/types/editor";

interface ToolbarProps {
  activeTitle: string;
  fileType: FileType;
  viewMode: ViewMode;
  isDirty: boolean;
  wordWrap: boolean;
  navLayout: NavLayout;
  sidebarOpen: boolean;
  isDarkResolved: boolean;
  onToggleSidebar: () => void;
  onOpenFiles: () => void;
  onCycleTheme: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onFormatJson: (pretty: boolean) => void;
  onFindReplace: () => void;
  onToggleWordWrap: () => void;
  onOpenSettings: () => void;
}

function DocBreadcrumbIcon({ fileType }: { fileType: FileType }) {
  const cls = "h-3.5 w-3.5 shrink-0 text-primary";
  switch (fileType) {
    case "csv":
    case "excel":
      return <FileSpreadsheet className={cls} />;
    case "json":
    case "html":
      return <FileCode2 className={cls} />;
    case "svg":
      return <ImageIcon className={cls} />;
    case "note":
      return <StickyNote className={cls} />;
    default:
      return <FileText className={cls} />;
  }
}

export const Toolbar: React.FC<ToolbarProps> = ({
  activeTitle,
  fileType,
  viewMode,
  isDirty,
  wordWrap,
  navLayout,
  sidebarOpen,
  isDarkResolved,
  onToggleSidebar,
  onOpenFiles,
  onCycleTheme,
  onSave,
  onSaveAs,
  onChangeViewMode,
  onFormatJson,
  onFindReplace,
  onToggleWordWrap,
  onOpenSettings,
}) => {
  const showQuickToolbarActions = navLayout === "tabs" || !sidebarOpen;
  return (
    <header className="flex h-10 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-3 sm:px-4 select-none">
      {/* Leading: Breadcrumb in sidebar mode, compact workspace controls in top-tabs mode */}
      <div className="flex items-center gap-2 min-w-0">
        {navLayout === "sidebar" && !sidebarOpen && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={onToggleSidebar}
                aria-label="Expand left sidebar"
              >
                <PanelLeftOpen className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Show open tabs sidebar (Ctrl+B)</TooltipContent>
          </Tooltip>
        )}

        {showQuickToolbarActions && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="xs"
                onClick={onOpenFiles}
                aria-label="Open file"
                className="gap-1.5 px-2.5"
              >
                <FolderOpen className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="hidden sm:inline">Open</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Open file (Ctrl+O)</TooltipContent>
          </Tooltip>
        )}

        {navLayout === "sidebar" ? (
          <nav
            aria-label="Document breadcrumb"
            className="flex items-center gap-1.5 min-w-0 text-xs"
          >
            <span className="hidden md:inline text-muted-foreground">Workspace</span>
            <ChevronRight className="hidden md:inline h-3 w-3 shrink-0 text-muted-foreground/60" />
            <div className="flex items-center gap-1.5 min-w-0 rounded-md px-1.5 py-0.5 hover:bg-secondary/50 transition-colors">
              <DocBreadcrumbIcon fileType={fileType} />
              <span className="truncate font-medium text-foreground max-w-[32vw] sm:max-w-[260px]">
                {activeTitle}
              </span>
            </div>
            {isDirty ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10.5px] font-medium text-primary shrink-0">
                Edited
              </span>
            ) : (
              <span className="hidden sm:inline text-[11px] text-muted-foreground/70 shrink-0">
                Saved
              </span>
            )}
          </nav>
        ) : (
          <div className="flex items-center gap-2 min-w-0 text-xs">
            {isDirty ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-medium text-primary shrink-0">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-primary" />
                Edited
              </span>
            ) : (
              <span className="hidden sm:inline text-[11px] text-muted-foreground/75 shrink-0">
                Saved
              </span>
            )}
          </div>
        )}
      </div>

      {/* Trailing: View modes + Save & Editor utilities */}
      <div className="flex items-center gap-2 shrink-0">
        {(fileType === "markdown" ||
          fileType === "note" ||
          fileType === "docx" ||
          fileType === "svg" ||
          fileType === "html") && (
          <div
            role="group"
            aria-label="Document view mode"
            className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5"
          >
            <ViewSegment
              active={viewMode === "text"}
              onClick={() => onChangeViewMode("text")}
              icon={<FileCode2 className="h-3.5 w-3.5" />}
              label={
                fileType === "svg"
                  ? "XML code"
                  : fileType === "html"
                    ? "HTML code"
                    : "Raw text"
              }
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
              label={fileType === "svg" ? "Viewer" : fileType === "note" ? "Note" : "Preview"}
            />
          </div>
        )}

        {(fileType === "csv" || fileType === "json" || fileType === "excel") && (
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Structured data view mode"
              className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5"
            >
              <ViewSegment
                active={viewMode === "text"}
                onClick={() => onChangeViewMode("text")}
                icon={<FileCode2 className="h-3.5 w-3.5" />}
                label={fileType === "excel" ? "Workbook JSON" : "Text view"}
              />
              <ViewSegment
                active={viewMode === "table"}
                onClick={() => onChangeViewMode("table")}
                icon={<Table2 className="h-3.5 w-3.5" />}
                label="Table view"
              />
            </div>

            {fileType === "json" && viewMode === "text" && (
              <div className="hidden sm:flex items-center gap-1">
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

        <div className="flex items-center gap-0.5 border-l border-border pl-2">
          {viewMode !== "preview" && viewMode !== "table" && (
            <>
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
            </>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant={isDirty ? "secondary" : "ghost"}
                size="sm"
                onClick={onSave}
                aria-label="Save file"
              >
                <Save className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Save</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Save (Ctrl+S)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={onSaveAs} aria-label="Save file as">
                <SaveAll className="h-3.5 w-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Save as (Ctrl+Shift+S)</TooltipContent>
          </Tooltip>

          {showQuickToolbarActions && (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={onCycleTheme}
                    aria-label="Cycle theme"
                  >
                    {isDarkResolved ? (
                      <Moon className="h-3.5 w-3.5 text-primary" />
                    ) : (
                      <Sun className="h-3.5 w-3.5 text-primary" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Cycle workspace theme</TooltipContent>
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
            </>
          )}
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
      active ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
    )}
  >
    {icon}
    <span>{label}</span>
  </button>
);
