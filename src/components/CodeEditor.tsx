import React, { useEffect, useImperativeHandle, useMemo, useRef } from "react";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { EditorState } from "@codemirror/state";
import {
  crosshairCursor,
  EditorView,
  keymap,
  rectangularSelection,
} from "@codemirror/view";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { xml } from "@codemirror/lang-xml";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { openSearchPanel, search, searchKeymap, selectNextOccurrence } from "@codemirror/search";
import { tags } from "@lezer/highlight";
import type { FileType, ThemePreference } from "@/types/editor";

export interface CodeEditorHandle {
  openFindReplace: () => void;
  focusLine: (line: number, col?: number) => void;
  setScrollRatio: (ratio: number) => void;
}

interface CodeEditorProps {
  value: string;
  fileType: FileType;
  resolvedTheme: Exclude<ThemePreference, "system">;
  wordWrap: boolean;
  showLineNumbers?: boolean;
  onChange: (value: string) => void;
  onCursorChange?: (line: number, col: number) => void;
  onScrollRatioChange?: (ratio: number) => void;
}

const LIGHT_THEME = EditorView.theme(
  {
    "&": {
      backgroundColor: "#ffffff",
      color: "#111113",
    },
    ".cm-content": {
      caretColor: "#18181b",
    },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "#18181b",
    },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
      backgroundColor: "rgba(24, 24, 27, 0.14)",
    },
    ".cm-gutters": {
      backgroundColor: "#ffffff",
      color: "#71717a",
      borderRight: "1px solid #e4e4e7",
    },
  },
  { dark: false }
);

function createDarkEditorTheme(bg: string, gutterBorder: string, caret: string, selection: string) {
  return EditorView.theme(
    {
      "&": {
        backgroundColor: bg,
        color: "#f4f4f5",
      },
      ".cm-content": {
        caretColor: caret,
      },
      ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: caret,
        borderLeftWidth: "2px",
      },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
        backgroundColor: selection,
      },
      ".cm-gutters": {
        backgroundColor: bg,
        color: "#71717a",
        borderRight: `1px solid ${gutterBorder}`,
      },
      ".cm-activeLineGutter": {
        backgroundColor: "rgba(255, 255, 255, 0.05)",
        color: "#f4f4f5",
      },
      ".cm-activeLine": {
        backgroundColor: "rgba(255, 255, 255, 0.035)",
      },
      ".cm-matchingBracket, .cm-nonmatchingBracket": {
        backgroundColor: selection,
        outline: `1px solid ${caret}`,
      },
      ".cm-selectionMatch": {
        backgroundColor: "rgba(255, 255, 255, 0.09)",
      },
    },
    { dark: true }
  );
}

const DARK_THEMES = {
  dark: createDarkEditorTheme("#000000", "#1a1a1f", "#e2b86b", "rgba(226, 184, 107, 0.22)"),
  obsidian: createDarkEditorTheme("#090b10", "#222938", "#60a5fa", "rgba(96, 165, 250, 0.22)"),
  monokai: createDarkEditorTheme("#181615", "#36302c", "#f59e0b", "rgba(245, 158, 11, 0.22)"),
};

const DARK_HIGHLIGHT = HighlightStyle.define([
  { tag: [tags.heading, tags.heading1, tags.heading2, tags.heading3], color: "#fafafa", fontWeight: "600" },
  { tag: [tags.strong], color: "#fafafa", fontWeight: "600" },
  { tag: [tags.emphasis], color: "#e4e4e7", fontStyle: "italic" },
  { tag: [tags.link, tags.url], color: "#e2b86b", textDecoration: "underline" },
  { tag: [tags.propertyName, tags.tagName], color: "#e2b86b" },
  { tag: [tags.attributeName], color: "#93c5fd" },
  { tag: [tags.string, tags.attributeValue], color: "#a7f3d0" },
  { tag: [tags.number], color: "#93c5fd" },
  { tag: [tags.bool, tags.null, tags.atom], color: "#fca5a5" },
  { tag: [tags.keyword, tags.operator], color: "#d4d4d8" },
  { tag: [tags.punctuation, tags.bracket], color: "#71717a" },
  { tag: [tags.comment, tags.quote], color: "#71717a", fontStyle: "italic" },
  { tag: [tags.monospace], color: "#fcd34d" },
]);

const LIGHT_HIGHLIGHT = HighlightStyle.define([
  { tag: [tags.heading, tags.heading1, tags.heading2, tags.heading3], color: "#111113", fontWeight: "600" },
  { tag: [tags.strong], color: "#111113", fontWeight: "600" },
  { tag: [tags.emphasis], color: "#27272a", fontStyle: "italic" },
  { tag: [tags.link, tags.url], color: "#9a6e22", textDecoration: "underline" },
  { tag: [tags.propertyName, tags.tagName], color: "#9a6e22" },
  { tag: [tags.attributeName], color: "#1d4ed8" },
  { tag: [tags.string, tags.attributeValue], color: "#047857" },
  { tag: [tags.number], color: "#1d4ed8" },
  { tag: [tags.bool, tags.null, tags.atom], color: "#b91c1c" },
  { tag: [tags.punctuation, tags.bracket], color: "#71717a" },
  { tag: [tags.comment, tags.quote], color: "#71717a", fontStyle: "italic" },
]);

