import React, { useMemo, useState } from "react";
import { AlertTriangle, FileCode2, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SvgPreviewProps {
  content: string;
  onJumpToCode: () => void;
}

type BackdropMode = "checker" | "dark" | "light";

function sanitizeSvg(raw: string): {
  valid: boolean;
  error?: string;
  html?: string;
  viewBox?: string;
  dimensions?: string;
  elementCount?: number;
} {
  if (!raw.trim()) {
    return { valid: true, html: "", elementCount: 0 };
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(raw, "image/svg+xml");
  const parserError = doc.querySelector("parsererror");
  if (parserError) {
    return {
      valid: false,
      error: parserError.textContent?.trim() || "Invalid SVG XML syntax.",
    };
  }
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== "svg") {
    return {
      valid: false,
      error: "Document root element must be <svg>.",
    };
  }

  // Strip scripts, foreignObject, and inline event attributes before mounting
  doc.querySelectorAll("script, foreignObject").forEach((el) => el.remove());
  const all = [root, ...Array.from(doc.querySelectorAll("*"))];
  for (const el of all) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on") || (name === "href" && attr.value.trim().toLowerCase().startsWith("javascript:"))) {
        el.removeAttribute(attr.name);
      }
    }
  }

  const width = root.getAttribute("width");
  const height = root.getAttribute("height");
  const viewBox = root.getAttribute("viewBox") || undefined;
  const dimensions = width && height ? `${width} × ${height}` : viewBox || "Responsive";
  const elementCount = doc.querySelectorAll("path, circle, rect, line, polyline, polygon, ellipse, text, g").length;

  return {
    valid: true,
    html: new XMLSerializer().serializeToString(root),
    viewBox,
    dimensions,
    elementCount,
  };
}

export const SvgPreview: React.FC<SvgPreviewProps> = ({ content, onJumpToCode }) => {
  const [zoom, setZoom] = useState<number>(100);
  const [backdrop, setBackdrop] = useState<BackdropMode>("checker");

  const parsed = useMemo(() => sanitizeSvg(content), [content]);

  if (!parsed.valid) {
    return (
      <div className="flex h-full items-center justify-center bg-background p-6">
        <div className="w-full max-w-lg rounded-xl border border-destructive/40 bg-destructive/5 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
            <div className="min-w-0 flex-1 space-y-2">
              <h3 className="text-sm font-semibold text-foreground">Unable to render SVG preview</h3>
              <p className="font-mono text-xs leading-relaxed text-muted-foreground break-words">
                {parsed.error}
              </p>
              <Button size="sm" variant="outline" onClick={onJumpToCode}>
                <FileCode2 className="h-3.5 w-3.5" />
                Switch to XML view
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-background">
      {/* SVG viewer controls */}
      <div className="flex h-9 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-[var(--chrome)] px-3 select-none">
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setZoom((z) => Math.max(25, z - 25))}
            aria-label="Zoom out SVG"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <span className="min-w-[48px] text-center font-mono text-[11px] tabular-nums text-foreground">
            {zoom}%
          </span>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setZoom((z) => Math.min(400, z + 25))}
            aria-label="Zoom in SVG"
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={() => setZoom(100)}
            aria-label="Reset SVG zoom to 100%"
          >
            <Maximize2 className="h-3 w-3" />
            Reset
          </Button>
        </div>

        <div className="flex items-center gap-2">
          {parsed.dimensions && (
            <span className="hidden md:inline font-mono text-[11px] text-muted-foreground tabular-nums">
              {parsed.dimensions} · {parsed.elementCount} shapes
            </span>
          )}
          <div
            role="group"
            aria-label="SVG canvas backdrop"
            className="inline-flex items-center gap-0.5 rounded-md border border-border bg-background p-0.5"
          >
            {(["checker", "dark", "light"] as BackdropMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setBackdrop(mode)}
                aria-pressed={backdrop === mode}
                className={cn(
                  "rounded px-2 py-0.5 text-[11px] capitalize cursor-pointer focus-visible:outline-2 focus-visible:outline-ring",
                  backdrop === mode
                    ? "bg-secondary text-foreground font-medium"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Canvas */}
      <div
        className={cn(
          "flex flex-1 items-center justify-center overflow-auto p-6",
          backdrop === "checker" && "svg-checkerboard",
          backdrop === "dark" && "bg-black",
          backdrop === "light" && "bg-white"
        )}
      >
        {!parsed.html ? (
          <p className="text-xs italic text-muted-foreground">
            Empty SVG document. Add &lt;svg&gt; markup to preview.
          </p>
        ) : (
          <div
            style={{
              transform: `scale(${zoom / 100})`,
              transformOrigin: "center center",
            }}
            className="transition-transform duration-150 [&>svg]:max-w-full [&>svg]:max-h-[70vh] [&>svg]:h-auto [&>svg]:w-auto"
            dangerouslySetInnerHTML={{ __html: parsed.html }}
          />
        )}
      </div>
    </div>
  );
};
