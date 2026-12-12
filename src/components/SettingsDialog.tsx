import React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import notawaLogo from "@/assets/notawa-logo.png";
import type { ThemePreference } from "@/types/editor";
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
}

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string }> = [
  { value: "dark", label: "Pitch black" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
];

const SHORTCUTS: Array<{ action: string; keys: string[] }> = [
  { action: "New file", keys: ["Ctrl", "N"] },
  { action: "Open file", keys: ["Ctrl", "O"] },
  { action: "Save", keys: ["Ctrl", "S"] },
  { action: "Save as", keys: ["Ctrl", "Shift", "S"] },
  { action: "Close tab", keys: ["Ctrl", "W"] },
  { action: "Find and replace", keys: ["Ctrl", "F"] },
  { action: "Select next match", keys: ["Ctrl", "D"] },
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
}) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-6">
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
                Session recovery, editor behavior, and color theme.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-5 divide-y divide-border">
          {/* Session & Editor toggles */}
          <div className="space-y-4 pb-5">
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
          </div>

          {/* Appearance */}
          <div className="py-5 space-y-2.5">
            <div className="text-xs font-medium text-foreground">Color theme</div>
            <div className="grid grid-cols-3 gap-1.5">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onThemeChange(opt.value)}
                  aria-pressed={theme === opt.value}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                    theme === opt.value
                      ? "border-primary bg-secondary text-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Shortcuts */}
          <div className="pt-5">
            <div className="text-xs font-medium text-foreground mb-2.5">
              Keyboard shortcuts
            </div>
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
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
