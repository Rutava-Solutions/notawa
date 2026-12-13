import React, { useState } from "react";
import { ExternalLink, Minus, Plus, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import notawaLogo from "@/assets/notawa-logo.png";
import type { ThemePreference, WindowsIntegrationStatus } from "@/types/editor";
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
  fontSize: number;
  onFontSizeChange: (size: number) => void;
  highContrast: boolean;
  onHighContrastChange: (value: boolean) => void;
  reducedMotion: boolean;
  onReducedMotionChange: (value: boolean) => void;
  winStatus: WindowsIntegrationStatus;
  onToggleContextMenu: (enabled: boolean) => Promise<void>;
  onRegisterDefaultApp: () => Promise<void>;
  onOpenSetupWizard: () => void;
}

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  bg: string;
  accent: string;
}> = [
  { value: "dark", label: "Dark", bg: "#000000", accent: "#e2b86b" },
  { value: "obsidian", label: "Obsidian", bg: "#090b10", accent: "#60a5fa" },
  { value: "monokai", label: "Monokai", bg: "#181615", accent: "#f59e0b" },
  { value: "light", label: "Light", bg: "#ffffff", accent: "#18181b" },
  { value: "system", label: "System", bg: "linear-gradient(135deg,#000 50%,#fff 50%)", accent: "#e2b86b" },
];

const SHORTCUTS: Array<{ action: string; keys: string[] }> = [
  { action: "New / Open / Save", keys: ["Ctrl", "N / O / S"] },
  { action: "Next / Prev tab", keys: ["Ctrl", "Tab"] },
  { action: "Find and replace", keys: ["Ctrl", "F"] },
  { action: "Multi-cursor", keys: ["Ctrl", "D"] },
  { action: "Format JSON", keys: ["Ctrl", "Shift", "F"] },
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
  fontSize,
  onFontSizeChange,
  highContrast,
  onHighContrastChange,
  reducedMotion,
  onReducedMotionChange,
  winStatus,
  onToggleContextMenu,
  onRegisterDefaultApp,
  onOpenSetupWizard,
}) => {
  const [busyWin, setBusyWin] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[86vh] overflow-y-auto p-6">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <img
              src={notawaLogo}
              alt="Notawa logo"
              className="h-8 w-8 shrink-0 rounded-lg bg-secondary p-1 object-contain outline outline-1 outline-black/10 dark:outline-white/15"
              draggable={false}
            />
            <div>
              <DialogTitle>Notawa settings</DialogTitle>
              <DialogDescription className="mt-1">
                Themes, accessibility, Windows defaults, and session recovery.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-5 divide-y divide-border">
          {/* Themes */}
          <section className="pb-5 space-y-2.5">
            <h3 className="text-xs font-semibold text-foreground">Themes</h3>
            <div className="grid grid-cols-5 gap-1.5">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onThemeChange(opt.value)}
                  aria-pressed={theme === opt.value}
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-md border px-2 py-2 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                    theme === opt.value
                      ? "border-primary bg-secondary text-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span
                    className="relative h-5 w-5 rounded-full border border-border"
                    style={{ background: opt.bg }}
                  >
                    <span
                      className="absolute right-0 bottom-0 h-2 w-2 rounded-full"
                      style={{ background: opt.accent }}
                    />
                  </span>
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Accessibility */}
          <section className="py-5 space-y-3.5">
            <h3 className="text-xs font-semibold text-foreground">Accessibility</h3>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-foreground">Editor font size</div>
                <p className="text-[11px] text-muted-foreground">
                  Adjust code and plain text size from 12px to 22px.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Decrease font size"
                  disabled={fontSize <= 12}
                  onClick={() => onFontSizeChange(Math.max(12, fontSize - 1))}
                >
                  <Minus className="h-3.5 w-3.5" />
                </Button>
                <span className="min-w-[40px] text-center font-mono text-xs tabular-nums">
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

            <label className="flex items-center justify-between gap-4 cursor-pointer">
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

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div className="space-y-0.5">
                <div className="text-xs font-medium text-foreground">Reduce motion</div>
                <p className="text-[11px] text-muted-foreground">
                  Disables UI transitions and animations inside Notawa.
                </p>
              </div>
              <Switch checked={reducedMotion} onCheckedChange={onReducedMotionChange} />
            </label>
          </section>

          {/* System Integration & Defaults */}
          <section className="py-5 space-y-3.5">
            <h3 className="text-xs font-semibold text-foreground">
              Windows integration &amp; defaults
            </h3>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div className="space-y-0.5">
                <div className="text-xs font-medium text-foreground">
                  Add &quot;Open with Notawa&quot; to right-click menu
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Registers Explorer context menu for .txt, .md, .csv, .json, .svg, .xlsx, .docx.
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

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-medium text-foreground">Default application</div>
                <p className="text-[11px] text-muted-foreground">
                  {winStatus.defaultAppRegistered
                    ? "Notawa is registered. Select it in Windows Default Apps."
                    : "Register Notawa and prompt Windows Default Apps."}
                </p>
              </div>
              <div className="flex items-center gap-2">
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
            </div>
          </section>

          {/* Session & Editor toggles */}
          <section className="py-5 space-y-3.5">
            <h3 className="text-xs font-semibold text-foreground">Session &amp; editor</h3>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div className="space-y-0.5">
                <div className="text-xs font-medium text-foreground">
                  Confirm before closing unsaved files
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  When off, Notawa exits immediately and restores unsaved edits on relaunch.
                </p>
              </div>
              <Switch checked={confirmOnClose} onCheckedChange={onConfirmOnCloseChange} />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div className="space-y-0.5">
                <div className="text-xs font-medium text-foreground">Word wrap</div>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  Wrap long lines in the text editor instead of scrolling horizontally.
                </p>
              </div>
              <Switch checked={wordWrap} onCheckedChange={onWordWrapChange} />
            </label>
          </section>

          {/* Shortcuts */}
          <section className="pt-5">
            <h3 className="text-xs font-semibold text-foreground mb-2.5">
              Keyboard shortcuts
            </h3>
            <div className="space-y-1.5">
              {SHORTCUTS.map((item) => (
                <div
                  key={item.action}
                  className="flex items-center justify-between text-[11px] text-muted-foreground"
                >
                  <span>{item.action}</span>
                  <span className="flex items-center gap-1">
                    {item.keys.map((k) => (
                      <kbd
                        key={k}
                        className="rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-foreground/90"
                      >
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
};
