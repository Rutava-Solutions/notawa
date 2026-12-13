import React, { useState } from "react";
import { Check, ExternalLink, MousePointerClick, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import notawaLogo from "@/assets/notawa-logo.png";
import { cn } from "@/lib/utils";
import type { ThemePreference, WindowsIntegrationStatus } from "@/types/editor";

interface SetupWizardProps {
  open: boolean;
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  winStatus: WindowsIntegrationStatus;
  onToggleContextMenu: (enabled: boolean) => Promise<void>;
  onRegisterDefaultApp: () => Promise<void>;
  onComplete: () => void;
}

const THEME_SWATCHES: Array<{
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

export const SetupWizard: React.FC<SetupWizardProps> = ({
  open,
  theme,
  onThemeChange,
  winStatus,
  onToggleContextMenu,
  onRegisterDefaultApp,
  onComplete,
}) => {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-wizard-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-2xl">
        {/* Top Brand Banner (Discord-style setup header) */}
        <div className="flex flex-col items-center border-b border-border bg-[var(--chrome)] px-6 pt-7 pb-5 text-center">
          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-background shadow-md">
            <img
              src={notawaLogo}
              alt="Notawa"
              className="h-11 w-11 object-contain"
              draggable={false}
            />
          </div>
          <h1
            id="setup-wizard-title"
            className="text-lg font-semibold tracking-tight text-foreground"
          >
            Welcome to Notawa
          </h1>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            Fast, zero-bloat reader and dual-view editor by Rutava Solutions. Let&apos;s tailor
            your workspace in a few seconds.
          </p>

          {/* Progress steps */}
          <div className="mt-4 flex items-center gap-2" aria-label="Setup steps">
            {[0, 1, 2].map((idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStep(idx as 0 | 1 | 2)}
                aria-label={`Step ${idx + 1}`}
                aria-current={step === idx ? "step" : undefined}
                className={cn(
                  "h-1.5 rounded-full transition-all cursor-pointer",
                  step === idx ? "w-8 bg-primary" : "w-3 bg-border hover:bg-muted-foreground"
                )}
              />
            ))}
          </div>
        </div>

        {/* Step body */}
        <div className="p-6">
          {step === 0 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Choose your color theme</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Preview live right now. You can change themes anytime in Settings.
                </p>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {THEME_SWATCHES.map((item) => {
                  const selected = theme === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => onThemeChange(item.value)}
                      aria-pressed={selected}
                      className={cn(
                        "flex flex-col items-center gap-2 rounded-lg border p-2.5 text-xs transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                        selected
                          ? "border-primary bg-secondary text-foreground font-medium"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span
                        className="relative h-7 w-7 rounded-full border border-border/80"
                        style={{ background: item.bg }}
                      >
                        <span
                          className="absolute right-0.5 bottom-0.5 h-2.5 w-2.5 rounded-full border border-black/30"
                          style={{ background: item.accent }}
                        />
                      </span>
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Windows right-click &amp; default app
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Applies to supported formats: <code>.txt</code>, <code>.md</code>,{" "}
                  <code>.csv</code>, <code>.json</code>, <code>.svg</code>, <code>.xlsx</code>,{" "}
                  <code>.docx</code>.
                </p>
              </div>

              {winStatus.supported ? (
                <div className="space-y-3">
                  <label className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background p-3.5 cursor-pointer">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                        <MousePointerClick className="h-3.5 w-3.5 text-primary" />
                        Add &quot;Open with Notawa&quot; to right-click menu
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Instantly open supported files from Windows Explorer right-click.
                      </p>
                    </div>
                    <Switch
                      disabled={busy}
                      checked={winStatus.contextMenuEnabled}
                      onCheckedChange={async (checked) => {
                        setBusy(true);
                        try {
                          await onToggleContextMenu(checked);
                        } finally {
                          setBusy(false);
                        }
                      }}
                    />
                  </label>

                  <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background p-3.5">
                    <div className="space-y-0.5">
                      <div className="text-xs font-medium text-foreground">
                        Set Notawa as default editor
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {winStatus.defaultAppRegistered
                          ? "Registered in Windows. Pick Notawa inside Default Apps."
                          : "Registers Notawa capabilities and opens Windows Default Apps."}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onRegisterDefaultApp();
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Set default
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="rounded-lg border border-border bg-background p-3.5 text-xs text-muted-foreground">
                  System-level Windows Registry integration is active when running the desktop
                  Windows build.
                </p>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <h2 className="text-sm font-semibold text-foreground">Everything is ready</h2>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {[
                  ["Plain Text & Logs", ".txt, .log, multi-cursor"],
                  ["Markdown & Word", ".md, .docx read/write + preview"],
                  ["Spreadsheets & Data", ".xlsx, .xls, .csv, .json tables"],
                  ["SVG Vector Viewer", ".svg XML code + zoomable canvas"],
                ].map(([title, desc]) => (
                  <div
                    key={title}
                    className="rounded-lg border border-border bg-background p-3 space-y-0.5"
                  >
                    <div className="font-medium text-foreground">{title}</div>
                    <div className="text-[11px] text-muted-foreground">{desc}</div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Hot Exit is active: unsaved edits and drafts stay cached locally across crashes and
                restarts.
              </p>
            </div>
          )}

          {/* Footer navigation */}
          <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
            <Button variant="ghost" size="sm" onClick={onComplete}>
              Skip setup
            </Button>

            <div className="flex items-center gap-2">
              {step > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setStep((s) => (s - 1) as 0 | 1 | 2)}
                >
                  Back
                </Button>
              )}
              {step < 2 ? (
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => setStep((s) => (s + 1) as 0 | 1 | 2)}
                >
                  Continue
                </Button>
              ) : (
                <Button variant="default" size="sm" onClick={onComplete}>
                  <Check className="h-3.5 w-3.5" />
                  Start editing
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
