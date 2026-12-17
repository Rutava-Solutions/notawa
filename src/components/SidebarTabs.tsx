import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  FileCode2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Moon,
  Plus,
  Search,
  Settings,
  StickyNote,
  Sun,
  X,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { FileType, TabDocument, ThemePreference } from "@/types/editor";

interface SidebarTabsProps {
  tabs: TabDocument[];
  activeTabId: string;
  width: number;
  onWidthChange: (nextWidth: number) => void;
  theme: ThemePreference;
  isDarkResolved: boolean;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
  onNewNoteTab?: () => void;
  onOpenFiles: () => void;
  onCycleTheme: () => void;
  onReorderTabs: (fromId: string, toId: string, position: "before" | "after") => void;
  onOpenSettings: () => void;
}

const THEME_LABEL: Record<ThemePreference, string> = {
  dark: "Dark",
  obsidian: "Obsidian",
  monokai: "Monokai",
  light: "Light",
  system: "System",
};

function SidebarFileIcon({ fileType, active }: { fileType: FileType; active: boolean }) {
  const cls = cn(
    "h-3.5 w-3.5 shrink-0 transition-colors",
    active ? "text-primary" : "text-muted-foreground"
  );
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

function parentFolderHint(filePath: string | null): string | null {
  if (!filePath) return null;
  const normalized = filePath.replace(/\\/g, "/");
  const parts = normalized.split("/");
  if (parts.length < 2) return null;
  return parts[parts.length - 2] || null;
}

export const SidebarTabs: React.FC<SidebarTabsProps> = ({
  tabs,
  activeTabId,
  width,
  onWidthChange,
  theme,
  isDarkResolved,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onNewNoteTab,
  onOpenFiles,
  onCycleTheme,
  onReorderTabs,
  onOpenSettings,
}) => {
  const [filterQuery, setFilterQuery] = useState("");
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{ tabId: string; position: "before" | "after" } | null>(
    null
  );
  const tabRefs = useRef<Array<HTMLDivElement | null>>([]);
  const isResizingRef = useRef(false);

  const visibleTabs = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return tabs;
    return tabs.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.filePath && t.filePath.toLowerCase().includes(q))
    );
  }, [tabs, filterQuery]);

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number, tabId: string) => {
    if (visibleTabs.length === 0) return;
    if (e.altKey && e.shiftKey && e.key === "ArrowDown" && !filterQuery.trim()) {
      e.preventDefault();
      if (idx < visibleTabs.length - 1) {
        onReorderTabs(tabId, visibleTabs[idx + 1].id, "after");
        requestAnimationFrame(() => tabRefs.current[idx + 1]?.focus());
      }
      return;
    }
    if (e.altKey && e.shiftKey && e.key === "ArrowUp" && !filterQuery.trim()) {
      e.preventDefault();
      if (idx > 0) {
        onReorderTabs(tabId, visibleTabs[idx - 1].id, "before");
        requestAnimationFrame(() => tabRefs.current[idx - 1]?.focus());
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const nextIdx = (idx + 1) % visibleTabs.length;
      onSelectTab(visibleTabs[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prevIdx = (idx - 1 + visibleTabs.length) % visibleTabs.length;
      onSelectTab(visibleTabs[prevIdx].id);
      tabRefs.current[prevIdx]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      onSelectTab(visibleTabs[0].id);
      tabRefs.current[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const last = visibleTabs.length - 1;
      onSelectTab(visibleTabs[last].id);
      tabRefs.current[last]?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelectTab(tabId);
    }
  };

  const handleStartResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    isResizingRef.current = true;
    const startX = e.clientX;
    const startWidth = width;

    const onMouseMove = (moveEvt: MouseEvent) => {
      if (!isResizingRef.current) return;
      const next = Math.max(196, Math.min(380, startWidth + (moveEvt.clientX - startX)));
      onWidthChange(next);
    };

    const onMouseUp = () => {
      isResizingRef.current = false;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  return (
    <aside
      aria-label="Open files sidebar"
      style={{ width }}
      className="notawa-sidebar-enter relative flex h-full shrink-0 flex-col border-r border-border bg-[var(--chrome)] select-none"
    >
      {/* Workspace Quick Actions (Notion-style) */}
      <div className="px-2.5 pt-3 pb-2 space-y-2">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onNewTab}
            className="flex h-8 items-center justify-center gap-1.5 rounded-md border border-border bg-card/80 px-2 text-xs font-medium text-foreground transition-colors hover:bg-secondary cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
          >
            <FilePlus2 className="h-3.5 w-3.5 text-primary" />
            <span>New file</span>
          </button>

          <button
            type="button"
            onClick={onOpenFiles}
            className="flex h-8 items-center justify-center gap-1.5 rounded-md border border-border bg-card/80 px-2 text-xs font-medium text-foreground transition-colors hover:bg-secondary cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
          >
            <FolderOpen className="h-3.5 w-3.5 text-muted-foreground" />
            <span>Open</span>
          </button>
        </div>

        {/* Search / filter open tabs */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3 w-3 text-muted-foreground" />
          <input
            type="search"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Filter open tabs..."
            aria-label="Filter open tabs"
            className="h-7 w-full rounded-md border border-border/80 bg-background/60 pl-7 pr-6 text-[11.5px] text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
          />
          {filterQuery && (
            <button
              type="button"
              aria-label="Clear filter"
              onClick={() => setFilterQuery("")}
              className="absolute right-1.5 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Section Heading */}
      <div className="flex items-center justify-between px-3 py-1">
        <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
          Open tabs ({tabs.length})
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onNewTab}
              aria-label="New tab"
              className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">New tab (Ctrl+N)</TooltipContent>
        </Tooltip>
      </div>

      {/* Vertical Open Tabs List */}
      <div
        role="tablist"
        aria-orientation="vertical"
        aria-label="Open files"
        className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5"
      >
        {visibleTabs.map((tab, idx) => {
          const isActive = tab.id === activeTabId;
          const folder = parentFolderHint(tab.filePath);
          const isDragged = draggedTabId === tab.id;
          const dropPos = dropHint?.tabId === tab.id ? dropHint.position : null;
          const canDrag = !filterQuery.trim() && tabs.length > 1;
          return (
            <div
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              role="tab"
              aria-selected={isActive}
              aria-label={`${tab.title}${tab.isDirty ? " (unsaved)" : ""}`}
              tabIndex={isActive ? 0 : -1}
              draggable={canDrag}
              onDragStart={(e) => {
                if (!canDrag) {
                  e.preventDefault();
                  return;
                }
                setDraggedTabId(tab.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/x-notawa-tab", tab.id);
                e.dataTransfer.setData("text/plain", tab.id);
              }}
              onDragOver={(e) => {
                if (!draggedTabId || draggedTabId === tab.id || !canDrag) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                const rect = e.currentTarget.getBoundingClientRect();
                const position = e.clientY >= rect.top + rect.height / 2 ? "after" : "before";
                setDropHint((prev) =>
                  prev?.tabId === tab.id && prev.position === position
                    ? prev
                    : { tabId: tab.id, position }
                );
              }}
              onDragLeave={() => {
                setDropHint((prev) => (prev?.tabId === tab.id ? null : prev));
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const fromId =
                  draggedTabId || e.dataTransfer.getData("text/x-notawa-tab");
                const rect = e.currentTarget.getBoundingClientRect();
                const position = e.clientY >= rect.top + rect.height / 2 ? "after" : "before";
                if (fromId && fromId !== tab.id) {
                  onReorderTabs(fromId, tab.id, position);
                }
                setDraggedTabId(null);
                setDropHint(null);
              }}
              onDragEnd={() => {
                setDraggedTabId(null);
                setDropHint(null);
              }}
              onClick={() => onSelectTab(tab.id)}
              onMouseDown={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              onKeyDown={(e) => handleTabKeyDown(e, idx, tab.id)}
              title={tab.filePath ?? tab.title}
              className={cn(
                "notawa-row-enter group relative flex min-h-[34px] items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                isActive
                  ? "border-border/80 bg-background text-foreground font-medium shadow-2xs"
                  : "border-transparent text-muted-foreground hover:bg-secondary/65 hover:text-foreground",
                isDragged && "opacity-45 scale-[0.98]",
                dropPos === "before" && "border-t-2 border-t-primary",
                dropPos === "after" && "border-b-2 border-b-primary"
              )}
            >
              <SidebarFileIcon fileType={tab.fileType} active={isActive} />

              <div className="min-w-0 flex-1">
                <div className="truncate leading-tight">{tab.title}</div>
                {folder && (
                  <div className="truncate text-[10px] text-muted-foreground/75 leading-tight mt-0.5">
                    {folder}
                  </div>
                )}
              </div>

              {tab.missingOnDisk && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <AlertCircle className="h-3 w-3 shrink-0 text-amber-500" />
                  </TooltipTrigger>
                  <TooltipContent>Original file missing on disk (recovered draft)</TooltipContent>
                </Tooltip>
              )}

              <div className="ml-auto flex items-center shrink-0">
                {tab.isDirty && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-primary group-hover:hidden"
                  />
                )}
                <button
                  type="button"
                  aria-label={`Close ${tab.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className={cn(
                    "inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer",
                    tab.isDirty
                      ? "hidden group-hover:inline-flex group-focus-within:inline-flex"
                      : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  )}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          );
        })}

        {visibleTabs.length === 0 && (
          <p className="px-2 py-4 text-center text-[11px] text-muted-foreground">
            No matching tabs.
          </p>
        )}

        <div className="mt-1 flex items-center gap-1">
          <button
            type="button"
            onClick={onNewTab}
            className="flex h-8 flex-1 items-center gap-2 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-secondary/50 hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add a page</span>
          </button>
          {onNewNoteTab && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onNewNoteTab}
                  aria-label="New .note document"
                  className="flex h-8 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-secondary/50 hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <StickyNote className="h-3.5 w-3.5 text-primary" />
                  <span>.note</span>
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">New rich note with text &amp; images (Ctrl+Shift+N)</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Notion-style Sidebar Footer */}
      <div className="border-t border-border p-2 space-y-0.5 text-xs">
        <button
          type="button"
          onClick={onCycleTheme}
          className="flex h-7.5 w-full items-center justify-between rounded-md px-2 text-muted-foreground transition-colors hover:bg-secondary/65 hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="flex items-center gap-2">
            {isDarkResolved ? (
              <Moon className="h-3.5 w-3.5 text-primary" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-primary" />
            )}
            <span>Theme</span>
          </span>
          <span className="text-[11px] font-medium text-foreground/80">{THEME_LABEL[theme]}</span>
        </button>

        <button
          type="button"
          aria-label="Open settings"
          onClick={onOpenSettings}
          className="flex h-7.5 w-full items-center justify-between rounded-md px-2 text-muted-foreground transition-colors hover:bg-secondary/65 hover:text-foreground cursor-pointer focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="flex items-center gap-2">
            <Settings className="h-3.5 w-3.5" />
            <span>Settings</span>
          </span>
          <kbd className="rounded border border-border bg-card px-1 text-[10px] text-muted-foreground">
            Ctrl+,
          </kbd>
        </button>
      </div>

      {/* Resize drag handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize left sidebar"
        onMouseDown={handleStartResize}
        className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/50 active:bg-primary transition-colors"
      />
    </aside>
  );
};
