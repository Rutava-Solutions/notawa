import React, { useRef, useState } from "react";
import {
  Accessibility,
  Check,
  ExternalLink,
  Keyboard,
  Minus,
  Monitor,
  Palette,
  Plus,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import notawaLogo from "@/assets/notawa-logo.png";
import type {
  EditorFontFamily,
  EditorLineHeight,
  NavLayout,
  ThemePreference,
  WindowsIntegrationStatus,
} from "@/types/editor";
import { cn } from "@/lib/utils";

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  confirmOnClose: boolean;
  onConfirmOnCloseChange: (value: boolean) => void;
  wordWrap: boolean;
  onWordWrapChange: (value: boolean) => void;
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  navLayout: NavLayout;
  onNavLayoutChange: (layout: NavLayout) => void;
  fontSize: number;
  onFontSizeChange: (size: number) => void;
  editorFontFamily: EditorFontFamily;
  onEditorFontFamilyChange: (family: EditorFontFamily) => void;
  editorLineHeight: EditorLineHeight;
  onEditorLineHeightChange: (height: EditorLineHeight) => void;
  showLineNumbers: boolean;
  onShowLineNumbersChange: (value: boolean) => void;
  showStatusBar: boolean;
  onShowStatusBarChange: (value: boolean) => void;
  highContrast: boolean;
  onHighContrastChange: (value: boolean) => void;
  reducedMotion: boolean;
  onReducedMotionChange: (value: boolean) => void;
  setupCompleted: boolean;
  winStatus: WindowsIntegrationStatus;
  onToggleContextMenu: (enabled: boolean) => Promise<void>;
  onRegisterDefaultApp: () => Promise<void>;
  onOpenSetupWizard: () => void;
}

type SettingsSectionId =
  | "appearance"
  | "accessibility"
  | "editor"
  | "windows"
  | "shortcuts";

const NAV_SECTIONS: Array<{
  id: SettingsSectionId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "appearance",
    label: "Appearance",
    description: "Workspace color themes and editor typography.",
    icon: Palette,
  },
  {
    id: "accessibility",
    label: "Accessibility",
    description: "Contrast, reduced motion, and assistive focus settings.",
    icon: Accessibility,
  },
  {
    id: "editor",
    label: "Editor & Recovery",
    description: "Wrapping, tab close confirmations, and Hot Exit behavior.",
    icon: SlidersHorizontal,
  },
  {
    id: "windows",
    label: "Windows & Files",
    description: "Explorer right-click integration, defaults, and formats.",
    icon: Monitor,
  },
  {
    id: "shortcuts",
    label: "Shortcuts",
    description: "Keyboard bindings for files, tabs, and editing.",
    icon: Keyboard,
  },
];

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  bg: string;
  chrome: string;
  border: string;
  accent: string;
  fg: string;
  muted: string;
}> = [
  {
    value: "dark",
    label: "Dark",
    bg: "#000000",
    chrome: "#0a0a0c",
    border: "#1f1f24",
    accent: "#e2b86b",
    fg: "#f4f4f5",
    muted: "#52525b",
  },
  {
    value: "obsidian",
    label: "Obsidian",
    bg: "#090b10",
    chrome: "#0f131c",
    border: "#222938",
    accent: "#60a5fa",
    fg: "#eef2ff",
    muted: "#475569",
  },
  {
    value: "monokai",
    label: "Monokai",
    bg: "#181615",
    chrome: "#211d1b",
    border: "#36302c",
    accent: "#f59e0b",
    fg: "#fafaf9",
    muted: "#78716c",
  },
  {
    value: "light",
    label: "Light",
    bg: "#ffffff",
    chrome: "#f4f4f6",
    border: "#e4e4e7",
    accent: "#18181b",
    fg: "#111113",
    muted: "#a1a1aa",
  },
  {
    value: "system",
    label: "System",
    bg: "#09090b",
    chrome: "#141417",
    border: "#27272a",
    accent: "#e2b86b",
    fg: "#f4f4f5",
    muted: "#71717a",
  },
];

const FONT_FAMILY_OPTIONS: Array<{ value: EditorFontFamily; label: string; sampleFont: string }> = [
  {
    value: "mono",
    label: "JetBrains Mono",
    sampleFont: "var(--font-mono)",
  },
  {
    value: "cascadia",
    label: "Cascadia Code",
    sampleFont: "'Cascadia Code', Consolas, monospace",
  },
  {
    value: "sans",
    label: "Clean Sans",
    sampleFont: "var(--font-sans)",
  },
];

