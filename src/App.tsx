import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast, Toaster } from "sonner";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TabBar } from "@/components/TabBar";
import { Toolbar } from "@/components/Toolbar";
import { StatusBar } from "@/components/StatusBar";
import { CodeEditor, type CodeEditorHandle } from "@/components/CodeEditor";
import { MarkdownPreview, type MarkdownPreviewHandle } from "@/components/MarkdownPreview";
import { DataTableView } from "@/components/DataTableView";
import { SettingsDialog } from "@/components/SettingsDialog";
import { ConfirmCloseDialog } from "@/components/ConfirmCloseDialog";
import {
  defaultViewModeForType,
  deleteDraft,
  formatJsonText,
  getLaunchFiles,
  isTauriRuntime,
  openFilesDialog,
  parseTableData,
  readFileFast,
  restoreSession,
  saveDraft,
  saveFileDialog,
  saveSession,
  serializeTableData,
  writeFileFast,
} from "@/lib/tauri";
import { generateId } from "@/lib/utils";
import type {
  FileType,
  JsonPathStep,
  PersistedSession,
  TabDocument,
  TableDataResult,
  ThemePreference,
  ViewMode,
} from "@/types/editor";

function makeUntitledTab(index: number): TabDocument {
  return {
    id: generateId(),
    filePath: null,
    title: `Untitled-${index}`,
    content: "",
    savedContent: "",
    isDirty: false,
    fileType: "text",
    viewMode: "text",
    sizeBytes: 0,
    cursorLine: 1,
    cursorCol: 1,
    scrollTop: 0,
    missingOnDisk: false,
  };
}

function suppressTransitionsDuringThemeSwitch(apply: () => void) {
  const style = document.createElement("style");
  style.textContent = "*,*::before,*::after{transition:none !important}";
  document.head.appendChild(style);
  apply();
  // Force reflow so the instant swap paints without smearing.
  void document.documentElement.offsetHeight;
  requestAnimationFrame(() => {
    style.remove();
  });
}

