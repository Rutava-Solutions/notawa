import React, { useMemo, useState } from "react";
import { Code2, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface HtmlPreviewProps {
  content: string;
  isDarkResolved: boolean;
  onJumpToCode?: () => void;
}

function buildPreviewDoc(rawHtml: string, darkCanvas: boolean): string {
  const trimmed = rawHtml.trim();
  const hasDocumentShell = /<!doctype|<html[\s>]/i.test(trimmed);
  if (hasDocumentShell) {
    return trimmed;
  }
  const bg = darkCanvas ? "#09090b" : "#ffffff";
  const fg = darkCanvas ? "#f4f4f5" : "#111113";
  const border = darkCanvas ? "#27272a" : "#e4e4e7";
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 28px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: ${bg};
      color: ${fg};
      line-height: 1.6;
    }
    table { border-collapse: collapse; width: 100%; margin: 12px 0; }
    th, td { border: 1px solid ${border}; padding: 8px 10px; text-align: left; }
    img { max-width: 100%; height: auto; border-radius: 6px; }
    a { color: #3b82f6; }
  </style>
</head>
<body>${trimmed}</body>
</html>`;
}

export const HtmlPreview: React.FC<HtmlPreviewProps> = ({
  content,
  isDarkResolved,
  onJumpToCode,
}) => {
  const [backdrop, setBackdrop] = useState<"light" | "dark">(() =>
    isDarkResolved ? "dark" : "light"
  );

  const srcDoc = useMemo(
    () => buildPreviewDoc(content, backdrop === "dark"),
    [content, backdrop]
  );

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-border bg-[var(--chrome)] px-3 text-xs select-none">
        <div className="flex items-center gap-2">
          <span className="font-medium text-foreground/85">HTML Preview</span>
          <span className="hidden sm:inline text-[11px] text-muted-foreground">
            Sandboxed render (scripts disabled)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            role="group"
            aria-label="HTML canvas background"
            className="inline-flex items-center rounded-md border border-border bg-card p-0.5"
          >
            <button
              type="button"
              onClick={() => setBackdrop("light")}
              className={cn(
                "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] cursor-pointer",
                backdrop === "light"
                  ? "bg-secondary text-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Sun className="h-3 w-3" />
              Light
            </button>
            <button
              type="button"
              onClick={() => setBackdrop("dark")}
              className={cn(
                "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] cursor-pointer",
                backdrop === "dark"
                  ? "bg-secondary text-foreground font-medium"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Moon className="h-3 w-3" />
              Dark
            </button>
          </div>

          {onJumpToCode && (
            <Button size="xs" variant="outline" onClick={onJumpToCode}>
              <Code2 className="h-3 w-3" />
              HTML code
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-hidden bg-white">
        {content.trim().length === 0 ? (
          <div className="flex h-full items-center justify-center bg-background p-6 text-xs italic text-muted-foreground">
            Start writing HTML tags to see a live sandboxed preview.
          </div>
        ) : (
          <iframe
            title="HTML document preview"
            sandbox=""
            srcDoc={srcDoc}
            className={cn(
              "h-full w-full border-0",
              backdrop === "dark" ? "bg-[#09090b]" : "bg-white"
            )}
          />
        )}
      </div>
    </div>
  );
};