const LINE_HEIGHT_OPTIONS: Array<{ value: EditorLineHeight; label: string; ratio: string }> = [
  { value: "compact", label: "Compact", ratio: "1.45" },
  { value: "comfortable", label: "Comfortable", ratio: "1.62" },
  { value: "relaxed", label: "Relaxed", ratio: "1.85" },
];

const SHORTCUT_GROUPS: Array<{
  group: string;
  items: Array<{ action: string; keys: string[] }>;
}> = [
  {
    group: "Files & Window",
    items: [
      { action: "New file", keys: ["Ctrl", "N"] },
      { action: "New .note (text & images)", keys: ["Ctrl", "Shift", "N"] },
      { action: "Open files", keys: ["Ctrl", "O"] },
      { action: "Save / Save As", keys: ["Ctrl", "S / Shift+S"] },
      { action: "Open Settings", keys: ["Ctrl", ","] },
    ],
  },
  {
    group: "Tabs & Layout",
    items: [
      { action: "Toggle sidebar", keys: ["Ctrl", "B"] },
      { action: "Reorder tabs (drag or keys)", keys: ["Alt", "Shift", "Arrows"] },
      { action: "Next / Previous tab", keys: ["Ctrl", "Tab"] },
      { action: "Jump to tab 1–9", keys: ["Ctrl", "1–9"] },
      { action: "Close active tab", keys: ["Ctrl", "W"] },
    ],
  },
  {
    group: "Editing & Data",
    items: [
      { action: "Find and replace", keys: ["Ctrl", "F"] },
      { action: "Multi-cursor select", keys: ["Ctrl", "D"] },
      { action: "Format JSON", keys: ["Ctrl", "Shift", "F"] },
    ],
  },
];

const SUPPORTED_EXTENSIONS = [
  ".txt",
  ".log",
  ".md",
  ".markdown",
  ".note",
  ".html",
  ".htm",
  ".csv",
  ".tsv",
  ".json",
  ".svg",
  ".xlsx",
  ".xls",
  ".docx",
  ".doc",
];