export function App() {
  const [tabs, setTabs] = useState<TabDocument[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>("");
  const [confirmOnClose, setConfirmOnClose] = useState<boolean>(false);
  const [wordWrap, setWordWrap] = useState<boolean>(true);
  const [theme, setTheme] = useState<ThemePreference>("dark");
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );
  const [isReady, setIsReady] = useState<boolean>(false);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);

  // Table state for active CSV/JSON tab when in table view
  const [tableData, setTableData] = useState<TableDataResult | null>(null);
  const [isParsingTable, setIsParsingTable] = useState<boolean>(false);
  const [jsonPath, setJsonPath] = useState<JsonPathStep[]>([]);

  // Optional close confirmation state (only used when confirmOnClose === true)
  const [pendingCloseTabId, setPendingCloseTabId] = useState<string | null>(null);
  const [pendingWindowClose, setPendingWindowClose] = useState<boolean>(false);

  const editorRef = useRef<CodeEditorHandle | null>(null);
  const previewRef = useRef<MarkdownPreviewHandle | null>(null);
  const untitledCounterRef = useRef<number>(1);
  const draftTimersRef = useRef<Map<string, number>>(new Map());
  const tabsRef = useRef<TabDocument[]>([]);
  const activeTabIdRef = useRef<string>("");
  const confirmOnCloseRef = useRef<boolean>(false);
  const themeRef = useRef<ThemePreference>("dark");
  const browserFileInputRef = useRef<HTMLInputElement | null>(null);

  tabsRef.current = tabs;
  activeTabIdRef.current = activeTabId;
  confirmOnCloseRef.current = confirmOnClose;
  themeRef.current = theme;

  const isDarkResolved = theme === "dark" || (theme === "system" && systemDark);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null,
    [tabs, activeTabId]
  );

  // Watch OS color scheme
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  // Apply .dark class cleanly without transition smear
  useEffect(() => {
    const root = document.documentElement;
    const currentlyDark = root.classList.contains("dark");
    if (currentlyDark !== isDarkResolved) {
      suppressTransitionsDuringThemeSwitch(() => {
        root.classList.toggle("dark", isDarkResolved);
      });
    }
  }, [isDarkResolved]);

  // Helper to build persisted session snapshot
  const buildSessionPayload = useCallback(
    (
      nextTabs = tabsRef.current,
      nextActiveId = activeTabIdRef.current,
      nextConfirm = confirmOnCloseRef.current,
      nextTheme = themeRef.current
    ): PersistedSession => ({
      activeTabId: nextActiveId || null,
      confirmOnClose: nextConfirm,
      theme: nextTheme,
      tabs: nextTabs.map((t) => ({
        id: t.id,
        filePath: t.filePath,
        title: t.title,
        isDirty: t.isDirty,
        fileType: t.fileType,
        viewMode: t.viewMode,
        cursorLine: t.cursorLine,
        cursorCol: t.cursorCol,
        scrollTop: t.scrollTop,
        missingOnDisk: t.missingOnDisk,
      })),
    }),
    []
  );

  // Flush all dirty/untitled drafts + session metadata immediately
  const flushRecoveryState = useCallback(async () => {
    for (const timer of draftTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    draftTimersRef.current.clear();

    const currentTabs = tabsRef.current;
    await Promise.all(
      currentTabs.map((t) =>
        t.isDirty || t.filePath === null
          ? saveDraft(t.id, t.content).catch(() => {})
          : deleteDraft(t.id).catch(() => {})
      )
    );
    await saveSession(buildSessionPayload()).catch(() => {});
  }, [buildSessionPayload]);

  // Open file paths via Rust background reader
  const openPaths = useCallback(async (paths: string[]) => {
    for (const filePath of paths) {
      const existing = tabsRef.current.find((t) => t.filePath === filePath);
      if (existing) {
        setActiveTabId(existing.id);
        continue;
      }
      try {
        const payload = await readFileFast(filePath);
        const newTab: TabDocument = {
          id: generateId(),
          filePath: payload.path,
          title: payload.name,
          content: payload.content,
          savedContent: payload.content,
          isDirty: false,
          fileType: payload.fileType,
          viewMode: defaultViewModeForType(payload.fileType),
          sizeBytes: payload.sizeBytes,
          cursorLine: 1,
          cursorCol: 1,
          scrollTop: 0,
          missingOnDisk: false,
        };

        setTabs((prev) => {
          // Replace single pristine empty untitled tab when opening a file
          if (
            prev.length === 1 &&
            prev[0].filePath === null &&
            !prev[0].isDirty &&
            prev[0].content.length === 0
          ) {
            return [newTab];
          }
          return [...prev, newTab];
        });
        setActiveTabId(newTab.id);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
      }
    }
  }, []);

  // Restore session on startup + open CLI launch files
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const restored = await restoreSession();
        if (cancelled) return;

        setConfirmOnClose(restored.confirmOnClose);
        setTheme(restored.theme || "dark");

        if (restored.warnings.length > 0) {
          for (const warning of restored.warnings) {
            toast.warning(warning, { duration: 6000 });
          }
        }

        let initialTabs: TabDocument[] = restored.tabs.map((rt) => ({
          id: rt.id,
          filePath: rt.filePath,
          title: rt.title,
          content: rt.content,
          savedContent: rt.savedContent,
          isDirty: rt.isDirty,
          fileType: rt.fileType,
          viewMode: rt.viewMode,
          sizeBytes: rt.sizeBytes,
          cursorLine: rt.cursorLine ?? 1,
          cursorCol: rt.cursorCol ?? 1,
          scrollTop: rt.scrollTop ?? 0,
          missingOnDisk: rt.missingOnDisk,
        }));

        const maxUntitled = initialTabs.reduce((acc, t) => {
          const m = /^Untitled-(\d+)$/.exec(t.title);
          return m ? Math.max(acc, Number(m[1])) : acc;
        }, 0);
        untitledCounterRef.current = maxUntitled + 1;

        if (initialTabs.length === 0) {
          const first = makeUntitledTab(untitledCounterRef.current++);
          initialTabs = [first];
        }

        setTabs(initialTabs);
        const targetActive =
          initialTabs.find((t) => t.id === restored.activeTabId)?.id ?? initialTabs[0].id;
        setActiveTabId(targetActive);
        setIsReady(true);

        const launchFiles = await getLaunchFiles();
        if (launchFiles.length > 0 && !cancelled) {
          await openPaths(launchFiles);
        }
      } catch (err) {
        toast.error(`Session restore failed: ${err instanceof Error ? err.message : String(err)}`);
        const fallback = makeUntitledTab(1);
        untitledCounterRef.current = 2;
        setTabs([fallback]);
        setActiveTabId(fallback.id);
        setIsReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [openPaths]);

  // Persist session metadata whenever tab structure, dirty state, view modes, or settings change
  const sessionFingerprint = useMemo(
    () =>
      JSON.stringify({
        activeTabId,
        confirmOnClose,
        theme,
        tabs: tabs.map((t) => [
          t.id,
          t.filePath,
          t.title,
          t.isDirty,
          t.fileType,
          t.viewMode,
          t.missingOnDisk,
        ]),
      }),
    [tabs, activeTabId, confirmOnClose, theme]
  );

  useEffect(() => {
    if (!isReady) return;
    const timer = window.setTimeout(() => {
      saveSession(buildSessionPayload()).catch(() => {});
    }, 180);
    return () => window.clearTimeout(timer);
  }, [isReady, sessionFingerprint, buildSessionPayload]);

  // Update native window title
  useEffect(() => {
    if (!activeTab) return;
    const titleStr = `${activeTab.isDirty ? "● " : ""}${activeTab.title} — Notawa`;
    document.title = titleStr;
    if (isTauriRuntime()) {
      getCurrentWindow().setTitle(titleStr).catch(() => {});
    }
  }, [activeTab]);

  // Reset nested JSON drill-down path when switching tabs
  useEffect(() => {
    setJsonPath([]);
  }, [activeTab?.id]);

  // Parse CSV/JSON in Rust whenever active tab is in table view
  useEffect(() => {
    if (!activeTab || activeTab.viewMode !== "table") {
      return;
    }
    if (activeTab.fileType !== "csv" && activeTab.fileType !== "json") {
      return;
    }
    let cancelled = false;
    setIsParsingTable(true);
    parseTableData(activeTab.content, activeTab.fileType, activeTab.filePath, jsonPath)
      .then((res) => {
        if (!cancelled) {
          setTableData(res);
          setIsParsingTable(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setTableData({
            valid: false,
            error: err instanceof Error ? err.message : String(err),
            errorLine: null,
            errorColumn: null,
            headers: [],
            rows: [],
            cellTypes: null,
            totalRows: 0,
            jsonKind: null,
            delimiter: null,
          });
          setIsParsingTable(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTab?.id,
    activeTab?.viewMode,
    activeTab?.content,
    activeTab?.fileType,
    activeTab?.filePath,
    jsonPath,
  ]);

  // Listen for native Tauri drag-and-drop and close events
  useEffect(() => {
    if (!isTauriRuntime()) return;

    let unlistenDrop: (() => void) | undefined;
    let unlistenClose: (() => void) | undefined;

    getCurrentWebviewWindow()
      .onDragDropEvent((event) => {
        if (event.payload.type === "enter" || event.payload.type === "over") {
          setIsDraggingOver(true);
        } else if (event.payload.type === "leave") {
          setIsDraggingOver(false);
        } else if (event.payload.type === "drop") {
          setIsDraggingOver(false);
          if (event.payload.paths.length > 0) {
            openPaths(event.payload.paths);
          }
        }
      })
      .then((fn) => {
        unlistenDrop = fn;
      })
      .catch(() => {});

    getCurrentWindow()
      .onCloseRequested(async (event) => {
        event.preventDefault();
        const dirtyTabs = tabsRef.current.filter((t) => t.isDirty);
        if (confirmOnCloseRef.current && dirtyTabs.length > 0) {
          setPendingWindowClose(true);
          return;
        }
        await flushRecoveryState();
        await getCurrentWindow().destroy();
      })
      .then((fn) => {
        unlistenClose = fn;
      })
      .catch(() => {});

    return () => {
      unlistenDrop?.();
      unlistenClose?.();
    };
  }, [openPaths, flushRecoveryState]);

  const scheduleDraftCache = useCallback((tabId: string, content: string) => {
    const prev = draftTimersRef.current.get(tabId);
    if (prev) window.clearTimeout(prev);
    const timer = window.setTimeout(() => {
      saveDraft(tabId, content).catch(() => {});
      draftTimersRef.current.delete(tabId);
    }, 240);
    draftTimersRef.current.set(tabId, timer);
  }, []);

  const handleContentChange = useCallback(
    (tabId: string, nextContent: string) => {
      const byteSize = new TextEncoder().encode(nextContent).length;
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          const dirty =
            t.filePath === null
              ? nextContent.length > 0
              : nextContent !== t.savedContent || t.missingOnDisk;
          return {
            ...t,
            content: nextContent,
            isDirty: dirty,
            sizeBytes: byteSize,
          };
        })
      );
      scheduleDraftCache(tabId, nextContent);
    },
    [scheduleDraftCache]
  );

  const handleNewTab = useCallback(() => {
    const newTab = makeUntitledTab(untitledCounterRef.current++);
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
  }, []);

  const handleOpenFiles = useCallback(async () => {
    if (!isTauriRuntime()) {
      browserFileInputRef.current?.click();
      return;
    }
    try {
      const selected = await openFilesDialog();
      if (selected && selected.length > 0) {
        await openPaths(selected);
      }
    } catch (err) {
      toast.error(`Failed to open file dialog: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [openPaths]);

  const validateBeforeSaveNotice = useCallback(async (tab: TabDocument) => {
    if (tab.fileType !== "csv" && tab.fileType !== "json") return;
    try {
      const res = await parseTableData(tab.content, tab.fileType, tab.filePath);
      if (!res.valid && res.error) {
        toast.error(`Saved with ${tab.fileType.toUpperCase()} syntax error: ${res.error}`, {
          duration: 6000,
        });
      }
    } catch {
      // ignore validation failure
    }
  }, []);

  const saveTabToPath = useCallback(
    async (tab: TabDocument, targetPath: string): Promise<boolean> => {
      try {
        const res = await writeFileFast(targetPath, tab.content);
        await deleteDraft(tab.id).catch(() => {});
        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== tab.id) return t;
            const nextViewMode: ViewMode =
              res.fileType === "markdown" && t.viewMode === "table"
                ? "split"
                : (res.fileType === "csv" || res.fileType === "json") &&
                    (t.viewMode === "preview" || t.viewMode === "split")
                  ? "text"
                  : res.fileType === "text"
                    ? "text"
                    : t.viewMode;
            return {
              ...t,
              filePath: res.path,
              title: res.name,
              savedContent: tab.content,
              isDirty: false,
              fileType: res.fileType,
              viewMode: nextViewMode,
              sizeBytes: res.sizeBytes,
              missingOnDisk: false,
            };
          })
        );
        await validateBeforeSaveNotice({ ...tab, filePath: res.path, fileType: res.fileType });
        toast.success(`Saved ${res.name}`);
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [validateBeforeSaveNotice]
  );

  const handleSaveTab = useCallback(
    async (tab: TabDocument | null): Promise<boolean> => {
      if (!tab) return false;
      if (!isTauriRuntime()) {
        // Browser fallback: download file
        const blob = new Blob([tab.content], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = tab.title.includes(".") ? tab.title : `${tab.title}.txt`;
        a.click();
        URL.revokeObjectURL(url);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tab.id ? { ...t, savedContent: tab.content, isDirty: false } : t
          )
        );
        await validateBeforeSaveNotice(tab);
        toast.success(`Downloaded ${a.download}`);
        return true;
      }

      if (!tab.filePath || tab.missingOnDisk) {
        const chosen = await saveFileDialog(tab.filePath ?? tab.title);
        if (!chosen) return false;
        return saveTabToPath(tab, chosen);
      }

      return saveTabToPath(tab, tab.filePath);
    },
    [saveTabToPath, validateBeforeSaveNotice]
  );

  const handleSaveAsTab = useCallback(
    async (tab: TabDocument | null): Promise<boolean> => {
      if (!tab) return false;
      if (!isTauriRuntime()) {
        return handleSaveTab(tab);
      }
      const chosen = await saveFileDialog(tab.filePath ?? tab.title);
      if (!chosen) return false;
      return saveTabToPath(tab, chosen);
    },
    [handleSaveTab, saveTabToPath]
  );

  const closeTabImmediately = useCallback((tabId: string) => {
    const timer = draftTimersRef.current.get(tabId);
    if (timer) {
      window.clearTimeout(timer);
      draftTimersRef.current.delete(tabId);
    }
    deleteDraft(tabId).catch(() => {});

    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === tabId);
      const next = prev.filter((t) => t.id !== tabId);
      if (next.length === 0) {
        const fresh = makeUntitledTab(untitledCounterRef.current++);
        setActiveTabId(fresh.id);
        return [fresh];
      }
      if (activeTabIdRef.current === tabId) {
        const fallbackIdx = Math.min(idx, next.length - 1);
        setActiveTabId(next[fallbackIdx].id);
      }
      return next;
    });
  }, []);

  const handleRequestCloseTab = useCallback(
    (tabId: string) => {
      const target = tabsRef.current.find((t) => t.id === tabId);
      if (!target) return;
      if (confirmOnCloseRef.current && target.isDirty) {
        setPendingCloseTabId(tabId);
        return;
      }
      closeTabImmediately(tabId);
    },
    [closeTabImmediately]
  );

  const handleChangeViewMode = useCallback(
    async (nextMode: ViewMode) => {
      if (!activeTab) return;
      if (nextMode === "table" && (activeTab.fileType === "csv" || activeTab.fileType === "json")) {
        const parsed = await parseTableData(
          activeTab.content,
          activeTab.fileType,
          activeTab.filePath,
          jsonPath
        );
        setTableData(parsed);
        if (!parsed.valid && parsed.error) {
          toast.error(parsed.error, { duration: 5000 });
        }
      }
      setTabs((prev) =>
        prev.map((t) => (t.id === activeTab.id ? { ...t, viewMode: nextMode } : t))
      );
    },
    [activeTab, jsonPath]
  );

  const handleFormatJson = useCallback(
    async (pretty: boolean) => {
      if (!activeTab || activeTab.fileType !== "json") return;
      try {
        const formatted = await formatJsonText(activeTab.content, pretty);
        handleContentChange(activeTab.id, formatted);
        toast.success(pretty ? "Formatted JSON" : "Minified JSON");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err), { duration: 5000 });
      }
    },
    [activeTab, handleContentChange]
  );

  const handleTableCellCommit = useCallback(
    async (rowIndex: number, colIndex: number, nextValue: string) => {
      if (!activeTab || !tableData || !tableData.valid) return;
      const updatedRows = tableData.rows.map((r, rIdx) =>
        rIdx === rowIndex ? r.map((c, cIdx) => (cIdx === colIndex ? nextValue : c)) : r
      );
      try {
        const serialized = await serializeTableData(
          activeTab.fileType,
          tableData.headers,
          updatedRows,
          tableData.jsonKind,
          activeTab.filePath,
          activeTab.content,
          jsonPath
        );
        setTableData({ ...tableData, rows: updatedRows });
        handleContentChange(activeTab.id, serialized);
      } catch (err) {
        toast.error(`Sync failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [activeTab, tableData, jsonPath, handleContentChange]
  );

  const handleTableAddRow = useCallback(async () => {
    if (!activeTab || !tableData || !tableData.valid) return;
    const nextRow =
      tableData.jsonKind === "array_of_primitives"
        ? [String(tableData.rows.length), ""]
        : tableData.headers.map(() => "");
    const updatedRows = [...tableData.rows, nextRow];
    try {
      const serialized = await serializeTableData(
        activeTab.fileType,
        tableData.headers,
        updatedRows,
        tableData.jsonKind,
        activeTab.filePath,
        activeTab.content,
        jsonPath
      );
      setTableData({
        ...tableData,
        rows: updatedRows,
        totalRows: updatedRows.length,
      });
      handleContentChange(activeTab.id, serialized);
    } catch (err) {
      toast.error(`Failed to add row: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [activeTab, tableData, jsonPath, handleContentChange]);

  const handleChangeFileType = useCallback(
    (nextType: FileType) => {
      if (!activeTab) return;
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? {
                ...t,
                fileType: nextType,
                viewMode: defaultViewModeForType(nextType),
              }
            : t
        )
      );
    },
    [activeTab]
  );

  const handleJumpToTextError = useCallback(
    (line?: number | null, col?: number | null) => {
      if (!activeTab) return;
      setTabs((prev) =>
        prev.map((t) => (t.id === activeTab.id ? { ...t, viewMode: "text" } : t))
      );
      requestAnimationFrame(() => {
        if (line) {
          editorRef.current?.focusLine(line, col ?? 1);
        }
      });
    },
    [activeTab]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (key === "n") {
        e.preventDefault();
        handleNewTab();
      } else if (key === "o") {
        e.preventDefault();
        handleOpenFiles();
      } else if (key === "s" && e.shiftKey) {
        e.preventDefault();
        handleSaveAsTab(activeTab);
      } else if (key === "s") {
        e.preventDefault();
        handleSaveTab(activeTab);
      } else if (key === "w") {
        e.preventDefault();
        if (activeTab) handleRequestCloseTab(activeTab.id);
      } else if (key === ",") {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (key === "f" && e.shiftKey && activeTab?.fileType === "json") {
        e.preventDefault();
        handleFormatJson(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeTab,
    handleNewTab,
    handleOpenFiles,
    handleSaveTab,
    handleSaveAsTab,
    handleRequestCloseTab,
    handleFormatJson,
  ]);

  // Browser-mode file input fallback
  const handleBrowserFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    for (const file of Array.from(files)) {
      const content = await file.text();
      const lower = file.name.toLowerCase();
      const ft: FileType =
        lower.endsWith(".md") || lower.endsWith(".markdown")
          ? "markdown"
          : lower.endsWith(".csv") || lower.endsWith(".tsv")
            ? "csv"
            : lower.endsWith(".json")
              ? "json"
              : "text";
      const tab: TabDocument = {
        id: generateId(),
        filePath: null,
        title: file.name,
        content,
        savedContent: content,
        isDirty: false,
        fileType: ft,
        viewMode: defaultViewModeForType(ft),
        sizeBytes: file.size,
        cursorLine: 1,
        cursorCol: 1,
        scrollTop: 0,
        missingOnDisk: false,
      };
      setTabs((prev) => [...prev, tab]);
      setActiveTabId(tab.id);
    }
    e.target.value = "";
  };

  const pendingCloseTab = pendingCloseTabId
    ? tabs.find((t) => t.id === pendingCloseTabId) ?? null
    : null;

  return (
    <TooltipProvider delayDuration={350}>
      <div
        className="relative flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground"
        onDragOver={(e) => {
          if (!isTauriRuntime()) {
            e.preventDefault();
            setIsDraggingOver(true);
          }
        }}
        onDragLeave={() => {
          if (!isTauriRuntime()) setIsDraggingOver(false);
        }}
        onDrop={async (e) => {
          if (isTauriRuntime()) return;
          e.preventDefault();
          setIsDraggingOver(false);
          const files = Array.from(e.dataTransfer.files);
          for (const file of files) {
            const content = await file.text();
            const lower = file.name.toLowerCase();
            const ft: FileType = lower.endsWith(".md")
              ? "markdown"
              : lower.endsWith(".csv")
                ? "csv"
                : lower.endsWith(".json")
                  ? "json"
                  : "text";
            const newTab: TabDocument = {
              id: generateId(),
              filePath: null,
              title: file.name,
              content,
              savedContent: content,
              isDirty: false,
              fileType: ft,
              viewMode: defaultViewModeForType(ft),
              sizeBytes: file.size,
              cursorLine: 1,
              cursorCol: 1,
              scrollTop: 0,
              missingOnDisk: false,
            };
            setTabs((prev) => [...prev, newTab]);
            setActiveTabId(newTab.id);
          }
        }}
      >
        <input
          ref={browserFileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleBrowserFileInput}
        />

        {activeTab && (
          <>
            <Toolbar
              fileType={activeTab.fileType}
              viewMode={activeTab.viewMode}
              isDirty={activeTab.isDirty}
              wordWrap={wordWrap}
              theme={theme}
              isDarkResolved={isDarkResolved}
              onNew={handleNewTab}
              onOpen={handleOpenFiles}
              onSave={() => handleSaveTab(activeTab)}
              onSaveAs={() => handleSaveAsTab(activeTab)}
              onChangeViewMode={handleChangeViewMode}
              onFormatJson={handleFormatJson}
              onFindReplace={() => editorRef.current?.openFindReplace()}
              onToggleWordWrap={() => setWordWrap((w) => !w)}
              onCycleTheme={() =>
                setTheme((prev) =>
                  prev === "dark" ? "light" : prev === "light" ? "system" : "dark"
                )
              }
              onOpenSettings={() => setSettingsOpen(true)}
            />

            <TabBar
              tabs={tabs}
              activeTabId={activeTab.id}
              onSelectTab={setActiveTabId}
              onCloseTab={handleRequestCloseTab}
              onNewTab={handleNewTab}
            />

            <main className="relative flex-1 overflow-hidden">
              {activeTab.fileType === "markdown" && activeTab.viewMode === "split" ? (
                <div className="grid h-full grid-cols-2 divide-x divide-border">
                  <div className="h-full overflow-hidden">
                    <CodeEditor
                      ref={editorRef}
                      value={activeTab.content}
                      fileType={activeTab.fileType}
                      isDark={isDarkResolved}
                      wordWrap={wordWrap}
                      onChange={(val) => handleContentChange(activeTab.id, val)}
                      onCursorChange={(line, col) =>
                        setTabs((prev) =>
                          prev.map((t) =>
                            t.id === activeTab.id
                              ? { ...t, cursorLine: line, cursorCol: col }
                              : t
                          )
                        )
                      }
                      onScrollRatioChange={(ratio) => previewRef.current?.setScrollRatio(ratio)}
                    />
                  </div>
                  <div className="h-full overflow-hidden">
                    <MarkdownPreview
                      ref={previewRef}
                      content={activeTab.content}
                      onScrollRatioChange={(ratio) => editorRef.current?.setScrollRatio(ratio)}
                    />
                  </div>
                </div>
              ) : activeTab.fileType === "markdown" && activeTab.viewMode === "preview" ? (
                <MarkdownPreview ref={previewRef} content={activeTab.content} />
              ) : (activeTab.fileType === "csv" || activeTab.fileType === "json") &&
                activeTab.viewMode === "table" ? (
                <DataTableView
                  fileType={activeTab.fileType}
                  tableData={tableData}
                  isParsing={isParsingTable}
                  jsonPath={jsonPath}
                  onChangeJsonPath={setJsonPath}
                  onCellCommit={handleTableCellCommit}
                  onAddRow={handleTableAddRow}
                  onJumpToTextError={handleJumpToTextError}
                />
              ) : (
                <CodeEditor
                  ref={editorRef}
                  value={activeTab.content}
                  fileType={activeTab.fileType}
                  isDark={isDarkResolved}
                  wordWrap={wordWrap}
                  onChange={(val) => handleContentChange(activeTab.id, val)}
                  onCursorChange={(line, col) =>
                    setTabs((prev) =>
                      prev.map((t) =>
                        t.id === activeTab.id ? { ...t, cursorLine: line, cursorCol: col } : t
                      )
                    )
                  }
                />
              )}
            </main>

            <StatusBar tab={activeTab} onChangeFileType={handleChangeFileType} />
          </>
        )}

        {/* Drag and Drop Overlay */}
        {isDraggingOver && (
          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/90 border-2 border-dashed border-primary m-2 rounded-xl">
            <div className="rounded-lg bg-card px-5 py-3 shadow-lg border border-border text-xs font-medium text-foreground">
              Drop files to open in Notawa
            </div>
          </div>
        )}

        {/* Settings Dialog */}
        <SettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          confirmOnClose={confirmOnClose}
          onConfirmOnCloseChange={setConfirmOnClose}
          wordWrap={wordWrap}
          onWordWrapChange={setWordWrap}
          theme={theme}
          onThemeChange={setTheme}
        />

        {/* Optional Close Tab Confirmation */}
        <ConfirmCloseDialog
          open={Boolean(pendingCloseTab)}
          title={`Save changes to "${pendingCloseTab?.title ?? ""}"?`}
          description="Your changes will be lost if you don't save them."
          onCancel={() => setPendingCloseTabId(null)}
          onDiscard={() => {
            if (pendingCloseTab) {
              const id = pendingCloseTab.id;
              setPendingCloseTabId(null);
              closeTabImmediately(id);
            }
          }}
          onSave={async () => {
            if (pendingCloseTab) {
              const ok = await handleSaveTab(pendingCloseTab);
              if (ok) {
                const id = pendingCloseTab.id;
                setPendingCloseTabId(null);
                closeTabImmediately(id);
              }
            }
          }}
        />

        {/* Optional Window Close Confirmation */}
        <ConfirmCloseDialog
          open={pendingWindowClose}
          title="Save unsaved changes before exiting?"
          description={`You have ${tabs.filter((t) => t.isDirty).length} unsaved file(s) open.`}
          onCancel={() => setPendingWindowClose(false)}
          onDiscard={async () => {
            setPendingWindowClose(false);
            // Mark tabs clean before closing or clear drafts when user explicitly discards
            await Promise.all(tabsRef.current.map((t) => deleteDraft(t.id).catch(() => {})));
            await saveSession({
              ...buildSessionPayload(),
              tabs: tabsRef.current
                .filter((t) => t.filePath !== null)
                .map((t) => ({
                  id: t.id,
                  filePath: t.filePath,
                  title: t.title,
                  isDirty: false,
                  fileType: t.fileType,
                  viewMode: t.viewMode,
                  cursorLine: t.cursorLine,
                  cursorCol: t.cursorCol,
                  scrollTop: t.scrollTop,
                  missingOnDisk: false,
                })),
            }).catch(() => {});
            if (isTauriRuntime()) {
              await getCurrentWindow().destroy();
            }
          }}
          onSave={async () => {
            for (const t of tabsRef.current.filter((x) => x.isDirty)) {
              const ok = await handleSaveTab(t);
              if (!ok) return;
            }
            setPendingWindowClose(false);
            await flushRecoveryState();
            if (isTauriRuntime()) {
              await getCurrentWindow().destroy();
            }
          }}
        />

        <Toaster
          position="bottom-right"
          richColors
          theme={isDarkResolved ? "dark" : "light"}
          toastOptions={{
            className: "text-xs",
          }}
        />
      </div>
    </TooltipProvider>
  );
}

export default App;