export const CodeEditor = React.forwardRef<CodeEditorHandle, CodeEditorProps>(
  (
    {
      value,
      fileType,
      resolvedTheme,
      wordWrap,
      showLineNumbers = true,
      onChange,
      onCursorChange,
      onScrollRatioChange,
    },
    ref
  ) => {
    const cmRef = useRef<ReactCodeMirrorRef | null>(null);
    const suppressScrollSyncRef = useRef(false);
    const onCursorChangeRef = useRef(onCursorChange);
    const onScrollRatioChangeRef = useRef(onScrollRatioChange);
    const scrollCleanupRef = useRef<(() => void) | null>(null);

    onCursorChangeRef.current = onCursorChange;
    onScrollRatioChangeRef.current = onScrollRatioChange;

    useImperativeHandle(ref, () => ({
      openFindReplace: () => {
        const view = cmRef.current?.view;
        if (view) {
          view.focus();
          openSearchPanel(view);
        }
      },
      focusLine: (line: number, col = 1) => {
        const view = cmRef.current?.view;
        if (!view) return;
        const safeLine = Math.max(1, Math.min(line, view.state.doc.lines));
        const lineInfo = view.state.doc.line(safeLine);
        const safeCol = Math.max(0, Math.min(col - 1, lineInfo.length));
        const pos = lineInfo.from + safeCol;
        view.dispatch({
          selection: { anchor: pos },
          effects: EditorView.scrollIntoView(pos, { y: "center" }),
        });
        view.focus();
      },
      setScrollRatio: (ratio: number) => {
        const scroller = cmRef.current?.view?.scrollDOM;
        if (!scroller) return;
        const maxScroll = scroller.scrollHeight - scroller.clientHeight;
        if (maxScroll <= 0) return;
        suppressScrollSyncRef.current = true;
        scroller.scrollTop = Math.max(0, Math.min(1, ratio)) * maxScroll;
        requestAnimationFrame(() => {
          suppressScrollSyncRef.current = false;
        });
      },
    }));

    const isLight = resolvedTheme === "light";

    const extensions = useMemo(() => {
      const exts = [
        EditorState.allowMultipleSelections.of(true),
        rectangularSelection(),
        crosshairCursor(),
        search({ top: true }),
        syntaxHighlighting(isLight ? LIGHT_HIGHLIGHT : DARK_HIGHLIGHT),
        keymap.of([
          ...searchKeymap,
          { key: "Mod-d", run: selectNextOccurrence, preventDefault: true },
        ]),
        EditorView.updateListener.of((update) => {
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            onCursorChangeRef.current?.(line.number, head - line.from + 1);
          }
        }),
      ];

      if (wordWrap) {
        exts.push(EditorView.lineWrapping);
      }

      if (fileType === "markdown" || fileType === "docx" || fileType === "note") {
        exts.push(markdown());
      } else if (fileType === "json" || fileType === "excel") {
        exts.push(json());
      } else if (fileType === "svg" || fileType === "html") {
        exts.push(xml());
      }

      return exts;
    }, [fileType, wordWrap, isLight]);

    useEffect(() => {
      return () => {
        scrollCleanupRef.current?.();
      };
    }, []);

    const handleCreateEditor = (view: EditorView) => {
      scrollCleanupRef.current?.();
      const scroller = view.scrollDOM;
      const handleScroll = () => {
        if (suppressScrollSyncRef.current || !onScrollRatioChangeRef.current) return;
        const maxScroll = scroller.scrollHeight - scroller.clientHeight;
        if (maxScroll > 0) {
          onScrollRatioChangeRef.current(scroller.scrollTop / maxScroll);
        }
      };
      scroller.addEventListener("scroll", handleScroll, { passive: true });
      scrollCleanupRef.current = () => scroller.removeEventListener("scroll", handleScroll);
    };

    const cmTheme = isLight ? LIGHT_THEME : DARK_THEMES[resolvedTheme];

    return (
      <div className="h-full w-full overflow-hidden bg-background">
        <CodeMirror
          ref={cmRef}
          value={value}
          height="100%"
          className="h-full"
          theme={cmTheme}
          extensions={extensions}
          onChange={onChange}
          onCreateEditor={handleCreateEditor}
          basicSetup={{
            lineNumbers: showLineNumbers,
            highlightActiveLineGutter: showLineNumbers,
            highlightSpecialChars: true,
            history: true,
            foldGutter: showLineNumbers,
            drawSelection: true,
            dropCursor: true,
            allowMultipleSelections: true,
            indentOnInput: true,
            syntaxHighlighting: false,
            bracketMatching: true,
            closeBrackets: true,
            autocompletion: false,
            rectangularSelection: true,
            crosshairCursor: true,
            highlightActiveLine: true,
            highlightSelectionMatches: true,
            closeBracketsKeymap: true,
            defaultKeymap: true,
            searchKeymap: true,
            historyKeymap: true,
            foldKeymap: true,
            tabSize: 2,
          }}
        />
      </div>
    );
  }
);
CodeEditor.displayName = "CodeEditor";