export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  open,
  onOpenChange,
  confirmOnClose,
  onConfirmOnCloseChange,
  wordWrap,
  onWordWrapChange,
  theme,
  onThemeChange,
  navLayout,
  onNavLayoutChange,
  fontSize,
  onFontSizeChange,
  editorFontFamily,
  onEditorFontFamilyChange,
  editorLineHeight,
  onEditorLineHeightChange,
  showLineNumbers,
  onShowLineNumbersChange,
  showStatusBar,
  onShowStatusBarChange,
  highContrast,
  onHighContrastChange,
  reducedMotion,
  onReducedMotionChange,
  setupCompleted,
  winStatus,
  onToggleContextMenu,
  onRegisterDefaultApp,
  onOpenSetupWizard,
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>("appearance");
  const [busyWin, setBusyWin] = useState(false);
  const navRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const currentMeta =
    NAV_SECTIONS.find((s) => s.id === activeSection) ?? NAV_SECTIONS[0];

  const handleNavKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      const nextIdx = (idx + 1) % NAV_SECTIONS.length;
      setActiveSection(NAV_SECTIONS[nextIdx].id);
      navRefs.current[nextIdx]?.focus();
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      const prevIdx = (idx - 1 + NAV_SECTIONS.length) % NAV_SECTIONS.length;
      setActiveSection(NAV_SECTIONS[prevIdx].id);
      navRefs.current[prevIdx]?.focus();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl overflow-hidden p-0">
        <div className="flex max-h-[86vh] h-[600px] flex-col md:flex-row">
          {/* Left Settings Sidebar */}
          <aside className="flex w-full shrink-0 flex-col justify-between border-b border-border bg-[var(--chrome)] p-3 md:w-56 md:border-r md:border-b-0">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5 px-2 pt-1">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/30 bg-background">
                  <img
                    src={notawaLogo}
                    alt="Notawa logo"
                    className="h-4.5 w-4.5 object-contain"
                    draggable={false}
                  />
                </div>
                <div className="min-w-0">
                  <DialogTitle className="text-sm font-semibold leading-tight">
                    Settings
                  </DialogTitle>
                  <DialogDescription className="text-[11px] leading-tight mt-0.5">
                    Notawa v0.1.1
                  </DialogDescription>
                </div>
              </div>

              <nav
                role="tablist"
                aria-orientation="vertical"
                aria-label="Settings categories"
                className="flex flex-row gap-1 overflow-x-auto pb-1 md:flex-col md:overflow-x-visible md:pb-0"
              >
                {NAV_SECTIONS.map((section, idx) => {
                  const Icon = section.icon;
                  const active = section.id === activeSection;
                  return (
                    <button
                      key={section.id}
                      ref={(el) => {
                        navRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setActiveSection(section.id)}
                      onKeyDown={(e) => handleNavKeyDown(e, idx)}
                      className={cn(
                        "flex shrink-0 items-center gap-2.5 rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                        active
                          ? "border-border bg-secondary text-foreground shadow-2xs"
                          : "border-transparent text-muted-foreground hover:bg-secondary/50 hover:text-foreground"
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-3.5 w-3.5 shrink-0",
                          active ? "text-primary" : "text-muted-foreground"
                        )}
                      />
                      <span className="truncate">{section.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="hidden md:flex items-center justify-between border-t border-border/80 px-2 pt-3 text-[11px] text-muted-foreground">
              <span>Offline Local Core</span>
              <span>Freeware</span>
            </div>
          </aside>

          {/* Right Settings Panel */}
          <div className="flex-1 overflow-y-auto bg-background p-5 pr-8 sm:p-6 sm:pr-10">
            <div className="mb-4 border-b border-border pb-3">
              <h2 className="text-base font-semibold text-foreground">{currentMeta.label}</h2>
              <p className="mt-1 text-xs text-muted-foreground">{currentMeta.description}</p>
            </div>

            {activeSection === "appearance" && (
              <div className="notawa-panel-enter space-y-5">
                <section className="space-y-2.5">
                  <div className="text-xs font-semibold text-foreground">Workspace theme</div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {THEME_OPTIONS.map((opt) => {
                      const active = theme === opt.value;
                      const isSystem = opt.value === "system";
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => onThemeChange(opt.value)}
                          aria-pressed={active}
                          className={cn(
                            "group relative flex flex-col overflow-hidden rounded-lg border text-left transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                            active
                              ? "border-primary bg-secondary/70 text-foreground shadow-xs"
                              : "border-border bg-card/40 text-muted-foreground hover:border-border/90 hover:bg-secondary/35 hover:text-foreground"
                          )}
                        >
                          {/* Miniature Skeleton Preview */}
                          <div
                            className="relative h-13 w-full overflow-hidden border-b border-border/60 p-1.5"
                            style={{
                              background: isSystem
                                ? "linear-gradient(120deg, #09090b 52%, #ffffff 52%)"
                                : opt.bg,
                            }}
                          >
                            {/* Mini Titlebar */}
                            <div
                              className="mb-1 flex h-2.5 items-center justify-between rounded-xs px-1"
                              style={{
                                background: isSystem ? "rgba(128,128,136,0.22)" : opt.chrome,
                                border: `1px solid ${isSystem ? "rgba(128,128,136,0.28)" : opt.border}`,
                              }}
                            >
                              <div className="flex items-center gap-0.5">
                                <span
                                  className="h-1 w-1 rounded-full"
                                  style={{ background: opt.accent }}
                                />
                                <span
                                  className="h-1 w-4 rounded-full opacity-55"
                                  style={{ background: opt.muted }}
                                />
                              </div>
                              <div className="flex gap-0.5">
                                <span
                                  className="h-1 w-1 rounded-full opacity-50"
                                  style={{ background: opt.muted }}
                                />
                                <span
                                  className="h-1 w-1 rounded-full opacity-50"
                                  style={{ background: opt.muted }}
                                />
                              </div>
                            </div>

                            {/* Mini Workspace Body */}
                            <div className="flex h-[calc(100%-0.85rem)] gap-1">
                              <div
                                className="flex w-7 shrink-0 flex-col gap-1 rounded-xs p-1"
                                style={{
                                  background: isSystem ? "rgba(20,20,24,0.85)" : opt.chrome,
                                  border: `1px solid ${isSystem ? "rgba(128,128,136,0.25)" : opt.border}`,
                                }}
                              >
                                <span
                                  className="h-1 w-full rounded-full"
                                  style={{ background: opt.accent }}
                                />
                                <span
                                  className="h-1 w-4/5 rounded-full opacity-45"
                                  style={{ background: opt.muted }}
                                />
                                <span
                                  className="h-1 w-3/4 rounded-full opacity-35"
                                  style={{ background: opt.muted }}
                                />
                              </div>
                              <div className="flex flex-1 flex-col justify-center gap-1 rounded-xs px-1.5 py-0.5">
                                <span
                                  className="h-1.5 w-3/5 rounded-full"
                                  style={{ background: isSystem ? "#e4e4e7" : opt.fg }}
                                />
                                <span
                                  className="h-1 w-4/5 rounded-full opacity-70"
                                  style={{ background: opt.accent }}
                                />
                                <span
                                  className="h-1 w-2/3 rounded-full opacity-45"
                                  style={{ background: opt.muted }}
                                />
                              </div>
                            </div>
                          </div>

                          {/* Card Footer Label */}
                          <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                            <span className="text-xs font-medium">{opt.label}</span>
                            {active && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-3">
                  <div className="text-xs font-semibold text-foreground">Navigation layout</div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      aria-pressed={navLayout === "sidebar"}
                      onClick={() => onNavLayoutChange("sidebar")}
                      className={cn(
                        "flex items-center gap-3 rounded-lg border p-3 text-left transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                        navLayout === "sidebar"
                          ? "border-primary bg-secondary/70 text-foreground"
                          : "border-border bg-card/30 text-muted-foreground hover:bg-secondary/35 hover:text-foreground"
                      )}
                    >
                      {/* Mini Sidebar Skeleton */}
                      <div className="flex h-10 w-14 shrink-0 overflow-hidden rounded border border-border bg-background p-1 gap-1">
                        <div className="flex w-4 flex-col gap-0.5 rounded-xs bg-[var(--chrome)] p-0.5">
                          <span className="h-1 w-full rounded-full bg-primary" />
                          <span className="h-1 w-full rounded-full bg-muted-foreground/40" />
                          <span className="h-1 w-2/3 rounded-full bg-muted-foreground/30" />
                        </div>
                        <div className="flex-1 space-y-1 p-0.5">
                          <span className="block h-1 w-full rounded-full bg-foreground/70" />
                          <span className="block h-1 w-3/4 rounded-full bg-muted-foreground/40" />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-foreground">Sidebar view</span>
                          {navLayout === "sidebar" && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground leading-snug">
                          Open tabs grouped vertically on the left.
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      aria-pressed={navLayout === "tabs"}
                      onClick={() => onNavLayoutChange("tabs")}
                      className={cn(
                        "flex items-center gap-3 rounded-lg border p-3 text-left transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                        navLayout === "tabs"
                          ? "border-primary bg-secondary/70 text-foreground"
                          : "border-border bg-card/30 text-muted-foreground hover:bg-secondary/35 hover:text-foreground"
                      )}
                    >
                      {/* Mini Top Tab Bar Skeleton */}
                      <div className="flex h-10 w-14 shrink-0 flex-col overflow-hidden rounded border border-border bg-background p-1 gap-1">
                        <div className="flex h-2.5 items-center gap-0.5 rounded-xs bg-[var(--chrome)] px-0.5">
                          <span className="h-1.5 w-4 rounded-xs bg-primary/85" />
                          <span className="h-1.5 w-4 rounded-xs bg-muted-foreground/35" />
                          <span className="h-1.5 w-2 rounded-xs bg-muted-foreground/25" />
                        </div>
                        <div className="flex-1 space-y-1 p-0.5">
                          <span className="block h-1 w-full rounded-full bg-foreground/70" />
                          <span className="block h-1 w-4/5 rounded-full bg-muted-foreground/40" />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-foreground">Tab bar view</span>
                          {navLayout === "tabs" && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground leading-snug">
                          Classic horizontal tab strip across the top.
                        </p>
                      </div>
                    </button>
                  </div>
                </section>

                <section className="rounded-lg border border-border bg-card/30 divide-y divide-border">
                  <div className="flex items-center justify-between gap-4 p-4">
                    <div>
                      <div className="text-xs font-medium text-foreground">Editor font size</div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Applies to code, Markdown source, and plain text views (12px–22px).
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="icon"
                        variant="outline"
                        aria-label="Decrease font size"
                        disabled={fontSize <= 12}
                        onClick={() => onFontSizeChange(Math.max(12, fontSize - 1))}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </Button>
                      <span className="w-12 text-center font-mono text-xs tabular-nums text-foreground">
                        {fontSize}px
                      </span>
                      <Button
                        size="icon"
                        variant="outline"
                        aria-label="Increase font size"
                        disabled={fontSize >= 22}
                        onClick={() => onFontSizeChange(Math.min(22, fontSize + 1))}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <div className="text-xs font-medium text-foreground">Editor typeface</div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Choose monospace coding typography or clean sans-serif writing.
                      </p>
                    </div>
                    <div
                      role="group"
                      aria-label="Editor typeface"
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background p-0.5"
                    >
                      {FONT_FAMILY_OPTIONS.map((f) => (
                        <button
                          key={f.value}
                          type="button"
                          aria-pressed={editorFontFamily === f.value}
                          onClick={() => onEditorFontFamilyChange(f.value)}
                          className={cn(
                            "rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                            editorFontFamily === f.value
                              ? "bg-secondary text-foreground"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <div className="text-xs font-medium text-foreground">Line spacing</div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Adjust vertical breathing room between editor lines.
                      </p>
                    </div>
                    <div
                      role="group"
                      aria-label="Line spacing"
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-background p-0.5"
                    >
                      {LINE_HEIGHT_OPTIONS.map((lh) => (
                        <button
                          key={lh.value}
                          type="button"
                          aria-pressed={editorLineHeight === lh.value}
                          onClick={() => onEditorLineHeightChange(lh.value)}
                          className={cn(
                            "rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer",
                            editorLineHeight === lh.value
                              ? "bg-secondary text-foreground"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {lh.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-4 p-4 cursor-pointer">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-foreground">
                        Show editor line numbers
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Display line numbers and fold gutter alongside editor content.
                      </p>
                    </div>
                    <Switch checked={showLineNumbers} onCheckedChange={onShowLineNumbersChange} />
                  </label>

                  <label className="flex items-center justify-between gap-4 p-4 cursor-pointer">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-foreground">
                        Show bottom status bar
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Show cursor position, encoding, file size, and quick format switcher.
                      </p>
                    </div>
                    <Switch checked={showStatusBar} onCheckedChange={onShowStatusBarChange} />
                  </label>

                  <div className="p-4">
                    <div className="text-[11px] text-muted-foreground mb-1.5">Live typography sample</div>
                    <div
                      style={{
                        fontSize: `${fontSize}px`,
                        fontFamily:
                          FONT_FAMILY_OPTIONS.find((f) => f.value === editorFontFamily)
                            ?.sampleFont ?? "var(--font-mono)",
                        lineHeight:
                          LINE_HEIGHT_OPTIONS.find((l) => l.value === editorLineHeight)?.ratio ??
                          "1.62",
                      }}
                      className="rounded-md border border-border bg-background px-3 py-2 text-foreground truncate"
                    >
                      const notawa = &quot;fast, offline &amp; readable&quot;;
                    </div>
                  </div>
                </section>
              </div>
            )}

            {activeSection === "accessibility" && (
              <div className="space-y-4">
                <div className="rounded-lg border border-border bg-card/30 divide-y divide-border">
                  <label className="flex items-center justify-between gap-4 p-4 cursor-pointer">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-foreground">
                        High-contrast borders &amp; focus rings
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Thickens keyboard focus outlines and sharpens divider contrast.
                      </p>
                    </div>
                    <Switch checked={highContrast} onCheckedChange={onHighContrastChange} />
                  </label>

                  <label className="flex items-center justify-between gap-4 p-4 cursor-pointer">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-foreground">Reduce motion</div>
                      <p className="text-[11px] text-muted-foreground">
                        Disables UI transitions and animations inside Notawa.
                      </p>
                    </div>
                    <Switch checked={reducedMotion} onCheckedChange={onReducedMotionChange} />
                  </label>
                </div>

                <div className="rounded-lg border border-border bg-card/30 p-4 text-xs text-muted-foreground space-y-1.5">
                  <div className="font-medium text-foreground">Keyboard &amp; Screen-Reader Navigation</div>
                  <p className="text-[11px] leading-relaxed">
                    Use <kbd className="rounded border border-border bg-card px-1 font-mono text-foreground">Tab</kbd> on page start for the Skip-to-Editor link,{" "}
                    <kbd className="rounded border border-border bg-card px-1 font-mono text-foreground">ArrowUp</kbd>/<kbd className="rounded border border-border bg-card px-1 font-mono text-foreground">ArrowDown</kbd> inside the open tabs sidebar, and live ARIA status announcements on save and open.
                  </p>
                </div>
              </div>
            )}

            {activeSection === "editor" && (
              <div className="space-y-4">
                <div className="rounded-lg border border-border bg-card/30 divide-y divide-border">
                  <label className="flex items-center justify-between gap-4 p-4 cursor-pointer">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-foreground">Word wrap</div>
                      <p className="text-[11px] text-muted-foreground">
                        Soft-wrap long lines inside the CodeMirror source editor.
                      </p>
                    </div>
                    <Switch checked={wordWrap} onCheckedChange={onWordWrapChange} />
                  </label>

                  <label className="flex items-center justify-between gap-4 p-4 cursor-pointer">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-foreground">
                        Confirm before closing dirty tabs
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        When off (Hot Exit), unsaved drafts restore automatically on next launch.
                      </p>
                    </div>
                    <Switch checked={confirmOnClose} onCheckedChange={onConfirmOnCloseChange} />
                  </label>
                </div>
              </div>
            )}

            {activeSection === "windows" && (
              <div className="space-y-4">
                <div className="rounded-lg border border-border bg-card/30 divide-y divide-border">
                  <label className="flex items-center justify-between gap-4 p-4 cursor-pointer">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-foreground">
                        Add &quot;Open with Notawa&quot; to Explorer right-click menu
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {winStatus.supported
                          ? "Registers user-level context menu actions without administrator UAC."
                          : "Available when running the Windows desktop binary."}
                      </p>
                    </div>
                    <Switch
                      disabled={!winStatus.supported || busyWin}
                      checked={winStatus.contextMenuEnabled}
                      onCheckedChange={async (checked) => {
                        setBusyWin(true);
                        try {
                          await onToggleContextMenu(checked);
                        } finally {
                          setBusyWin(false);
                        }
                      }}
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-foreground">Default application</div>
                      <p className="text-[11px] text-muted-foreground">
                        {winStatus.defaultAppRegistered
                          ? "Notawa is registered. Select it inside Windows Default Apps."
                          : "Register Notawa and launch Windows Default Apps settings."}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!winStatus.supported || busyWin}
                      onClick={async () => {
                        setBusyWin(true);
                        try {
                          await onRegisterDefaultApp();
                        } finally {
                          setBusyWin(false);
                        }
                      }}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Set as default
                    </Button>
                  </div>

                  {!setupCompleted && (
                    <div className="flex items-center justify-between gap-3 p-4">
                      <div className="space-y-0.5">
                        <div className="text-xs font-medium text-foreground">
                          Onboarding &amp; setup wizard
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          Complete the guided first-run theme &amp; Windows integration setup.
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          onOpenChange(false);
                          onOpenSetupWizard();
                        }}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Setup screen
                      </Button>
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-card/30 p-4 space-y-2">
                  <div className="text-xs font-medium text-foreground">Supported file types</div>
                  <div className="flex flex-wrap gap-1.5">
                    {SUPPORTED_EXTENSIONS.map((ext) => (
                      <span
                        key={ext}
                        className="rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                      >
                        {ext}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeSection === "shortcuts" && (
              <div className="space-y-4">
                {SHORTCUT_GROUPS.map((group) => (
                  <div
                    key={group.group}
                    className="rounded-lg border border-border bg-card/30 overflow-hidden"
                  >
                    <div className="border-b border-border bg-muted/40 px-4 py-2 text-[11px] font-semibold text-foreground">
                      {group.group}
                    </div>
                    <div className="divide-y divide-border/70">
                      {group.items.map((item) => (
                        <div
                          key={item.action}
                          className="flex items-center justify-between px-4 py-2.5 text-xs"
                        >
                          <span className="text-muted-foreground">{item.action}</span>
                          <div className="flex items-center gap-1">
                            {item.keys.map((k) => (
                              <kbd
                                key={k}
                                className="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-foreground"
                              >
                                {k}
                              </kbd>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
