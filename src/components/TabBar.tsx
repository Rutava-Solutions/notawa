import React, { useRef } from "react";
import {
  AlertCircle,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Plus,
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
}

function FileTypeIcon({ fileType, active }: { fileType: FileType; active: boolean }) {
  const cls = cn(
    "h-3.5 w-3.5 shrink-0",
    active ? "text-primary" : "text-muted-foreground"
  );
  switch (fileType) {
    case "csv":
    case "excel":
      return <FileSpreadsheet className={cls} />;
    case "json":
      return <FileCode2 className={cls} />;
    case "svg":
      return <ImageIcon className={cls} />;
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
}) => {
  const tabRefs = useRef<Array<HTMLDivElement | null>>([]);

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number, tabId: string) => {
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
      className="flex h-9 items-end gap-1 overflow-x-auto border-b border-border bg-[var(--chrome)] px-2 pt-1 select-none"
    >
      {tabs.map((tab, idx) => {
        const isActive = tab.id === activeTabId;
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
              "group relative flex h-8 max-w-[210px] min-w-[110px] shrink-0 items-center gap-1.5 rounded-t-md px-2.5 text-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
              isActive
                ? "bg-background text-foreground border-x border-t border-border -mb-px pb-px"
                : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground border border-transparent"
            )}
          >
            <FileTypeIcon fileType={tab.fileType} active={isActive} />
            <span className="truncate font-medium">{tab.title}</span>

            {tab.missingOnDisk && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <AlertCircle className="h-3 w-3 shrink-0 text-amber-500" />
                </TooltipTrigger>
                <TooltipContent>Original file missing on disk (recovered draft)</TooltipContent>
              </Tooltip>
            )}

            <div className="ml-auto flex items-center pl-1">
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
                  tab.isDirty ? "hidden group-hover:inline-flex" : "opacity-55 group-hover:opacity-100"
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
            className="mb-1 ml-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent>New file (Ctrl+N)</TooltipContent>
      </Tooltip>
    </div>
  );
};
