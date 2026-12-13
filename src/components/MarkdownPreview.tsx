import React, { useCallback, useEffect, useImperativeHandle, useRef } from "react";
import {
  Bold,
  CheckSquare,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Strikethrough,
  Table2,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { editableHtmlToMarkdown, markdownToEditableHtml } from "@/lib/markdownRich";

export interface MarkdownPreviewHandle {
  setScrollRatio: (ratio: number) => void;
}

interface MarkdownPreviewProps {
  content: string;
  onChange?: (nextMarkdown: string) => void;
  onScrollRatioChange?: (ratio: number) => void;
}

export const MarkdownPreview = React.forwardRef<MarkdownPreviewHandle, MarkdownPreviewProps>(
  ({ content, onChange, onScrollRatioChange }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const editableRef = useRef<HTMLDivElement | null>(null);
    const suppressScrollSyncRef = useRef(false);
    const lastEmittedRef = useRef<string | null>(null);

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

    // Sync external Markdown changes into DOM without disturbing cursor when typing internally
    useEffect(() => {
      const el = editableRef.current;
      if (!el) return;
      if (lastEmittedRef.current === content) {
        return;
      }
      const nextHtml = markdownToEditableHtml(content);
      if (el.innerHTML !== nextHtml) {
        el.innerHTML = nextHtml;
      }
      lastEmittedRef.current = content;
    }, [content]);

    const emitMarkdown = useCallback(() => {
      const el = editableRef.current;
      if (!el || !onChange) return;
      const md = editableHtmlToMarkdown(el);
      lastEmittedRef.current = md;
      if (md !== content) {
        onChange(md);
      }
    }, [content, onChange]);

    const handleScroll = () => {
      if (suppressScrollSyncRef.current || !onScrollRatioChange) return;
      const el = containerRef.current;
      if (!el) return;
      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll > 0) {
        onScrollRatioChange(el.scrollTop / maxScroll);
      }
    };

    const runFormat = (command: string, value?: string) => {
      const el = editableRef.current;
      if (!el) return;
      el.focus();
      document.execCommand(command, false, value);
      emitMarkdown();
    };

    const insertHtmlSnippet = (html: string) => {
      const el = editableRef.current;
      if (!el) return;
      el.focus();
      document.execCommand("insertHTML", false, html);
      emitMarkdown();
    };

    const handleInsertChecklist = () => {
      insertHtmlSnippet(
        '<ul class="contains-task-list"><li data-task="true"><input type="checkbox" /> <span>To-do item</span></li></ul><p><br></p>'
      );
    };

    const handleInsertCode = () => {
      const sel = window.getSelection();
      const selected = sel?.toString() ?? "";
      const escaped = (selected || "code")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      insertHtmlSnippet(`<code>${escaped}</code>&nbsp;`);
    };

    const handleInsertLink = () => {
      const sel = window.getSelection();
      const selected = sel?.toString().trim() || "Link text";
      insertHtmlSnippet(
        `<a href="https://example.com" target="_blank" rel="noreferrer noopener">${selected
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")}</a>`
      );
    };

    const handleInsertTable = () => {
      insertHtmlSnippet(
        `<table><thead><tr><th>Column 1</th><th>Column 2</th></tr></thead><tbody><tr><td>Value 1</td><td>Value 2</td></tr></tbody></table><p><br></p>`
      );
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === "b") {
        e.preventDefault();
        runFormat("bold");
      } else if (key === "i") {
        e.preventDefault();
        runFormat("italic");
      }
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      // Allow pasting Markdown syntax smoothly as rendered blocks or clean text
      const plain = e.clipboardData.getData("text/plain");
      const html = e.clipboardData.getData("text/html");
      if (!html && plain && /(^#{1,6}\s|^\s*[-*+]\s|^\d+\.\s|\*\*|`)/m.test(plain)) {
        e.preventDefault();
        insertHtmlSnippet(markdownToEditableHtml(plain));
      }
    };

    return (
      <div className="flex h-full w-full flex-col bg-background">
        {/* Subtle Notion-style WYSIWYG Formatting Bar */}
        <div
          role="toolbar"
          aria-label="Markdown formatting tools"
          className="flex flex-wrap items-center gap-0.5 border-b border-border/70 bg-background/95 px-3 py-1 select-none"
        >
          <FormatBtn label="Heading 1" onAction={() => runFormat("formatBlock", "H1")}>
            <Heading1 className="h-3.5 w-3.5" />
          </FormatBtn>
          <FormatBtn label="Heading 2" onAction={() => runFormat("formatBlock", "H2")}>
            <Heading2 className="h-3.5 w-3.5" />
          </FormatBtn>
          <FormatBtn label="Heading 3" onAction={() => runFormat("formatBlock", "H3")}>
            <Heading3 className="h-3.5 w-3.5" />
          </FormatBtn>

          <span className="mx-1 h-4 w-px bg-border" />

          <FormatBtn label="Bold (Ctrl+B)" onAction={() => runFormat("bold")}>
            <Bold className="h-3.5 w-3.5" />
          </FormatBtn>
          <FormatBtn label="Italic (Ctrl+I)" onAction={() => runFormat("italic")}>
            <Italic className="h-3.5 w-3.5" />
          </FormatBtn>
          <FormatBtn label="Strikethrough" onAction={() => runFormat("strikeThrough")}>
            <Strikethrough className="h-3.5 w-3.5" />
          </FormatBtn>
          <FormatBtn label="Inline code" onAction={handleInsertCode}>
            <Code className="h-3.5 w-3.5" />
          </FormatBtn>

          <span className="mx-1 h-4 w-px bg-border" />

          <FormatBtn label="Bullet list" onAction={() => runFormat("insertUnorderedList")}>
            <List className="h-3.5 w-3.5" />
          </FormatBtn>
          <FormatBtn label="Numbered list" onAction={() => runFormat("insertOrderedList")}>
            <ListOrdered className="h-3.5 w-3.5" />
          </FormatBtn>
          <FormatBtn label="Checklist" onAction={handleInsertChecklist}>
            <CheckSquare className="h-3.5 w-3.5" />
          </FormatBtn>
          <FormatBtn label="Quote" onAction={() => runFormat("formatBlock", "BLOCKQUOTE")}>
            <Quote className="h-3.5 w-3.5" />
          </FormatBtn>

          <span className="mx-1 h-4 w-px bg-border" />

          <FormatBtn label="Insert link" onAction={handleInsertLink}>
            <Link2 className="h-3.5 w-3.5" />
          </FormatBtn>
          <FormatBtn label="Insert table" onAction={handleInsertTable}>
            <Table2 className="h-3.5 w-3.5" />
          </FormatBtn>
          <FormatBtn label="Divider" onAction={() => runFormat("insertHorizontalRule")}>
            <Minus className="h-3.5 w-3.5" />
          </FormatBtn>

          <span className="ml-auto hidden sm:inline text-[11px] text-muted-foreground/75 px-1.5">
            Click anywhere below to edit directly
          </span>
        </div>

        {/* Editable Notion Canvas */}
        <div
          ref={containerRef}
          onScroll={handleScroll}
          onClick={(e) => {
            if (e.target === containerRef.current) {
              editableRef.current?.focus();
            }
          }}
          className="flex-1 w-full overflow-y-auto bg-background px-6 py-7 sm:px-12 cursor-text"
        >
          <div
            ref={editableRef}
            contentEditable={Boolean(onChange)}
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label="Editable document preview"
            data-placeholder="Start typing here, use headings, lists, checkboxes, or paste Markdown..."
            onInput={emitMarkdown}
            onBlur={emitMarkdown}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            onChange={(e) => {
              const target = e.target as HTMLElement;
              if (target instanceof HTMLInputElement && target.type === "checkbox") {
                if (target.checked) target.setAttribute("checked", "");
                else target.removeAttribute("checked");
                emitMarkdown();
              }
            }}
            className="markdown-preview markdown-editable mx-auto min-h-[60vh] max-w-[72ch] pb-16 outline-none"
          />
        </div>
      </div>
    );
  }
);
MarkdownPreview.displayName = "MarkdownPreview";

interface FormatBtnProps {
  label: string;
  onAction: () => void;
  children: React.ReactNode;
}

const FormatBtn: React.FC<FormatBtnProps> = ({ label, onAction, children }) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <button
        type="button"
        aria-label={label}
        onMouseDown={(e) => {
          e.preventDefault();
          onAction();
        }}
        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
      >
        {children}
      </button>
    </TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);
