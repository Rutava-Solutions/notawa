import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import {
  Bold,
  CheckSquare,
  Code,
  CornerDownLeft,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  Strikethrough,
  Table2,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { editableHtmlToMarkdown, markdownToEditableHtml } from "@/lib/markdownRich";
import { fileToNoteImageAsset, type NoteImageAsset } from "@/lib/noteFormat";

export interface MarkdownPreviewHandle {
  setScrollRatio: (ratio: number) => void;
}

interface MarkdownPreviewProps {
  content: string;
  supportsImages?: boolean;
  noteAssets?: Record<string, NoteImageAsset>;
  onAddNoteAsset?: (asset: NoteImageAsset) => string;
  onChange?: (nextMarkdown: string) => void;
  onScrollRatioChange?: (ratio: number) => void;
}

function getActiveTableCell(root: HTMLElement | null): HTMLTableCellElement | null {
  if (!root) return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  let node: Node | null = sel.anchorNode;
  while (node && node !== root) {
    if (
      node instanceof HTMLTableCellElement &&
      (node.tagName === "TD" || node.tagName === "TH")
    ) {
      return node;
    }
    node = node.parentNode;
  }
  return null;
}

function placeCaretInsideCell(cell: HTMLElement, selectAll = false) {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  if (selectAll && cell.textContent && cell.textContent.trim().length > 0) {
    range.selectNodeContents(cell);
  } else {
    range.selectNodeContents(cell);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

export const MarkdownPreview = React.forwardRef<MarkdownPreviewHandle, MarkdownPreviewProps>(
  ({ content, supportsImages = false, noteAssets, onAddNoteAsset, onChange, onScrollRatioChange }, ref) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const editableRef = useRef<HTMLDivElement | null>(null);
    const imageInputRef = useRef<HTMLInputElement | null>(null);
    const suppressScrollSyncRef = useRef(false);
    const lastEmittedRef = useRef<string | null>(null);
    const activeCellRef = useRef<HTMLTableCellElement | null>(null);
    const selectedImgRef = useRef<HTMLImageElement | null>(null);
    const [inTable, setInTable] = useState(false);
    const [hasSelectedImg, setHasSelectedImg] = useState(false);

    const hydrateNoteImages = useCallback(
      (root: HTMLElement) => {
        if (!noteAssets) return;
        for (const img of Array.from(root.querySelectorAll<HTMLImageElement>("img"))) {
          const rawSrc = img.getAttribute("src") ?? "";
          const existingId = img.getAttribute("data-note-asset");
          const assetId =
            existingId || (rawSrc.startsWith("note-img://") ? rawSrc.slice("note-img://".length) : null);
          if (assetId && noteAssets[assetId]) {
            img.setAttribute("data-note-asset", assetId);
            if (img.getAttribute("src") !== noteAssets[assetId].dataUrl) {
              img.setAttribute("src", noteAssets[assetId].dataUrl);
            }
          }
        }
      },
      [noteAssets]
    );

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
        hydrateNoteImages(el);
        return;
      }
      const nextHtml = markdownToEditableHtml(content);
      if (el.innerHTML !== nextHtml) {
        el.innerHTML = nextHtml;
      }
      hydrateNoteImages(el);
      lastEmittedRef.current = content;
    }, [content, hydrateNoteImages]);

    const clearSelectedImage = useCallback(() => {
      if (selectedImgRef.current) {
        selectedImgRef.current.removeAttribute("data-selected-img");
        selectedImgRef.current = null;
      }
      setHasSelectedImg(false);
    }, []);

    const selectImageElement = useCallback(
      (img: HTMLImageElement | null) => {
        if (selectedImgRef.current && selectedImgRef.current !== img) {
          selectedImgRef.current.removeAttribute("data-selected-img");
        }
        selectedImgRef.current = img;
        if (img) {
          img.setAttribute("data-selected-img", "true");
          setHasSelectedImg(true);
        } else {
          setHasSelectedImg(false);
        }
      },
      []
    );

    const refreshActiveTableState = useCallback(() => {
      const cell = getActiveTableCell(editableRef.current);
      activeCellRef.current = cell;
      setInTable(Boolean(cell));
    }, []);

    const emitMarkdown = useCallback(() => {
      const el = editableRef.current;
      if (!el || !onChange) return;
      const md = editableHtmlToMarkdown(el);
      lastEmittedRef.current = md;
      if (md !== content) {
        onChange(md);
      }
    }, [content, onChange]);

    const handleInsertImageAssets = useCallback(
      async (files: File[]) => {
        if (!supportsImages || !onAddNoteAsset || files.length === 0) return;
        const el = editableRef.current;
        if (!el) return;
        el.focus();
        for (const file of files) {
          try {
            const asset = await fileToNoteImageAsset(file);
            const assetId = onAddNoteAsset(asset);
            const p = document.createElement("p");
            const img = document.createElement("img");
            img.src = asset.dataUrl;
            img.alt = asset.name.replace(/\.[^.]+$/, "");
            img.setAttribute("data-note-asset", assetId);
            p.appendChild(img);

            const afterP = document.createElement("p");
            afterP.innerHTML = "<br>";

            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
              let topNode: Node | null = sel.anchorNode;
              while (topNode && topNode.parentNode !== el) {
                topNode = topNode.parentNode;
              }
              if (topNode && topNode.parentNode === el) {
                el.insertBefore(p, topNode.nextSibling);
                el.insertBefore(afterP, p.nextSibling);
              } else {
                el.appendChild(p);
                el.appendChild(afterP);
              }
            } else {
              el.appendChild(p);
              el.appendChild(afterP);
            }
          } catch (err) {
            toast.error(err instanceof Error ? err.message : String(err));
          }
        }
        emitMarkdown();
      },
      [supportsImages, onAddNoteAsset, emitMarkdown]
    );

    const handleResizeSelectedImg = useCallback(
      (width: string | null) => {
        const img = selectedImgRef.current;
        if (!img) return;
        if (width) {
          img.setAttribute("width", width);
        } else {
          img.removeAttribute("width");
        }
        emitMarkdown();
      },
      [emitMarkdown]
    );

    const handleRemoveSelectedImg = useCallback(() => {
      const img = selectedImgRef.current;
      if (!img) return;
      const parent = img.parentElement;
      img.remove();
      if (parent && parent.tagName === "P" && !parent.textContent?.trim() && parent.children.length === 0) {
        parent.remove();
      }
      clearSelectedImage();
      emitMarkdown();
    }, [clearSelectedImage, emitMarkdown]);

    const ensureCaretInEditor = useCallback(() => {
      const el = editableRef.current;
      if (!el) return;
      el.focus();
      const sel = window.getSelection();
      if (!sel) return;
      const anchor = sel.anchorNode;
      if (sel.rangeCount === 0 || !anchor || !el.contains(anchor)) {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }, []);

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
      ensureCaretInEditor();
      document.execCommand(command, false, value);
      emitMarkdown();
      refreshActiveTableState();
    };

    const insertHtmlSnippet = (html: string) => {
      ensureCaretInEditor();
      document.execCommand("insertHTML", false, html);
      emitMarkdown();
      refreshActiveTableState();
    };

    const handleInsertChecklist = () => {
      insertHtmlSnippet(
        '<ul class="contains-task-list"><li data-task="true"><input type="checkbox" /> <span>To-do item</span></li></ul><p><br></p>'
      );
    };

    const handleInsertCode = () => {
      ensureCaretInEditor();
      const sel = window.getSelection();
      const selected = sel?.toString() ?? "";
      const escaped = (selected || "code")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      insertHtmlSnippet(`<code>${escaped}</code>&nbsp;`);
    };

    const handleInsertLink = () => {
      ensureCaretInEditor();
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
      const el = editableRef.current;
      if (!el) return;
      ensureCaretInEditor();

      const table = document.createElement("table");
      table.innerHTML =
        "<thead><tr><th>Column 1</th><th>Column 2</th></tr></thead>" +
        "<tbody><tr><td>Value 1</td><td>Value 2</td></tr></tbody>";

      const trailingPara = document.createElement("p");
      trailingPara.innerHTML = "<br>";

      const activeCell = getActiveTableCell(el);
      if (activeCell) {
        const curTable = activeCell.closest("table");
        if (curTable?.parentNode) {
          curTable.parentNode.insertBefore(table, curTable.nextSibling);
          curTable.parentNode.insertBefore(trailingPara, table.nextSibling);
        }
      } else {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
          const range = sel.getRangeAt(0);
          // Avoid nesting table inside <p> / heading — insert at top-level child boundary
          let topNode: Node | null = range.startContainer;
          while (topNode && topNode.parentNode !== el) {
            topNode = topNode.parentNode;
          }
          if (topNode && topNode.parentNode === el) {
            el.insertBefore(table, topNode.nextSibling);
            el.insertBefore(trailingPara, table.nextSibling);
            if (
              topNode instanceof HTMLElement &&
              /^(p|div)$/i.test(topNode.tagName) &&
              !topNode.textContent?.trim()
            ) {
              topNode.remove();
            }
          } else {
            el.appendChild(table);
            el.appendChild(trailingPara);
          }
        } else {
          el.appendChild(table);
          el.appendChild(trailingPara);
        }
      }

      const firstTh = table.querySelector("th");
      if (firstTh) {
        placeCaretInsideCell(firstTh, true);
      }
      emitMarkdown();
      refreshActiveTableState();
    };

    const getTableContext = () => {
      const cell = getActiveTableCell(editableRef.current) ?? activeCellRef.current;
      const row = cell?.closest("tr") ?? null;
      const table = cell?.closest("table") ?? null;
      return { cell, row, table };
    };

    const handleAddTableRow = (afterRow?: HTMLTableRowElement | null) => {
      const { row, table } = getTableContext();
      const targetRow = afterRow ?? row;
      if (!table || !targetRow) return;

      const colCount = Math.max(
        table.querySelector("tr")?.querySelectorAll("th, td").length ?? 1,
        1
      );
      const newRow = document.createElement("tr");
      for (let i = 0; i < colCount; i++) {
        const td = document.createElement("td");
        td.innerHTML = "<br>";
        newRow.appendChild(td);
      }

      const parentSection = targetRow.parentElement;
      if (parentSection?.tagName === "THEAD") {
        let tbody = table.querySelector("tbody");
        if (!tbody) {
          tbody = document.createElement("tbody");
          table.appendChild(tbody);
        }
        tbody.insertBefore(newRow, tbody.firstChild);
      } else {
        targetRow.parentNode?.insertBefore(newRow, targetRow.nextSibling);
      }

      const firstTd = newRow.querySelector("td");
      if (firstTd) placeCaretInsideCell(firstTd, false);
      emitMarkdown();
      refreshActiveTableState();
    };

    const handleAddTableCol = () => {
      const { cell, table } = getTableContext();
      if (!cell || !table) return;
      const colIdx = cell.cellIndex;
      let nextFocusCell: HTMLTableCellElement | null = null;

      for (const tr of Array.from(table.querySelectorAll("tr"))) {
        const isHeader = tr.parentElement?.tagName === "THEAD";
        const newCell = document.createElement(isHeader ? "th" : "td");
        newCell.textContent = isHeader ? `Col ${tr.children.length + 1}` : "";
        if (!isHeader) newCell.innerHTML = "<br>";
        const refCell = tr.children[colIdx + 1] ?? null;
        tr.insertBefore(newCell, refCell);
        if (tr === cell.parentElement) {
          nextFocusCell = newCell;
        }
      }

      if (nextFocusCell) {
        placeCaretInsideCell(nextFocusCell, nextFocusCell.tagName === "TH");
      }
      emitMarkdown();
      refreshActiveTableState();
    };

    const handleDeleteTableRow = () => {
      const { row, table } = getTableContext();
      if (!row || !table) return;
      const allRows = Array.from(table.querySelectorAll("tr"));
      if (allRows.length <= 1 || row.parentElement?.tagName === "THEAD") {
        return;
      }
      const nextRow = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      const targetCell = (nextRow ?? table.querySelector("tr"))?.querySelector("td, th") as
        | HTMLElement
        | null;
      if (targetCell) placeCaretInsideCell(targetCell, false);
      emitMarkdown();
      refreshActiveTableState();
    };

    const handleDeleteTableCol = () => {
      const { cell, table } = getTableContext();
      if (!cell || !table) return;
      const colIdx = cell.cellIndex;
      const firstRow = table.querySelector("tr");
      if (!firstRow || firstRow.children.length <= 1) return;

      const curRow = cell.parentElement as HTMLTableRowElement | null;
      for (const tr of Array.from(table.querySelectorAll("tr"))) {
        tr.children[colIdx]?.remove();
      }
      const fallbackCell = curRow?.children[Math.min(colIdx, curRow.children.length - 1)] as
        | HTMLElement
        | undefined;
      if (fallbackCell) placeCaretInsideCell(fallbackCell, false);
      emitMarkdown();
      refreshActiveTableState();
    };

    const handleExitTable = () => {
      const { table } = getTableContext();
      const root = editableRef.current;
      if (!table || !root) return;
      let nextP = table.nextElementSibling;
      if (!nextP || nextP.tagName !== "P") {
        nextP = document.createElement("p");
        nextP.innerHTML = "<br>";
        table.parentNode?.insertBefore(nextP, table.nextSibling);
      }
      placeCaretInsideCell(nextP as HTMLElement, false);
      refreshActiveTableState();
    };

    const handleDeleteTable = () => {
      const { table } = getTableContext();
      const root = editableRef.current;
      if (!table || !root) return;
      const p = document.createElement("p");
      p.innerHTML = "<br>";
      table.parentNode?.insertBefore(p, table.nextSibling);
      table.remove();
      placeCaretInsideCell(p, false);
      emitMarkdown();
      refreshActiveTableState();
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      const { cell, row, table } = getTableContext();

      // Table cell navigation (Tab / Shift+Tab / Enter)
      if (cell && row && table) {
        if (e.key === "Tab") {
          e.preventDefault();
          const allCells = Array.from(table.querySelectorAll<HTMLTableCellElement>("th, td"));
          const idx = allCells.indexOf(cell);
          if (idx >= 0) {
            if (!e.shiftKey) {
              if (idx + 1 < allCells.length) {
                placeCaretInsideCell(allCells[idx + 1], false);
              } else {
                handleAddTableRow(row);
              }
            } else if (idx > 0) {
              placeCaretInsideCell(allCells[idx - 1], false);
            }
          }
          refreshActiveTableState();
          return;
        }

        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          const allRows = Array.from(table.querySelectorAll<HTMLTableRowElement>("tr"));
          const rowIdx = allRows.indexOf(row);
          const colIdx = cell.cellIndex;
          if (rowIdx >= 0 && rowIdx + 1 < allRows.length) {
            const target = allRows[rowIdx + 1].cells[colIdx] ?? allRows[rowIdx + 1].cells[0];
            if (target) placeCaretInsideCell(target, false);
          } else {
            // On last row: add another row if current row has text, else exit table
            const rowHasText = Boolean(row.textContent?.trim());
            if (rowHasText) {
              handleAddTableRow(row);
            } else {
              handleExitTable();
            }
          }
          refreshActiveTableState();
          return;
        }
      }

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
      if (supportsImages && onAddNoteAsset) {
        const imgFiles: File[] = [];
        for (const item of Array.from(e.clipboardData.items ?? [])) {
          if (item.kind === "file" && item.type.startsWith("image/")) {
            const f = item.getAsFile();
            if (f) imgFiles.push(f);
          }
        }
        if (imgFiles.length > 0) {
          e.preventDefault();
          void handleInsertImageAssets(imgFiles);
          return;
        }
      }

      // Allow pasting Markdown/HTML syntax smoothly as rendered blocks or clean text
      const plain = e.clipboardData.getData("text/plain");
      const html = e.clipboardData.getData("text/html");
      if (
        !html &&
        plain &&
        /(^#{1,6}\s|^\s*[-*+]\s|^\d+[.)]\s|\*\*|`|!\[|<[a-z]+[^>]*>|^\|.*\|)/im.test(plain)
      ) {
        e.preventDefault();
        insertHtmlSnippet(markdownToEditableHtml(plain));
      }
    };

    const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
      if (!supportsImages || !onAddNoteAsset) return;
      const dropped = Array.from(e.dataTransfer.files ?? []).filter(
        (f) => f.type.startsWith("image/") || /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(f.name)
      );
      if (dropped.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      void handleInsertImageAssets(dropped);
    };

    return (
      <div className="flex h-full w-full flex-col bg-background">
        {/* Subtle Notion-style WYSIWYG Formatting Bar */}
        <div
          role="toolbar"
          aria-label="Markdown formatting tools"
          className="flex h-9 shrink-0 flex-nowrap items-center gap-0.5 overflow-x-auto border-b border-border bg-[var(--chrome)] px-2.5 select-none"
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
          {supportsImages && onAddNoteAsset && (
            <>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/bmp,image/svg+xml"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length > 0) {
                    void handleInsertImageAssets(files);
                  }
                  e.target.value = "";
                }}
              />
              <FormatBtn
                label="Insert image (or paste / drop)"
                onAction={() => imageInputRef.current?.click()}
              >
                <ImagePlus className="h-3.5 w-3.5 text-primary" />
              </FormatBtn>
            </>
          )}
          <FormatBtn label="Divider" onAction={() => runFormat("insertHorizontalRule")}>
            <Minus className="h-3.5 w-3.5" />
          </FormatBtn>

          {inTable && (
            <span className="ml-auto hidden md:inline whitespace-nowrap text-[11px] text-muted-foreground px-1.5">
              Tab: next cell · Enter: next row
            </span>
          )}
        </div>

        {/* Contextual Image Size & Remove Bar */}
        {hasSelectedImg && (
          <div
            role="toolbar"
            aria-label="Image sizing actions"
            className="flex h-9 shrink-0 flex-nowrap items-center gap-1 overflow-x-auto border-b border-border bg-card px-3 text-[11px] select-none"
          >
            <span className="mr-1 font-medium text-primary">Image:</span>
            <TableActionBtn onAction={() => handleResizeSelectedImg("320")} icon={null}>
              Small
            </TableActionBtn>
            <TableActionBtn onAction={() => handleResizeSelectedImg("560")} icon={null}>
              Medium
            </TableActionBtn>
            <TableActionBtn onAction={() => handleResizeSelectedImg(null)} icon={null}>
              Full width
            </TableActionBtn>
            <TableActionBtn
              onAction={handleRemoveSelectedImg}
              icon={<Trash2 className="h-3 w-3 text-destructive" />}
            >
              Remove
            </TableActionBtn>
          </div>
        )}

        {/* Contextual Rich-Text Table Controls (visible when cursor is inside a table) */}
        {inTable && (
          <div
            role="toolbar"
            aria-label="Markdown table actions"
            className="flex h-9 shrink-0 flex-nowrap items-center gap-1 overflow-x-auto border-b border-border bg-card px-3 text-[11px] select-none"
          >
            <span className="mr-1 font-medium text-primary">Table:</span>
            <TableActionBtn onAction={() => handleAddTableRow()} icon={<Plus className="h-3 w-3" />}>
              Row
            </TableActionBtn>
            <TableActionBtn onAction={handleAddTableCol} icon={<Plus className="h-3 w-3" />}>
              Col
            </TableActionBtn>
            <TableActionBtn onAction={handleDeleteTableRow} icon={<Minus className="h-3 w-3" />}>
              Row
            </TableActionBtn>
            <TableActionBtn onAction={handleDeleteTableCol} icon={<Minus className="h-3 w-3" />}>
              Col
            </TableActionBtn>
            <TableActionBtn
              onAction={handleExitTable}
              icon={<CornerDownLeft className="h-3 w-3" />}
            >
              Exit table
            </TableActionBtn>
            <TableActionBtn
              onAction={handleDeleteTable}
              icon={<Trash2 className="h-3 w-3 text-destructive" />}
            >
              Delete
            </TableActionBtn>
          </div>
        )}

        {/* Editable Notion Canvas */}
        <div
          ref={containerRef}
          onScroll={handleScroll}
          onDrop={handleCanvasDrop}
          onClick={(e) => {
            if (e.target === containerRef.current) {
              clearSelectedImage();
              editableRef.current?.focus();
              refreshActiveTableState();
            }
          }}
          className="flex-1 w-full overflow-y-auto bg-background px-6 py-7 sm:px-10 cursor-text"
        >
          <div
            ref={editableRef}
            contentEditable={Boolean(onChange)}
            suppressContentEditableWarning
            role="textbox"
            aria-multiline="true"
            aria-label={supportsImages ? "Editable note with text and images" : "Editable document preview"}
            data-placeholder={
              supportsImages
                ? "Start typing your note, paste screenshots (Ctrl+V), or click Insert image..."
                : "Start typing here, use headings, lists, checkboxes, or paste Markdown..."
            }
            onClick={(e) => {
              const target = e.target;
              if (target instanceof HTMLImageElement) {
                selectImageElement(target);
              } else {
                clearSelectedImage();
              }
            }}
            onInput={() => {
              emitMarkdown();
              refreshActiveTableState();
            }}
            onBlur={emitMarkdown}
            onMouseUp={refreshActiveTableState}
            onKeyUp={refreshActiveTableState}
            onFocus={refreshActiveTableState}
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

interface TableActionBtnProps {
  onAction: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}

const TableActionBtn: React.FC<TableActionBtnProps> = ({ onAction, icon, children }) => (
  <button
    type="button"
    onMouseDown={(e) => {
      e.preventDefault();
      onAction();
    }}
    className="inline-flex h-6 items-center gap-1 rounded border border-border bg-background px-2 text-[11px] font-medium text-foreground/85 transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
  >
    {icon}
    <span>{children}</span>
  </button>
);
