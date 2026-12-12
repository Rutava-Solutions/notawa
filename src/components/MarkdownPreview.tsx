import React, { useImperativeHandle, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export interface MarkdownPreviewHandle {
  setScrollRatio: (ratio: number) => void;
}

interface MarkdownPreviewProps {
  content: string;
  onScrollRatioChange?: (ratio: number) => void;
}

export const MarkdownPreview = React.forwardRef<MarkdownPreviewHandle, MarkdownPreviewProps>(
  ({ content, onScrollRatioChange }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const suppressScrollSyncRef = useRef(false);

    useImperativeHandle(ref, () => ({
      setScrollRatio: (ratio: number) => {
        const el = containerRef.current;
        if (!el) return;
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll <= 0) return;
        suppressScrollSyncRef.current = true;
        el.scrollTop = Math.max(0, Math.min(1, ratio)) * maxScroll;
        requestAnimationFrame(() => {
          suppressScrollSyncRef.current = false;
        });
      },
    }));

    const handleScroll = () => {
      if (suppressScrollSyncRef.current || !onScrollRatioChange) return;
      const el = containerRef.current;
      if (!el) return;
      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll > 0) {
        onScrollRatioChange(el.scrollTop / maxScroll);
      }
    };

    return (
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="h-full w-full overflow-y-auto bg-background px-6 py-6 sm:px-10"
      >
        <article className="markdown-preview mx-auto max-w-[70ch]">
          {content.trim().length === 0 ? (
            <p className="text-sm italic text-muted-foreground">
              Nothing to preview yet. Start typing Markdown to see live formatting.
            </p>
          ) : (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: ({ href, children, ...props }) => (
                  <a href={href} target="_blank" rel="noreferrer noopener" {...props}>
                    {children}
                  </a>
                ),
              }}
            >
              {content}
            </ReactMarkdown>
          )}
        </article>
      </div>
    );
  }
);
MarkdownPreview.displayName = "MarkdownPreview";
