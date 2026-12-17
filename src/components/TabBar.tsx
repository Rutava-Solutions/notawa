import React, { useRef, useState } from "react";
import {
  AlertCircle,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Plus,
  StickyNote,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { FileType, TabDocument } from "@/types/editor";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface TabBarProps {
  tabs: TabDocument[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
  onReorderTabs: (fromId: string, toId: string, position: "before" | "after") => void;
}

function FileTypeIcon({ fileType, active }: { fileType: FileType; active: boolean }) {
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

export const TabBar: React.FC<TabBarProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
  onReorderTabs,
}) => {
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{ tabId: string; position: "before" | "after" } | null>(
    null
  );
  const tabRefs = useRef<Array<HTMLDivElement | null>>([]);

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number, tabId: string) => {
    if (e.altKey && e.shiftKey && e.key === "ArrowRight") {
      e.preventDefault();
      if (idx < tabs.length - 1) {
        onReorderTabs(tabId, tabs[idx + 1].id, "after");
        requestAnimationFrame(() => tabRefs.current[idx + 1]?.focus());
      }
      return;
    }
    if (e.altKey && e.shiftKey && e.key === "ArrowLeft") {
      e.preventDefault();
      if (idx > 0) {
        onReorderTabs(tabId, tabs[idx - 1].id, "before");
        requestAnimationFrame(() => tabRefs.current[idx - 1]?.focus());
      }
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const nextIdx = (idx + 1) % tabs.length;
      onSelectTab(tabs[nextIdx].id);
      tabRefs.current[nextIdx]?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prevIdx = (idx - 1 + tabs.length) % tabs.length;
      onSelectTab(tabs[prevIdx].id);
      tabRefs.current[prevIdx]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      onSelectTab(tabs[0].id);
      tabRefs.current[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      const last = tabs.length - 1;
      onSelectTab(tabs[last].id);
      tabRefs.current[last]?.focus();
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelectTab(tabId);
    }
  };

  return (
    <div
      role="tablist"
      aria-label="Open files"
      className="notawa-panel-enter flex h-10 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-[var(--chrome)] px-2.5 select-none"
    >
      {tabs.map((tab, idx) => {
        const isActive = tab.id === activeTabId;
        const isDragged = draggedTabId === tab.id;
        const dropPos = dropHint?.tabId === tab.id ? dropHint.position : null;
        const canDrag = tabs.length > 1;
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
              const position = e.clientX >= rect.left + rect.width / 2 ? "after" : "before";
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
              const fromId = draggedTabId || e.dataTransfer.getData("text/x-notawa-tab");
              const rect = e.currentTarget.getBoundingClientRect();
              const position = e.clientX >= rect.left + rect.width / 2 ? "after" : "before";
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
              "notawa-row-enter group relative flex h-7.5 max-w-[210px] min-w-[116px] shrink-0 items-center gap-2 rounded-lg border px-2.5 text-xs transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
              isActive
                ? "border-border bg-background text-foreground shadow-2xs font-medium"
                : "border-transparent text-muted-foreground hover:bg-secondary/75 hover:text-foreground",
              isDragged && "opacity-45 scale-[0.98]",
              dropPos === "before" && "border-l-2 border-l-primary",
              dropPos === "after" && "border-r-2 border-r-primary"
            )}
          >
            <FileTypeIcon fileType={tab.fileType} active={isActive} />
            <span className="min-w-0 flex-1 truncate">{tab.title}</span>

            {tab.missingOnDisk && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <AlertCircle className="h-3 w-3 shrink-0 text-amber-500" />
                </TooltipTrigger>
                <TooltipContent>Original file missing on disk (recovered draft)</TooltipContent>
              </Tooltip>
            )}

            <div className="flex h-5 w-5 shrink-0 items-center justify-center">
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
                  "inline-flex h-5 w-5 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer",
                  tab.isDirty
                    ? "hidden group-hover:inline-flex"
                    : isActive
                      ? "opacity-65 hover:opacity-100"
                      : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                )}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        );
      })}

      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={onNewTab}
            aria-label="New untitled file"
            className="ml-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-transparent text-muted-foreground hover:border-border/80 hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent>New page (Ctrl+N)</TooltipContent>
      </Tooltip>
    </div>
  );
};
