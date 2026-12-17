import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast, Toaster } from "sonner";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarTabs } from "@/components/SidebarTabs";
import { TabBar } from "@/components/TabBar";
import { TitleBar } from "@/components/TitleBar";
import { Toolbar } from "@/components/Toolbar";
import { StatusBar } from "@/components/StatusBar";
import { CodeEditor, type CodeEditorHandle } from "@/components/CodeEditor";
import { MarkdownPreview, type MarkdownPreviewHandle } from "@/components/MarkdownPreview";
import { HtmlPreview } from "@/components/HtmlPreview";
import { SvgPreview } from "@/components/SvgPreview";
import { DataTableView } from "@/components/DataTableView";
import { SettingsDialog } from "@/components/SettingsDialog";
import { SetupWizard } from "@/components/SetupWizard";
import { ConfirmCloseDialog } from "@/components/ConfirmCloseDialog";
import {
  addExcelSheet,
  defaultViewModeForType,
  deleteDraft,
  detectFileTypeFromName,
  formatJsonText,
  getLaunchFiles,
  getWindowsIntegrationStatus,
  isTauriRuntime,
  openFilesDialog,
  parseTableData,
  readFileFast,
  readImageDataUrl,
  registerWindowsDefaultApp,
  restoreSession,
  saveDraft,
  saveFileDialog,
  saveSession,
  serializeTableData,
  setWindowsContextMenu,
  writeFileFast,
} from "@/lib/tauri";
import {
  createEmptyNoteDocument,
  extractNoteTextForTitle,
  fileToNoteImageAsset,
  generateNoteAssetId,
  isNoteContentEmpty,
  parseNoteDocument,
  serializeNoteDocument,
  type NoteImageAsset,
} from "@/lib/noteFormat";
import { generateId } from "@/lib/utils";
import type {
  EditorFontFamily,
  EditorLineHeight,
  FileType,
  JsonPathStep,
  NavLayout,
  PersistedSession,
  TabDocument,
  TableDataResult,
  ThemePreference,
  ViewMode,
  WindowsIntegrationStatus,
} from "@/types/editor";

function deriveUntitledTitle(content: string, fallback: string, fileType: FileType = "text"): string {
  const sourceText = fileType === "note" ? extractNoteTextForTitle(content) : content;
  const lines = sourceText.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const withoutHeading = trimmed.replace(/^#{1,6}\s+/, "").trim();
    const candidate = (withoutHeading.length > 0 ? withoutHeading : trimmed).replace(/\s+/g, " ");
    if (!candidate) continue;
    return candidate.length > 30 ? candidate.slice(0, 30).trimEnd() : candidate;
  }
  return fallback;
}

function sanitizeFileName(title: string): string {
  const cleaned = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.length > 0 ? cleaned : "Untitled";
}

