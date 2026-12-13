import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, PanelLeftClose, PanelLeftOpen, Square, X } from "lucide-react";
import notawaLogo from "@/assets/notawa-logo.png";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isTauriRuntime } from "@/lib/tauri";
import { cn } from "@/lib/utils";

interface TitleBarProps {
  activeTitle: string;
  activePath: string | null;
  isDirty: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  activeTitle,
  activePath,
  isDirty,
  sidebarOpen,
  onToggleSidebar,
}) => {
  const [isMaximized, setIsMaximized] = useState(false);
  const inTauri = isTauriRuntime();

  useEffect(() => {
    if (!inTauri) return;
    const win = getCurrentWindow();
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    win
      .isMaximized()
      .then((max) => {
        if (!cancelled) setIsMaximized(max);
      })
      .catch(() => {});

    win
      .onResized(async () => {
        try {
          const max = await win.isMaximized();
          if (!cancelled) setIsMaximized(max);
        } catch {
          // ignore
        }
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [inTauri]);

  const handleDragMouseDown = (e: React.MouseEvent<HTMLElement>) => {
    if (!inTauri || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input, select")) return;
    if (e.detail === 2) {
      getCurrentWindow().toggleMaximize().catch(() => {});
    } else {
      getCurrentWindow().startDragging().catch(() => {});
    }
  };

  return (
    <div
      data-tauri-drag-region
      onMouseDown={handleDragMouseDown}
      className="flex h-[38px] shrink-0 items-center justify-between border-b border-border bg-[var(--chrome)] pl-2.5 pr-0 select-none"
    >
      {/* Left: Branded Notawa mark + Notion sidebar toggle */}
      <div className="flex items-center gap-2 min-w-0">
        <div
          data-tauri-drag-region
          className="flex items-center gap-2 pr-1"
        >
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-primary/30 bg-background/80 shadow-xs">
            <img
              src={notawaLogo}
              alt="Notawa logo"
              className="h-4 w-4 object-contain pointer-events-none"
              draggable={false}
            />
          </div>
          <span className="text-[12.5px] font-semibold tracking-tight text-foreground">
            Notawa
          </span>
          <span className="hidden sm:inline-flex items-center rounded border border-border bg-card/80 px-1.5 py-px text-[10px] font-medium text-muted-foreground">
            Editor
          </span>
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label={sidebarOpen ? "Collapse left sidebar" : "Expand left sidebar"}
              aria-expanded={sidebarOpen}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-3.5 w-3.5" />
              ) : (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent>
            {sidebarOpen ? "Hide sidebar (Ctrl+B)" : "Show sidebar (Ctrl+B)"}
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Center: Draggable window caption showing active document */}
      <div
        data-tauri-drag-region
        className="hidden sm:flex items-center justify-center gap-1.5 px-4 min-w-0 max-w-[46vw]"
        title={activePath ?? activeTitle}
      >
        {isDirty && (
          <span
            aria-label="Unsaved changes"
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
          />
        )}
        <span
          data-tauri-drag-region
          className="truncate text-xs font-medium text-foreground/85"
        >
          {activeTitle}
        </span>
        {activePath && (
          <span
            data-tauri-drag-region
            className="hidden lg:inline truncate text-[11px] text-muted-foreground"
          >
            — {activePath}
          </span>
        )}
      </div>

      {/* Right: Windows-style window controls */}
      <div className="flex h-full items-stretch shrink-0">
        <button
          type="button"
          aria-label="Minimize window"
          title={inTauri ? "Minimize" : "Window controls active in desktop app"}
          onClick={() => {
            if (inTauri) getCurrentWindow().minimize().catch(() => {});
          }}
          className={cn(
            "inline-flex w-11 items-center justify-center text-muted-foreground transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            inTauri
              ? "hover:bg-secondary hover:text-foreground cursor-pointer"
              : "opacity-45 cursor-default"
          )}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label={isMaximized ? "Restore window" : "Maximize window"}
          title={
            inTauri
              ? isMaximized
                ? "Restore"
                : "Maximize"
              : "Window controls active in desktop app"
          }
          onClick={() => {
            if (inTauri) getCurrentWindow().toggleMaximize().catch(() => {});
          }}
          className={cn(
            "inline-flex w-11 items-center justify-center text-muted-foreground transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            inTauri
              ? "hover:bg-secondary hover:text-foreground cursor-pointer"
              : "opacity-45 cursor-default"
          )}
        >
          {isMaximized ? (
            <Copy className="h-3 w-3 rotate-90" />
          ) : (
            <Square className="h-3 w-3" />
          )}
        </button>

        <button
          type="button"
          aria-label="Close window"
          title={inTauri ? "Close" : "Window controls active in desktop app"}
          onClick={() => {
            if (inTauri) getCurrentWindow().close().catch(() => {});
          }}
          className={cn(
            "inline-flex w-11 items-center justify-center text-muted-foreground transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            inTauri
              ? "hover:bg-[#e81123] hover:text-white cursor-pointer"
              : "opacity-45 cursor-default"
          )}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