function makeUntitledTab(index: number, fileType: FileType = "text"): TabDocument {
  const fallback = `Untitled-${index}`;
  const initialContent =
    fileType === "note" ? serializeNoteDocument(createEmptyNoteDocument("")) : "";
  return {
    id: generateId(),
    filePath: null,
    title: fallback,
    untitledFallback: fallback,
    content: initialContent,
    savedContent: "",
    isDirty: false,
    fileType,
    viewMode: defaultViewModeForType(fileType),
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
  void document.documentElement.offsetHeight;
  requestAnimationFrame(() => {
    style.remove();
  });
}

const THEME_CYCLE: ThemePreference[] = ["dark", "obsidian", "monokai", "light", "system"];

const FONT_FAMILY_CSS: Record<EditorFontFamily, string> = {
  mono: "var(--font-mono)",
  cascadia: "'Cascadia Code', Consolas, monospace",
  sans: "var(--font-sans)",
};

const LINE_HEIGHT_CSS: Record<EditorLineHeight, string> = {
  compact: "1.45",
  comfortable: "1.62",
  relaxed: "1.85",
};

export function App() {
  const [tabs, setTabs] = useState<TabDocument[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>("");
  const [confirmOnClose, setConfirmOnClose] = useState<boolean>(true);
  const [wordWrap, setWordWrap] = useState<boolean>(true);
  const [theme, setTheme] = useState<ThemePreference>("dark");
  const [navLayout, setNavLayout] = useState<NavLayout>("sidebar");
  const [fontSize, setFontSize] = useState<number>(14);
  const [editorFontFamily, setEditorFontFamily] = useState<EditorFontFamily>("mono");
  const [editorLineHeight, setEditorLineHeight] = useState<EditorLineHeight>("comfortable");
  const [showLineNumbers, setShowLineNumbers] = useState<boolean>(true);
  const [showStatusBar, setShowStatusBar] = useState<boolean>(true);
  const [highContrast, setHighContrast] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [setupOpen, setSetupOpen] = useState<boolean>(false);
  const [setupCompleted, setSetupCompleted] = useState<boolean>(true);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true
  );
  const [winStatus, setWinStatus] = useState<WindowsIntegrationStatus>({
    supported: false,
    contextMenuEnabled: false,
    defaultAppRegistered: false,
    exePath: "",
  });
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>("");
  const [isReady, setIsReady] = useState<boolean>(false);
  const [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("notawa_sidebar_open");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("notawa_sidebar_width"));
      return Number.isFinite(saved) && saved >= 196 && saved <= 380 ? saved : 248;
    } catch {
      return 248;
    }
  });

  // Table state for active CSV / JSON / Excel tab
  const [tableData, setTableData] = useState<TableDataResult | null>(null);
  const [isParsingTable, setIsParsingTable] = useState<boolean>(false);
  const [jsonPath, setJsonPath] = useState<JsonPathStep[]>([]);
  const [sheetIndex, setSheetIndex] = useState<number>(0);

  // Optional close confirmation state (only used when confirmOnClose === true)
  const [pendingCloseTabId, setPendingCloseTabId] = useState<string | null>(null);
  const [pendingWindowClose, setPendingWindowClose] = useState<boolean>(false);

  const editorRef = useRef<CodeEditorHandle | null>(null);
  const previewRef = useRef<MarkdownPreviewHandle | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const untitledCounterRef = useRef<number>(1);
  const draftTimersRef = useRef<Map<string, number>>(new Map());
  const tabsRef = useRef<TabDocument[]>([]);
  const activeTabIdRef = useRef<string>("");
  const confirmOnCloseRef = useRef<boolean>(true);
  const themeRef = useRef<ThemePreference>("dark");
  const navLayoutRef = useRef<NavLayout>("sidebar");
  const fontSizeRef = useRef<number>(14);
  const editorFontFamilyRef = useRef<EditorFontFamily>("mono");
  const editorLineHeightRef = useRef<EditorLineHeight>("comfortable");
  const showLineNumbersRef = useRef<boolean>(true);
  const showStatusBarRef = useRef<boolean>(true);
  const highContrastRef = useRef<boolean>(false);
  const reducedMotionRef = useRef<boolean>(false);
  const setupCompletedRef = useRef<boolean>(true);
  const browserFileInputRef = useRef<HTMLInputElement | null>(null);

  const tableDataRef = useRef<TableDataResult | null>(null);

  tabsRef.current = tabs;
  activeTabIdRef.current = activeTabId;
  confirmOnCloseRef.current = confirmOnClose;
  themeRef.current = theme;
  navLayoutRef.current = navLayout;
  fontSizeRef.current = fontSize;
  editorFontFamilyRef.current = editorFontFamily;
  editorLineHeightRef.current = editorLineHeight;
  showLineNumbersRef.current = showLineNumbers;
  showStatusBarRef.current = showStatusBar;
  highContrastRef.current = highContrast;
  reducedMotionRef.current = reducedMotion;
  setupCompletedRef.current = setupCompleted;
  tableDataRef.current = tableData;

  const resolvedTheme: Exclude<ThemePreference, "system"> =
    theme === "system" ? (systemDark ? "dark" : "light") : theme;
  const isDarkResolved = resolvedTheme !== "light";

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null,
    [tabs, activeTabId]
  );

  const announce = useCallback((msg: string) => {
    setLiveAnnouncement("");
    requestAnimationFrame(() => setLiveAnnouncement(msg));
  }, []);

  // Watch OS color scheme
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  // Apply theme & accessibility attributes cleanly
  useEffect(() => {
    const root = document.documentElement;
    suppressTransitionsDuringThemeSwitch(() => {
      root.classList.toggle("dark", isDarkResolved);
      root.setAttribute("data-app-theme", resolvedTheme);
      root.setAttribute("data-high-contrast", String(highContrast));
      root.setAttribute("data-reduced-motion", String(reducedMotion));
      root.style.setProperty("--editor-font-size", `${fontSize}px`);
      root.style.setProperty(
        "--editor-font-family",
        FONT_FAMILY_CSS[editorFontFamily] ?? "var(--font-mono)"
      );
      root.style.setProperty(
        "--editor-line-height",
        LINE_HEIGHT_CSS[editorLineHeight] ?? "1.62"
      );
    });
  }, [
    isDarkResolved,
    resolvedTheme,
    highContrast,
    reducedMotion,
    fontSize,
    editorFontFamily,
    editorLineHeight,
  ]);

  // Build persisted session snapshot
  const buildSessionPayload = useCallback(
    (
      nextTabs = tabsRef.current,
      nextActiveId = activeTabIdRef.current,
      nextConfirm = confirmOnCloseRef.current,
      nextTheme = themeRef.current,
      nextFontSize = fontSizeRef.current,
      nextHighContrast = highContrastRef.current,
      nextReducedMotion = reducedMotionRef.current,
      nextSetupCompleted = setupCompletedRef.current,
      nextNavLayout = navLayoutRef.current,
      nextEditorFontFamily = editorFontFamilyRef.current,
      nextEditorLineHeight = editorLineHeightRef.current,
      nextShowLineNumbers = showLineNumbersRef.current,
      nextShowStatusBar = showStatusBarRef.current
    ): PersistedSession => ({
      activeTabId: nextActiveId || null,
      confirmOnClose: nextConfirm,
      theme: nextTheme,
      fontSize: nextFontSize,
      highContrast: nextHighContrast,
      reducedMotion: nextReducedMotion,
      setupCompleted: nextSetupCompleted,
      navLayout: nextNavLayout,
      editorFontFamily: nextEditorFontFamily,
      editorLineHeight: nextEditorLineHeight,
      showLineNumbers: nextShowLineNumbers,
      showStatusBar: nextShowStatusBar,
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
  const openPaths = useCallback(
    async (paths: string[]) => {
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
          announce(`Opened ${payload.name}`);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [announce]
  );

  // Restore session on startup + check Windows integration + open CLI launch files
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [restored, integration] = await Promise.all([
          restoreSession(),
          getWindowsIntegrationStatus().catch(() => ({
            supported: false,
            contextMenuEnabled: false,
            defaultAppRegistered: false,
            exePath: "",
          })),
        ]);
        if (cancelled) return;

        setWinStatus(integration);
        setConfirmOnClose(restored.confirmOnClose ?? true);
        setTheme(restored.theme || "dark");
        setNavLayout(restored.navLayout === "tabs" ? "tabs" : "sidebar");
        setFontSize(restored.fontSize || 14);
        setEditorFontFamily(restored.editorFontFamily ?? "mono");
        setEditorLineHeight(restored.editorLineHeight ?? "comfortable");
        setShowLineNumbers(restored.showLineNumbers ?? true);
        setShowStatusBar(restored.showStatusBar ?? true);
        setHighContrast(Boolean(restored.highContrast));
        setReducedMotion(Boolean(restored.reducedMotion));
        setSetupCompleted(restored.setupCompleted);
        if (!restored.setupCompleted && isTauriRuntime()) {
          setSetupOpen(true);
        }

        if (restored.warnings.length > 0) {
          for (const warning of restored.warnings) {
            toast.warning(warning, { duration: 6000 });
          }
        }

        let untitledIdx = 1;
        let initialTabs: TabDocument[] = restored.tabs.map((rt) => {
          const isUntitled = rt.filePath === null;
          const fallbackTitle = isUntitled
            ? /^Untitled-\d+$/.test(rt.title)
              ? rt.title
              : `Untitled-${untitledIdx++}`
            : undefined;
          return {
            id: rt.id,
            filePath: rt.filePath,
            title: isUntitled
              ? deriveUntitledTitle(rt.content, fallbackTitle ?? rt.title, rt.fileType)
              : rt.title,
            untitledFallback: fallbackTitle,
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
          };
        });

        const maxUntitled = initialTabs.reduce((acc, t) => {
          const raw = t.untitledFallback ?? t.title;
          const m = /^Untitled-(\d+)$/.exec(raw);
          return m ? Math.max(acc, Number(m[1])) : acc;
        }, 0);
        untitledCounterRef.current = Math.max(maxUntitled + 1, untitledIdx);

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

  // Persist session metadata
  const sessionFingerprint = useMemo(
    () =>
      JSON.stringify({
        activeTabId,
        confirmOnClose,
        theme,
        navLayout,
        fontSize,
        editorFontFamily,
        editorLineHeight,
        showLineNumbers,
        showStatusBar,
        highContrast,
        reducedMotion,
        setupCompleted,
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
    [
      tabs,
      activeTabId,
      confirmOnClose,
      theme,
      navLayout,
      fontSize,
      editorFontFamily,
      editorLineHeight,
      showLineNumbers,
      showStatusBar,
      highContrast,
      reducedMotion,
      setupCompleted,
    ]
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

  // Reset nested JSON drill-down path and Excel sheet index when switching tabs
  useEffect(() => {
    setJsonPath([]);
    setSheetIndex(0);
  }, [activeTab?.id]);

  // Parse CSV/JSON/Excel in Rust whenever active tab is in table view
  useEffect(() => {
    if (!activeTab || activeTab.viewMode !== "table") {
      return;
    }
    if (activeTab.fileType !== "csv" && activeTab.fileType !== "json" && activeTab.fileType !== "excel") {
      return;
    }
    let cancelled = false;
    setIsParsingTable(true);
    parseTableData(activeTab.content, activeTab.fileType, activeTab.filePath, jsonPath, sheetIndex)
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
            sheetNames: null,
            activeSheetIndex: null,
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
    sheetIndex,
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
          const droppedPaths = event.payload.paths;
          if (droppedPaths.length > 0) {
            const currentActive = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
            const imageExts = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i;
            const imgPaths =
              currentActive?.fileType === "note"
                ? droppedPaths.filter((p) => imageExts.test(p))
                : [];
            const otherPaths = droppedPaths.filter((p) => !imgPaths.includes(p));
            if (imgPaths.length > 0 && currentActive) {
              (async () => {
                for (const p of imgPaths) {
                  try {
                    const asset = await readImageDataUrl(p);
                    const assetId = generateNoteAssetId();
                    setTabs((prev) =>
                      prev.map((t) => {
                        if (t.id !== currentActive.id) return t;
                        const doc = parseNoteDocument(t.content);
                        const alt = asset.name.replace(/\.[^.]+$/, "");
                        const mdLine = `![${alt}](note-img://${assetId})`;
                        const nextMd = doc.markdown.trim()
                          ? `${doc.markdown.trimEnd()}\n\n${mdLine}`
                          : mdLine;
                        const nextContent = serializeNoteDocument({
                          ...doc,
                          markdown: nextMd,
                          images: { ...doc.images, [assetId]: asset },
                        });
                        return {
                          ...t,
                          content: nextContent,
                          title:
                            t.filePath === null
                              ? deriveUntitledTitle(nextContent, t.untitledFallback ?? "Untitled-1", "note")
                              : t.title,
                          isDirty: true,
                          sizeBytes: new TextEncoder().encode(nextContent).length,
                        };
                      })
                    );
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : String(err));
                  }
                }
              })();
            }
            if (otherPaths.length > 0) {
              openPaths(otherPaths);
            }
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
              ? t.fileType === "note"
                ? !isNoteContentEmpty(nextContent)
                : nextContent.length > 0
              : nextContent !== t.savedContent || t.missingOnDisk;
          const nextTitle =
            t.filePath === null
              ? deriveUntitledTitle(nextContent, t.untitledFallback ?? "Untitled-1", t.fileType)
              : t.title;
          return {
            ...t,
            title: nextTitle,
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

  const handleNoteMarkdownChange = useCallback(
    (tabId: string, nextMarkdown: string) => {
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          const currentDoc = parseNoteDocument(t.content);
          const nextContent = serializeNoteDocument({
            ...currentDoc,
            markdown: nextMarkdown,
          });
          const byteSize = new TextEncoder().encode(nextContent).length;
          const dirty =
            t.filePath === null
              ? !isNoteContentEmpty(nextContent)
              : nextContent !== t.savedContent || t.missingOnDisk;
          const nextTitle =
            t.filePath === null
              ? deriveUntitledTitle(nextContent, t.untitledFallback ?? "Untitled-1", "note")
              : t.title;
          scheduleDraftCache(tabId, nextContent);
          return {
            ...t,
            title: nextTitle,
            content: nextContent,
            isDirty: dirty,
            sizeBytes: byteSize,
          };
        })
      );
    },
    [scheduleDraftCache]
  );

  const handleAddNoteAsset = useCallback(
    (tabId: string, asset: NoteImageAsset): string => {
      const assetId = generateNoteAssetId();
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          const doc = parseNoteDocument(t.content);
          const nextContent = JSON.stringify({
            format: "notawa-note",
            version: 1,
            markdown: doc.markdown,
            images: { ...doc.images, [assetId]: asset },
          });
          return {
            ...t,
            content: nextContent,
            isDirty: true,
            sizeBytes: new TextEncoder().encode(nextContent).length,
          };
        })
      );
      return assetId;
    },
    []
  );

  const handleReorderTabs = useCallback(
    (fromId: string, toId: string, position: "before" | "after") => {
      if (fromId === toId) return;
      setTabs((prev) => {
        const fromIdx = prev.findIndex((t) => t.id === fromId);
        if (fromIdx === -1) return prev;
        const next = [...prev];
        const [moved] = next.splice(fromIdx, 1);
        const targetIdx = next.findIndex((t) => t.id === toId);
        if (targetIdx === -1) return prev;
        const insertAt = position === "after" ? targetIdx + 1 : targetIdx;
        next.splice(insertAt, 0, moved);
        return next;
      });
    },
    []
  );

  const handleNewTab = useCallback(() => {
    const newTab = makeUntitledTab(untitledCounterRef.current++);
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
    announce(`Created ${newTab.title}`);
  }, [announce]);

  const handleNewNoteTab = useCallback(() => {
    const newTab = makeUntitledTab(untitledCounterRef.current++, "note");
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
    announce(`Created ${newTab.title} (.note)`);
  }, [announce]);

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
              (res.fileType === "markdown" ||
                res.fileType === "html" ||
                res.fileType === "svg" ||
                res.fileType === "docx") &&
              t.viewMode === "table"
                ? "split"
                : res.fileType === "excel"
                  ? "table"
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
        announce(`Saved ${res.name}`);
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [validateBeforeSaveNotice, announce]
  );

  const handleSaveTab = useCallback(
    async (tab: TabDocument | null): Promise<boolean> => {
      if (!tab) return false;
      if (!isTauriRuntime()) {
        const blob = new Blob([tab.content], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const safeName = sanitizeFileName(tab.title);
        const defaultExt = tab.fileType === "note" ? ".note" : ".txt";
        a.download = safeName.includes(".") ? safeName : `${safeName}${defaultExt}`;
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
        const baseName = sanitizeFileName(tab.title);
        const suggestedName =
          tab.fileType === "note" && !baseName.toLowerCase().endsWith(".note")
            ? `${baseName}.note`
            : baseName;
        const chosen = await saveFileDialog(tab.filePath ?? suggestedName);
        if (!chosen) return false;
        return saveTabToPath(tab, chosen);
      }

      const lower = tab.filePath.toLowerCase();
      if (lower.endsWith(".xls") || lower.endsWith(".ods") || lower.endsWith(".doc")) {
        const suggested = tab.filePath.replace(/\.(xls|ods|doc)$/i, (_, ext) =>
          ext.toLowerCase() === "doc" ? ".docx" : ".xlsx"
        );
        const chosen = await saveFileDialog(suggested);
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
      const baseName = sanitizeFileName(tab.title);
      const suggestedName =
        tab.fileType === "note" && !baseName.toLowerCase().endsWith(".note")
          ? `${baseName}.note`
          : baseName;
      const chosen = await saveFileDialog(tab.filePath ?? suggestedName);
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
      if (
        nextMode === "table" &&
        (activeTab.fileType === "csv" || activeTab.fileType === "json" || activeTab.fileType === "excel")
      ) {
        const parsed = await parseTableData(
          activeTab.content,
          activeTab.fileType,
          activeTab.filePath,
          jsonPath,
          sheetIndex
        );
        setTableData(parsed);
        if (!parsed.valid && parsed.error) {
          toast.error(parsed.error, { duration: 5000 });
        }
      }
      setTabs((prev) =>
        prev.map((t) => (t.id === activeTab.id ? { ...t, viewMode: nextMode } : t))
      );
      announce(`Switched to ${nextMode} view`);
    },
    [activeTab, jsonPath, sheetIndex, announce]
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

  const commitTableMutation = useCallback(
    async (nextHeaders: string[], nextRows: string[][]) => {
      if (!activeTab) return;
      const currentValid =
        tableDataRef.current && tableDataRef.current.valid ? tableDataRef.current : null;
      const optimistic: TableDataResult = currentValid
        ? {
            ...currentValid,
            headers: nextHeaders,
            rows: nextRows,
            totalRows: nextRows.length,
          }
        : {
            valid: true,
            error: null,
            errorLine: null,
            errorColumn: null,
            headers: nextHeaders,
            rows: nextRows,
            cellTypes: null,
            totalRows: nextRows.length,
            jsonKind: null,
            delimiter: ",",
            sheetNames: tableDataRef.current?.sheetNames ?? null,
            activeSheetIndex: tableDataRef.current?.activeSheetIndex ?? null,
          };
      tableDataRef.current = optimistic;
      setTableData(optimistic);

      const serialized = await serializeTableData(
        activeTab.fileType,
        nextHeaders,
        nextRows,
        currentValid?.jsonKind ?? null,
        activeTab.filePath,
        activeTab.content,
        jsonPath,
        sheetIndex
      );
      handleContentChange(activeTab.id, serialized);
    },
    [activeTab, jsonPath, sheetIndex, handleContentChange]
  );

  const handleTableCellCommit = useCallback(
    async (rowIndex: number, colIndex: number, nextValue: string) => {
      const current = tableDataRef.current;
      if (!activeTab || !current || !current.valid) return;
      const updatedRows = current.rows.map((r, rIdx) =>
        rIdx === rowIndex ? r.map((c, cIdx) => (cIdx === colIndex ? nextValue : c)) : r
      );
      try {
        await commitTableMutation(current.headers, updatedRows);
      } catch (err) {
        toast.error(`Sync failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [activeTab, commitTableMutation]
  );

  const handleTableHeaderCommit = useCallback(
    async (colIndex: number, nextHeader: string) => {
      const current = tableDataRef.current;
      if (!activeTab || !current || !current.valid) return;
      const updatedHeaders = current.headers.map((h, idx) =>
        idx === colIndex ? nextHeader : h
      );
      try {
        await commitTableMutation(updatedHeaders, current.rows);
      } catch (err) {
        toast.error(`Header update failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [activeTab, commitTableMutation]
  );

  const handleTableAddRow = useCallback(async () => {
    const current = tableDataRef.current;
    if (!activeTab || !current || !current.valid) return;
    const nextRow =
      current.jsonKind === "array_of_primitives"
        ? [String(current.rows.length), ""]
        : current.headers.map(() => "");
    try {
      await commitTableMutation(current.headers, [...current.rows, nextRow]);
    } catch (err) {
      toast.error(`Failed to add row: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [activeTab, commitTableMutation]);

  const handleTableAddColumn = useCallback(async () => {
    const current = tableDataRef.current;
    if (!activeTab || !current || !current.valid) return;
    const nextHeaders = [...current.headers, `Col ${current.headers.length + 1}`];
    const nextRows = current.rows.map((r) => [...r, ""]);
    try {
      await commitTableMutation(nextHeaders, nextRows);
    } catch (err) {
      toast.error(`Failed to add column: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [activeTab, commitTableMutation]);

  const handleTableDeleteRow = useCallback(
    async (rowIndex: number) => {
      const current = tableDataRef.current;
      if (!activeTab || !current || !current.valid) return;
      const nextRows = current.rows.filter((_, idx) => idx !== rowIndex);
      try {
        await commitTableMutation(current.headers, nextRows);
      } catch (err) {
        toast.error(`Failed to delete row: ${err instanceof Error ? err.message : String(err)}`);
      }
    },
    [activeTab, commitTableMutation]
  );

  const handleTableCreateStarter = useCallback(async () => {
    if (!activeTab) return;
    try {
      await commitTableMutation(["Name", "Category", "Notes"], [["", "", ""]]);
    } catch (err) {
      toast.error(`Failed to create table: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [activeTab, commitTableMutation]);

  const handleAddExcelSheet = useCallback(async () => {
    if (!activeTab || activeTab.fileType !== "excel") return;
    try {
      const nextCount = (tableData?.sheetNames?.length ?? 1) + 1;
      const nextContent = await addExcelSheet(activeTab.content, `Sheet${nextCount}`);
      handleContentChange(activeTab.id, nextContent);
      setSheetIndex(nextCount - 1);
      toast.success(`Added Sheet${nextCount}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }, [activeTab, tableData, handleContentChange]);

  const handleChangeFileType = useCallback(
    (nextType: FileType) => {
      if (!activeTab) return;
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== activeTab.id) return t;
          let nextContent = t.content;
          if (t.fileType !== "note" && nextType === "note") {
            nextContent = serializeNoteDocument(createEmptyNoteDocument(t.content));
          } else if (t.fileType === "note" && nextType !== "note") {
            nextContent = parseNoteDocument(t.content).markdown;
          }
          return {
            ...t,
            content: nextContent,
            fileType: nextType,
            viewMode: defaultViewModeForType(nextType),
            sizeBytes: new TextEncoder().encode(nextContent).length,
          };
        })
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

  const handleToggleContextMenu = useCallback(async (enabled: boolean) => {
    try {
      const status = await setWindowsContextMenu(enabled);
      setWinStatus(status);
      toast.success(
        enabled
          ? 'Added "Open with Notawa" to Windows right-click menu'
          : 'Removed "Open with Notawa" from right-click menu'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const handleRegisterDefaultApp = useCallback(async () => {
    try {
      const status = await registerWindowsDefaultApp();
      setWinStatus(status);
      toast.success("Notawa registered — select Notawa inside Windows Default Apps.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }, []);

  // Global keyboard shortcuts (including Ctrl+Tab / Ctrl+1..9 for accessibility)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (key === "n" && e.shiftKey) {
        e.preventDefault();
        handleNewNoteTab();
      } else if (key === "n") {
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
      } else if (key === "b" || key === "\\") {
        e.preventDefault();
        if (navLayoutRef.current !== "sidebar") {
          setNavLayout("sidebar");
          setSidebarOpen(true);
          try {
            localStorage.setItem("notawa_sidebar_open", "true");
          } catch {}
          return;
        }
        setSidebarOpen((prev) => {
          const next = !prev;
          try {
            localStorage.setItem("notawa_sidebar_open", String(next));
          } catch {}
          return next;
        });
      } else if (key === "f" && e.shiftKey && activeTab?.fileType === "json") {
        e.preventDefault();
        handleFormatJson(true);
      } else if (e.key === "Tab" && tabsRef.current.length > 1) {
        e.preventDefault();
        const curIdx = tabsRef.current.findIndex((t) => t.id === activeTabIdRef.current);
        const delta = e.shiftKey ? -1 : 1;
        const nextIdx = (curIdx + delta + tabsRef.current.length) % tabsRef.current.length;
        setActiveTabId(tabsRef.current[nextIdx].id);
      } else if (/^[1-9]$/.test(key)) {
        const idx = Number(key) - 1;
        if (idx < tabsRef.current.length) {
          e.preventDefault();
          setActiveTabId(tabsRef.current[idx].id);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeTab,
    handleNewTab,
    handleNewNoteTab,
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
      const ft = detectFileTypeFromName(file.name);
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

  const isDualDocType =
    activeTab?.fileType === "markdown" ||
    activeTab?.fileType === "docx" ||
    activeTab?.fileType === "note";

  const activeNoteDoc = useMemo(
    () => (activeTab?.fileType === "note" ? parseNoteDocument(activeTab.content) : null),
    [activeTab?.fileType, activeTab?.content]
  );

  return (
    <TooltipProvider delayDuration={350}>
      <a
        href="#main-workspace"
        onClick={(e) => {
          e.preventDefault();
          mainRef.current?.focus();
        }}
        className="skip-link"
      >
        Skip to editor
      </a>

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>

      <div
        className="relative flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground"
        onDragOver={(e) => {
          if (!isTauriRuntime() && e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setIsDraggingOver(true);
          }
        }}
        onDragLeave={() => {
          if (!isTauriRuntime()) setIsDraggingOver(false);
        }}
        onDrop={async (e) => {
          if (isTauriRuntime() || e.dataTransfer.files.length === 0) return;
          e.preventDefault();
          setIsDraggingOver(false);
          const files = Array.from(e.dataTransfer.files);
          for (const file of files) {
            const isImg =
              file.type.startsWith("image/") ||
              /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(file.name);
            if (isImg && activeTab?.fileType === "note") {
              try {
                const asset = await fileToNoteImageAsset(file);
                const assetId = handleAddNoteAsset(activeTab.id, asset);
                const doc = parseNoteDocument(activeTab.content);
                const alt = asset.name.replace(/\.[^.]+$/, "");
                const mdLine = `![${alt}](note-img://${assetId})`;
                handleNoteMarkdownChange(
                  activeTab.id,
                  doc.markdown.trim() ? `${doc.markdown.trimEnd()}\n\n${mdLine}` : mdLine
                );
              } catch (err) {
                toast.error(err instanceof Error ? err.message : String(err));
              }
              continue;
            }
            const content = await file.text();
            const ft = detectFileTypeFromName(file.name);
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
            <TitleBar
              activeTitle={activeTab.title}
              activePath={activeTab.filePath}
              isDirty={activeTab.isDirty}
              navLayout={navLayout}
              sidebarOpen={sidebarOpen}
              onToggleSidebar={() =>
                setSidebarOpen((prev) => {
                  const next = !prev;
                  try {
                    localStorage.setItem("notawa_sidebar_open", String(next));
                  } catch {}
                  return next;
                })
              }
            />

            <div className="flex flex-1 min-h-0 overflow-hidden">
              {navLayout === "sidebar" && sidebarOpen && (
                <SidebarTabs
                  tabs={tabs}
                  activeTabId={activeTab.id}
                  width={sidebarWidth}
                  onWidthChange={(w) => {
                    setSidebarWidth(w);
                    try {
                      localStorage.setItem("notawa_sidebar_width", String(w));
                    } catch {}
                  }}
                  theme={theme}
                  isDarkResolved={isDarkResolved}
                  onSelectTab={setActiveTabId}
                  onCloseTab={handleRequestCloseTab}
                  onNewTab={handleNewTab}
                  onNewNoteTab={handleNewNoteTab}
                  onOpenFiles={handleOpenFiles}
                  onCycleTheme={() =>
                    setTheme((prev) => {
                      const idx = THEME_CYCLE.indexOf(prev);
                      return THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
                    })
                  }
                  onReorderTabs={handleReorderTabs}
                  onOpenSettings={() => setSettingsOpen(true)}
                />
              )}

              <div className="flex flex-1 min-w-0 flex-col overflow-hidden bg-background">
                {navLayout === "tabs" && (
                  <TabBar
                    tabs={tabs}
                    activeTabId={activeTab.id}
                    onSelectTab={setActiveTabId}
                    onCloseTab={handleRequestCloseTab}
                    onNewTab={handleNewTab}
                    onReorderTabs={handleReorderTabs}
                  />
                )}

                <Toolbar
                  activeTitle={activeTab.title}
                  fileType={activeTab.fileType}
                  viewMode={activeTab.viewMode}
                  isDirty={activeTab.isDirty}
                  wordWrap={wordWrap}
                  navLayout={navLayout}
                  sidebarOpen={sidebarOpen}
                  isDarkResolved={isDarkResolved}
                  onToggleSidebar={() =>
                    setSidebarOpen((prev) => {
                      const next = !prev;
                      try {
                        localStorage.setItem("notawa_sidebar_open", String(next));
                      } catch {}
                      return next;
                    })
                  }
                  onOpenFiles={handleOpenFiles}
                  onCycleTheme={() =>
                    setTheme((prev) => {
                      const idx = THEME_CYCLE.indexOf(prev);
                      return THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
                    })
                  }
                  onSave={() => handleSaveTab(activeTab)}
                  onSaveAs={() => handleSaveAsTab(activeTab)}
                  onChangeViewMode={handleChangeViewMode}
                  onFormatJson={handleFormatJson}
                  onFindReplace={() => editorRef.current?.openFindReplace()}
                  onToggleWordWrap={() => setWordWrap((w) => !w)}
                  onOpenSettings={() => setSettingsOpen(true)}
                />

                <main
                  id="main-workspace"
                  ref={mainRef}
                  tabIndex={-1}
                  className="relative flex-1 overflow-hidden focus:outline-none"
                >
              {isDualDocType && activeTab.viewMode === "split" ? (
                <div className="grid h-full grid-cols-2 divide-x divide-border">
                  <div className="h-full overflow-hidden">
                    <CodeEditor
                      ref={editorRef}
                      value={activeNoteDoc ? activeNoteDoc.markdown : activeTab.content}
                      fileType={activeTab.fileType}
                      resolvedTheme={resolvedTheme}
                      wordWrap={wordWrap}
                      showLineNumbers={showLineNumbers}
                      onChange={(val) =>
                        activeTab.fileType === "note"
                          ? handleNoteMarkdownChange(activeTab.id, val)
                          : handleContentChange(activeTab.id, val)
                      }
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
                      content={activeNoteDoc ? activeNoteDoc.markdown : activeTab.content}
                      supportsImages={activeTab.fileType === "note"}
                      noteAssets={activeNoteDoc?.images}
                      onAddNoteAsset={
                        activeTab.fileType === "note"
                          ? (asset) => handleAddNoteAsset(activeTab.id, asset)
                          : undefined
                      }
                      onChange={(val) =>
                        activeTab.fileType === "note"
                          ? handleNoteMarkdownChange(activeTab.id, val)
                          : handleContentChange(activeTab.id, val)
                      }
                      onScrollRatioChange={(ratio) => editorRef.current?.setScrollRatio(ratio)}
                    />
                  </div>
                </div>
              ) : isDualDocType && activeTab.viewMode === "preview" ? (
                <MarkdownPreview
                  ref={previewRef}
                  content={activeNoteDoc ? activeNoteDoc.markdown : activeTab.content}
                  supportsImages={activeTab.fileType === "note"}
                  noteAssets={activeNoteDoc?.images}
                  onAddNoteAsset={
                    activeTab.fileType === "note"
                      ? (asset) => handleAddNoteAsset(activeTab.id, asset)
                      : undefined
                  }
                  onChange={(val) =>
                    activeTab.fileType === "note"
                      ? handleNoteMarkdownChange(activeTab.id, val)
                      : handleContentChange(activeTab.id, val)
                  }
                />
              ) : activeTab.fileType === "html" && activeTab.viewMode === "split" ? (
                <div className="grid h-full grid-cols-2 divide-x divide-border">
                  <div className="h-full overflow-hidden">
                    <CodeEditor
                      ref={editorRef}
                      value={activeTab.content}
                      fileType="html"
                      resolvedTheme={resolvedTheme}
                      wordWrap={wordWrap}
                      showLineNumbers={showLineNumbers}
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
                    />
                  </div>
                  <div className="h-full overflow-hidden">
                    <HtmlPreview
                      content={activeTab.content}
                      isDarkResolved={isDarkResolved}
                      onJumpToCode={() => handleChangeViewMode("text")}
                    />
                  </div>
                </div>
              ) : activeTab.fileType === "html" && activeTab.viewMode === "preview" ? (
                <HtmlPreview
                  content={activeTab.content}
                  isDarkResolved={isDarkResolved}
                  onJumpToCode={() => handleChangeViewMode("text")}
                />
              ) : activeTab.fileType === "svg" && activeTab.viewMode === "split" ? (
                <div className="grid h-full grid-cols-2 divide-x divide-border">
                  <div className="h-full overflow-hidden">
                    <CodeEditor
                      ref={editorRef}
                      value={activeTab.content}
                      fileType="svg"
                      resolvedTheme={resolvedTheme}
                      wordWrap={wordWrap}
                      showLineNumbers={showLineNumbers}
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
                    />
                  </div>
                  <div className="h-full overflow-hidden">
                    <SvgPreview
                      content={activeTab.content}
                      onJumpToCode={() => handleChangeViewMode("text")}
                    />
                  </div>
                </div>
              ) : activeTab.fileType === "svg" && activeTab.viewMode === "preview" ? (
                <SvgPreview
                  content={activeTab.content}
                  onJumpToCode={() => handleChangeViewMode("text")}
                />
              ) : (activeTab.fileType === "csv" ||
                  activeTab.fileType === "json" ||
                  activeTab.fileType === "excel") &&
                activeTab.viewMode === "table" ? (
                <DataTableView
                  fileType={activeTab.fileType}
                  tableData={tableData}
                  isParsing={isParsingTable}
                  jsonPath={jsonPath}
                  onChangeJsonPath={setJsonPath}
                  onSelectSheet={setSheetIndex}
                  onAddSheet={activeTab.fileType === "excel" ? handleAddExcelSheet : undefined}
                  onCellCommit={handleTableCellCommit}
                  onHeaderCommit={
                    activeTab.fileType === "csv" || activeTab.fileType === "excel"
                      ? handleTableHeaderCommit
                      : undefined
                  }
                  onAddRow={handleTableAddRow}
                  onAddColumn={
                    activeTab.fileType === "csv" || activeTab.fileType === "excel"
                      ? handleTableAddColumn
                      : undefined
                  }
                  onDeleteRow={
                    activeTab.fileType === "csv" || activeTab.fileType === "excel"
                      ? handleTableDeleteRow
                      : undefined
                  }
                  onCreateStarterTable={
                    activeTab.fileType === "csv" || activeTab.fileType === "excel"
                      ? handleTableCreateStarter
                      : undefined
                  }
                  onJumpToTextError={handleJumpToTextError}
                />
              ) : (
                <CodeEditor
                  ref={editorRef}
                  value={activeNoteDoc ? activeNoteDoc.markdown : activeTab.content}
                  fileType={activeTab.fileType}
                  resolvedTheme={resolvedTheme}
                  wordWrap={wordWrap}
                  showLineNumbers={showLineNumbers}
                  onChange={(val) =>
                    activeTab.fileType === "note"
                      ? handleNoteMarkdownChange(activeTab.id, val)
                      : handleContentChange(activeTab.id, val)
                  }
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

                {showStatusBar && (
                  <StatusBar tab={activeTab} onChangeFileType={handleChangeFileType} />
                )}
              </div>
            </div>
          </>
        )}

        {/* Drag and Drop Overlay */}
        {isDraggingOver && (
          <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/90 border-2 border-dashed border-primary m-2 rounded-xl">
            <div className="rounded-lg bg-card px-5 py-3 shadow-lg border border-border text-xs font-medium text-foreground">
              {activeTab?.fileType === "note"
                ? "Drop images to embed into your .note, or files to open"
                : "Drop files to open in Notawa"}
            </div>
          </div>
        )}

        {/* Branded First-Run Setup Screen */}
        <SetupWizard
          open={setupOpen}
          theme={theme}
          onThemeChange={setTheme}
          winStatus={winStatus}
          onToggleContextMenu={handleToggleContextMenu}
          onRegisterDefaultApp={handleRegisterDefaultApp}
          onComplete={() => {
            setSetupCompleted(true);
            setSetupOpen(false);
          }}
        />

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
          navLayout={navLayout}
          onNavLayoutChange={setNavLayout}
          fontSize={fontSize}
          onFontSizeChange={setFontSize}
          editorFontFamily={editorFontFamily}
          onEditorFontFamilyChange={setEditorFontFamily}
          editorLineHeight={editorLineHeight}
          onEditorLineHeightChange={setEditorLineHeight}
          showLineNumbers={showLineNumbers}
          onShowLineNumbersChange={setShowLineNumbers}
          showStatusBar={showStatusBar}
          onShowStatusBarChange={setShowStatusBar}
          highContrast={highContrast}
          onHighContrastChange={setHighContrast}
          reducedMotion={reducedMotion}
          onReducedMotionChange={setReducedMotion}
          setupCompleted={setupCompleted}
          winStatus={winStatus}
          onToggleContextMenu={handleToggleContextMenu}
          onRegisterDefaultApp={handleRegisterDefaultApp}
          onOpenSetupWizard={() => setSetupOpen(true)}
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
