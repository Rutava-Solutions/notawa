import React, { useMemo, useRef, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type ColumnDef,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Braces,
  Check,
  ChevronRight,
  Copy,
  FileCode2,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import type { FileType, JsonPathStep, TableDataResult } from "@/types/editor";

interface DataTableViewProps {
  fileType: FileType;
  tableData: TableDataResult | null;
  isParsing: boolean;
  jsonPath: JsonPathStep[];
  onChangeJsonPath: (nextPath: JsonPathStep[]) => void;
  onSelectSheet?: (index: number) => void;
  onAddSheet?: () => void;
  onCellCommit: (rowIndex: number, colIndex: number, nextValue: string) => void;
  onHeaderCommit?: (colIndex: number, nextHeader: string) => void;
  onAddRow: () => void;
  onAddColumn?: () => void;
  onDeleteRow?: (rowIndex: number) => void;
  onCreateStarterTable?: () => void;
  onJumpToTextError: (line?: number | null, col?: number | null) => void;
}

interface RowRecord {
  __rowIndex: number;
  cells: string[];
  cellTypes: string[] | null;
}

function formatCopyPayload(val: string, cellType: string | null): string {
  if (cellType === "array" || cellType === "object") {
    try {
      return JSON.stringify(JSON.parse(val), null, 2);
    } catch {
      return val;
    }
  }
  return val;
}

function buildDrillSteps(
  tableData: TableDataResult,
  rowIndex: number,
  colIndex: number,
  rowCells: string[]
): JsonPathStep[] {
  switch (tableData.jsonKind) {
    case "object":
      return [{ type: "key", key: rowCells[0] ?? "" }];
    case "array_of_objects":
      return [
        { type: "index", index: rowIndex },
        { type: "key", key: tableData.headers[colIndex] ?? "" },
      ];
    case "array_of_arrays":
      return [
        { type: "index", index: rowIndex },
        { type: "index", index: colIndex },
      ];
    case "array_of_primitives":
      return [{ type: "index", index: rowIndex }];
    default:
      return [];
  }
}

interface NestedSummaryProps {
  raw: string;
  cellType: "array" | "object";
  onDrillIn: () => void;
}

const NestedCellSummary: React.FC<NestedSummaryProps> = ({ raw, cellType, onDrillIn }) => {
  const parsed = useMemo(() => {
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }, [raw]);

  if (cellType === "array" && Array.isArray(parsed)) {
    const count = parsed.length;
    const primitiveItems = parsed
      .slice(0, 3)
      .filter(
        (v) => v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean"
      );
    const hasPrimitivePreview = count > 0 && primitiveItems.length === Math.min(count, 3);
    const objectKeysPreview =
      count > 0 && parsed[0] && typeof parsed[0] === "object" && !Array.isArray(parsed[0])
        ? Object.keys(parsed[0] as Record<string, unknown>).slice(0, 3)
        : null;

    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDrillIn();
        }}
        title="Click to inspect nested list"
        className="group/nested flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-left cursor-pointer"
      >
        <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground group-hover/nested:border-primary/50">
          <List className="h-2.5 w-2.5 text-primary" />
          {count}
        </span>

        {count === 0 ? (
          <span className="truncate font-mono text-[11px] text-muted-foreground/70">[]</span>
        ) : hasPrimitivePreview ? (
          <span className="flex min-w-0 items-center gap-1 overflow-hidden">
            {primitiveItems.map((item, idx) => (
              <span
                key={idx}
                className="max-w-[90px] truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground/85"
              >
                {item === null ? "null" : String(item)}
              </span>
            ))}
            {count > 3 && (
              <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                +{count - 3}
              </span>
            )}
          </span>
        ) : objectKeysPreview ? (
          <span className="truncate font-mono text-[11px] text-muted-foreground">
            {`{${objectKeysPreview.join(", ")}${
              Object.keys(parsed[0] as Record<string, unknown>).length > 3 ? ", …" : ""
            }}`}
          </span>
        ) : (
          <span className="truncate font-mono text-[11px] text-muted-foreground">
            Nested items
          </span>
        )}

        <ChevronRight className="ml-auto h-3 w-3 shrink-0 text-muted-foreground/70 group-hover/nested:text-foreground" />
      </button>
    );
  }

  if (cellType === "object" && parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const keys = Object.keys(parsed as Record<string, unknown>);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onDrillIn();
        }}
        title="Click to inspect nested object"
        className="group/nested flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-left cursor-pointer"
      >
        <span className="inline-flex shrink-0 items-center gap-1 rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground group-hover/nested:border-primary/50">
          <Braces className="h-2.5 w-2.5 text-primary" />
          {keys.length}
        </span>
        <span className="truncate font-mono text-[11px] text-muted-foreground">
          {keys.length === 0
            ? "{}"
            : `${keys.slice(0, 3).join(", ")}${keys.length > 3 ? ", …" : ""}`}
        </span>
        <ChevronRight className="ml-auto h-3 w-3 shrink-0 text-muted-foreground/70 group-hover/nested:text-foreground" />
      </button>
    );
  }

  return <span className="truncate font-mono text-xs">{raw}</span>;
};

export const DataTableView: React.FC<DataTableViewProps> = ({
  fileType,
  tableData,
  isParsing,
  jsonPath,
  onChangeJsonPath,
  onSelectSheet,
  onAddSheet,
  onCellCommit,
  onHeaderCommit,
  onAddRow,
  onAddColumn,
  onDeleteRow,
  onCreateStarterTable,
  onJumpToTextError,
}) => {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [editingCell, setEditingCell] = useState<{ row: number; col: number } | null>(null);
  const [draftCellValue, setDraftCellValue] = useState("");
  const [editingHeader, setEditingHeader] = useState<number | null>(null);
  const [draftHeaderValue, setDraftHeaderValue] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const skipBlurRef = useRef(false);

  const handleCopyCell = async (
    e: React.MouseEvent,
    rowIdx: number,
    colIdx: number,
    val: string,
    cellType: string | null
  ) => {
    e.stopPropagation();
    const payload = formatCopyPayload(val, cellType);
    try {
      await navigator.clipboard.writeText(payload);
      const key = `${rowIdx}:${colIdx}`;
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1200);
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Failed to copy to clipboard");
    }
  };

  const navigateToPath = (nextPath: JsonPathStep[]) => {
    setSorting([]);
    setGlobalFilter("");
    setEditingCell(null);
    onChangeJsonPath(nextPath);
  };

  const records = useMemo<RowRecord[]>(() => {
    if (!tableData?.valid) return [];
    return tableData.rows.map((cells, idx) => ({
      __rowIndex: idx,
      cells,
      cellTypes: tableData.cellTypes?.[idx] ?? null,
    }));
  }, [tableData]);

  const columns = useMemo<ColumnDef<RowRecord>[]>(() => {
    if (!tableData?.valid) return [];
    const indexCol: ColumnDef<RowRecord> = {
      id: "__row_number",
      header: () => <span className="text-[11px] font-mono text-muted-foreground">#</span>,
      cell: ({ row }) => {
        const origIdx = row.original.__rowIndex;
        return (
          <div className="group/rowidx flex items-center justify-between gap-1">
            <span className="font-mono text-[11px] tabular-nums text-muted-foreground group-hover/rowidx:hidden">
              {origIdx + 1}
            </span>
            {onDeleteRow && (fileType === "csv" || fileType === "excel") ? (
              <button
                type="button"
                aria-label={`Delete row ${origIdx + 1}`}
                title="Delete row"
                onClick={() => onDeleteRow(origIdx)}
                className="hidden group-hover/rowidx:inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground hover:bg-destructive/15 hover:text-destructive cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            ) : (
              <span className="hidden group-hover/rowidx:inline font-mono text-[11px] tabular-nums text-muted-foreground">
                {origIdx + 1}
              </span>
            )}
          </div>
        );
      },
      enableSorting: false,
      size: 56,
    };

    const isEditableCell = (colIdx: number, cellType: string | null) => {
      if (cellType === "array" || cellType === "object") return false;
      if (
        fileType === "json" &&
        tableData.jsonKind === "array_of_primitives" &&
        colIdx === 0
      ) {
        return false;
      }
      if (fileType === "json" && tableData.jsonKind === "object" && colIdx === 0) {
        return false;
      }
      return true;
    };

    const moveToAdjacentEditable = (
      fromRow: number,
      fromCol: number,
      deltaRow: number,
      deltaCol: number
    ) => {
      const numRows = tableData.rows.length;
      const numCols = tableData.headers.length;
      let r = fromRow + deltaRow;
      let c = fromCol + deltaCol;
      if (deltaCol !== 0) {
        if (c >= numCols) {
          c = 0;
          r += 1;
        } else if (c < 0) {
          c = numCols - 1;
          r -= 1;
        }
      }
      if (r < 0 || r >= numRows || c < 0 || c >= numCols) {
        setEditingCell(null);
        return;
      }
      const nextVal = tableData.rows[r]?.[c] ?? "";
      const nextType = tableData.cellTypes?.[r]?.[c] ?? null;
      if (!isEditableCell(c, nextType)) {
        if (deltaCol !== 0) {
          moveToAdjacentEditable(r, c, 0, deltaCol);
          return;
        }
        setEditingCell(null);
        return;
      }
      setEditingCell({ row: r, col: c });
      setDraftCellValue(nextVal);
    };

    const dataCols: ColumnDef<RowRecord>[] = tableData.headers.map((header, colIdx) => ({
      id: `col_${colIdx}`,
      header: header || `Col ${colIdx + 1}`,
      accessorFn: (row) => row.cells[colIdx] ?? "",
      cell: ({ row }) => {
        const originalRowIdx = row.original.__rowIndex;
        const val = row.original.cells[colIdx] ?? "";
        const cellType = row.original.cellTypes?.[colIdx] ?? null;
        const isEditing =
          editingCell?.row === originalRowIdx && editingCell?.col === colIdx;
        const isCopied = copiedKey === `${originalRowIdx}:${colIdx}`;
        const isNested = cellType === "array" || cellType === "object";
        const editable = isEditableCell(colIdx, cellType);

        if (isEditing) {
          return (
            <input
              autoFocus
              aria-label={`Edit ${header || `Column ${colIdx + 1}`} row ${originalRowIdx + 1}`}
              value={draftCellValue}
              onFocus={() => {
                skipBlurRef.current = false;
              }}
              onChange={(e) => setDraftCellValue(e.target.value)}
              onBlur={(e) => {
                if (skipBlurRef.current) {
                  skipBlurRef.current = false;
                  return;
                }
                const nextVal = e.currentTarget.value;
                setEditingCell(null);
                if (nextVal !== val) {
                  onCellCommit(originalRowIdx, colIdx, nextVal);
                }
              }}
              onKeyDown={(e) => {
                const nextVal = e.currentTarget.value;
                if (e.key === "Enter") {
                  e.preventDefault();
                  skipBlurRef.current = true;
                  if (nextVal !== val) {
                    onCellCommit(originalRowIdx, colIdx, nextVal);
                  }
                  moveToAdjacentEditable(originalRowIdx, colIdx, 1, 0);
                } else if (e.key === "Tab") {
                  e.preventDefault();
                  skipBlurRef.current = true;
                  if (nextVal !== val) {
                    onCellCommit(originalRowIdx, colIdx, nextVal);
                  }
                  moveToAdjacentEditable(originalRowIdx, colIdx, 0, e.shiftKey ? -1 : 1);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  skipBlurRef.current = true;
                  setEditingCell(null);
                }
              }}
              className="h-6 w-full rounded border border-primary bg-background px-1.5 font-mono text-xs text-foreground outline-none"
            />
          );
        }

        const startEdit = () => {
          if (!editable) return;
          skipBlurRef.current = false;
          setEditingCell({ row: originalRowIdx, col: colIdx });
          setDraftCellValue(val);
        };

        return (
          <div
            onClick={editable ? startEdit : undefined}
            className="group/cell flex min-w-0 max-w-[420px] items-center justify-between gap-1.5"
          >
            {isNested ? (
              <NestedCellSummary
                raw={val}
                cellType={cellType}
                onDrillIn={() => {
                  const steps = buildDrillSteps(
                    tableData,
                    originalRowIdx,
                    colIdx,
                    row.original.cells
                  );
                  if (steps.length > 0) {
                    navigateToPath([...jsonPath, ...steps]);
                  }
                }}
              />
            ) : (
              <div
                title={
                  !editable
                    ? val
                    : val
                      ? `${val}\n(Click to edit)`
                      : "Click to edit cell"
                }
                className={
                  editable
                    ? "min-h-[22px] min-w-0 flex-1 truncate rounded px-1 py-0.5 font-mono text-xs tabular-nums transition-colors hover:bg-secondary/70 cursor-text"
                    : "min-h-[22px] min-w-0 flex-1 truncate px-1 py-0.5 font-mono text-xs tabular-nums"
                }
              >
                {val === "" ? (
                  <span className="text-muted-foreground/40 italic">empty</span>
                ) : (
                  val
                )}
              </div>
            )}

            <button
              type="button"
              onClick={(e) => handleCopyCell(e, originalRowIdx, colIdx, val, cellType)}
              onDoubleClick={(e) => e.stopPropagation()}
              aria-label={`Copy ${header || "cell"} value`}
              title="Copy to clipboard"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground/65 transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring group-hover/cell:text-muted-foreground cursor-pointer"
            >
              {isCopied ? (
                <Check className="h-3 w-3 text-emerald-500" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
          </div>
        );
      },
    }));

    return [indexCol, ...dataCols];
  }, [
    tableData,
    editingCell,
    draftCellValue,
    copiedKey,
    fileType,
    jsonPath,
    onCellCommit,
    onDeleteRow,
  ]);

  const table = useReactTable({
    data: records,
    columns,
    state: {
      sorting,
      globalFilter,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: (row, _colId, filterValue) => {
      const needle = String(filterValue).toLowerCase();
      if (!needle) return true;
      return row.original.cells.some((c) => c.toLowerCase().includes(needle));
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const tableRows = table.getRowModel().rows;

  const rowVirtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 36,
    overscan: 18,
  });

  if (isParsing) {
    return (
      <div className="flex h-full items-center justify-center bg-background text-xs text-muted-foreground">
        Parsing {fileType.toUpperCase()} data in background…
      </div>
    );
  }

  if (tableData && !tableData.valid) {
    return (
      <div className="flex h-full items-center justify-center bg-background p-6">
        <div className="w-full max-w-lg rounded-xl border border-destructive/40 bg-destructive/5 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
            <div className="min-w-0 flex-1 space-y-2">
              <h3 className="text-sm font-semibold text-foreground">
                Unable to render {fileType.toUpperCase()} Table View
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground break-words font-mono">
                {tableData.error ?? "Unknown syntax error."}
              </p>
              <div className="pt-2 flex items-center gap-2">
                {jsonPath.length > 0 && (
                  <Button size="sm" variant="outline" onClick={() => navigateToPath([])}>
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to root
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onJumpToTextError(tableData.errorLine, tableData.errorColumn)}
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  Switch to text view{tableData.errorLine ? ` (line ${tableData.errorLine})` : ""}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!tableData || tableData.headers.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-background p-6 text-center">
        <p className="text-xs text-muted-foreground">
          {jsonPath.length > 0
            ? "This nested JSON list or object is empty."
            : `No tabular records found in this ${fileType.toUpperCase()} document yet.`}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {jsonPath.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigateToPath(jsonPath.slice(0, -1))}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </Button>
          )}
          {(fileType === "csv" || fileType === "excel") && onCreateStarterTable && (
            <Button size="sm" onClick={onCreateStarterTable}>
              <Plus className="h-3.5 w-3.5" />
              Create editable table
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => onJumpToTextError(1, 1)}>
            <FileCode2 className="h-3.5 w-3.5" />
            Edit in text view
          </Button>
        </div>
      </div>
    );
  }

  const virtualItems = rowVirtualizer.getVirtualItems();
  const paddingTop = virtualItems.length > 0 ? virtualItems[0].start : 0;
  const paddingBottom =
    virtualItems.length > 0
      ? rowVirtualizer.getTotalSize() - virtualItems[virtualItems.length - 1].end
      : 0;

  const canAddRow =
    fileType === "csv" ||
    fileType === "excel" ||
    tableData.jsonKind === "array_of_objects" ||
    tableData.jsonKind === "array_of_arrays" ||
    tableData.jsonKind === "array_of_primitives";

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Excel Multi-Sheet Tabs */}
      {fileType === "excel" && tableData.sheetNames && tableData.sheetNames.length > 0 && (
        <div
          role="tablist"
          aria-label="Excel worksheets"
          className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-[var(--chrome)] px-2.5 select-none"
        >
          {tableData.sheetNames.map((sheetName, idx) => {
            const active = idx === (tableData.activeSheetIndex ?? 0);
            return (
              <button
                key={`${sheetName}-${idx}`}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectSheet?.(idx)}
                className={
                  active
                    ? "rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground"
                    : "rounded-md px-2.5 py-1 text-xs text-muted-foreground hover:bg-secondary/60 hover:text-foreground cursor-pointer"
                }
              >
                {sheetName}
              </button>
            );
          })}
          {onAddSheet && (
            <Button
              size="xs"
              variant="ghost"
              onClick={onAddSheet}
              aria-label="Add worksheet"
              className="ml-1"
            >
              <Plus className="h-3 w-3" />
              Sheet
            </Button>
          )}
        </div>
      )}

      {/* Nested JSON Breadcrumb Navigation */}
      {fileType === "json" && jsonPath.length > 0 && (
        <nav
          aria-label="JSON nested path"
          className="flex h-9 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-[var(--chrome)] px-3 text-xs select-none"
        >
          <Button
            size="xs"
            variant="ghost"
            onClick={() => navigateToPath(jsonPath.slice(0, -1))}
            className="mr-1 h-6 px-1.5"
            aria-label="Go up one level"
          >
            <ArrowLeft className="h-3 w-3" />
          </Button>

          <button
            type="button"
            onClick={() => navigateToPath([])}
            className="rounded px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
          >
            Root
          </button>

          {jsonPath.map((step, idx) => {
            const isLast = idx === jsonPath.length - 1;
            const label = step.type === "key" ? step.key : `[${step.index}]`;
            return (
              <React.Fragment key={`${label}-${idx}`}>
                <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground/60" />
                <button
                  type="button"
                  disabled={isLast}
                  onClick={() => navigateToPath(jsonPath.slice(0, idx + 1))}
                  className={
                    isLast
                      ? "rounded bg-background px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground shadow-2xs ring-1 ring-border"
                      : "rounded px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                  }
                >
                  {label}
                </button>
              </React.Fragment>
            );
          })}
        </nav>
      )}

      {/* Table sub-toolbar */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-3 border-b border-border bg-[var(--chrome)] px-3">
        <div className="relative flex items-center max-w-xs flex-1">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            type="text"
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Filter rows…"
            aria-label="Filter table rows"
            className="h-7 w-full rounded-md border border-input bg-background pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
          {globalFilter && (
            <button
              type="button"
              onClick={() => setGlobalFilter("")}
              aria-label="Clear filter"
              className="absolute right-2 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
          <span>
            {tableRows.length === tableData.totalRows
              ? `${tableData.totalRows.toLocaleString()} rows`
              : `${tableRows.length.toLocaleString()} of ${tableData.totalRows.toLocaleString()} rows`}
          </span>
          <span className="text-border">•</span>
          <span>{tableData.headers.length} columns</span>
          <span className="hidden md:inline text-border">•</span>
          <span className="hidden md:inline">Click cell to edit</span>
          {onAddColumn && (fileType === "csv" || fileType === "excel") && (
            <Button size="xs" variant="outline" onClick={onAddColumn} className="ml-1">
              <Plus className="h-3 w-3" />
              Col
            </Button>
          )}
          {canAddRow && (
            <Button size="xs" variant="outline" onClick={onAddRow}>
              <Plus className="h-3 w-3" />
              Row
            </Button>
          )}
        </div>
      </div>

      {/* Virtualized shadcn/ui + TanStack Table */}
      <div ref={scrollContainerRef} className="flex-1 overflow-auto">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-card shadow-[0_1px_0_0_var(--border)]">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  const dataColIdx = header.id.startsWith("col_")
                    ? Number(header.id.slice(4))
                    : -1;
                  const canEditHeader =
                    dataColIdx >= 0 &&
                    Boolean(onHeaderCommit) &&
                    (fileType === "csv" || fileType === "excel");
                  const isEditingThisHeader = editingHeader === dataColIdx;
                  const rawHeaderLabel =
                    dataColIdx >= 0 ? tableData.headers[dataColIdx] ?? "" : "";

                  return (
                    <TableHead
                      key={header.id}
                      style={
                        header.id === "__row_number" ? { width: 56, minWidth: 56 } : { minWidth: 150 }
                      }
                      className="whitespace-nowrap"
                    >
                      {isEditingThisHeader ? (
                        <input
                          autoFocus
                          aria-label={`Edit column header ${rawHeaderLabel || dataColIdx + 1}`}
                          value={draftHeaderValue}
                          onChange={(e) => setDraftHeaderValue(e.target.value)}
                          onBlur={() => {
                            setEditingHeader(null);
                            if (draftHeaderValue !== rawHeaderLabel) {
                              onHeaderCommit?.(dataColIdx, draftHeaderValue);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              setEditingHeader(null);
                              if (draftHeaderValue !== rawHeaderLabel) {
                                onHeaderCommit?.(dataColIdx, draftHeaderValue);
                              }
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              setEditingHeader(null);
                            }
                          }}
                          className="h-6 w-full rounded border border-primary bg-background px-1.5 font-mono text-xs text-foreground outline-none"
                        />
                      ) : canSort ? (
                        <div className="group/hdr flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onDoubleClick={() => {
                              if (!canEditHeader) return;
                              setEditingHeader(dataColIdx);
                              setDraftHeaderValue(rawHeaderLabel);
                            }}
                            onClick={header.column.getToggleSortingHandler()}
                            title={
                              canEditHeader
                                ? "Click to sort • Double-click to rename column"
                                : "Click to sort"
                            }
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium text-foreground/90 hover:text-foreground cursor-pointer"
                          >
                            <span className="truncate">
                              {flexRender(header.column.columnDef.header, header.getContext())}
                            </span>
                            {sorted === "asc" ? (
                              <ArrowUp className="h-3 w-3 shrink-0 text-primary" />
                            ) : sorted === "desc" ? (
                              <ArrowDown className="h-3 w-3 shrink-0 text-primary" />
                            ) : (
                              <ArrowUpDown className="h-3 w-3 shrink-0 opacity-35" />
                            )}
                          </button>
                          {canEditHeader && (
                            <button
                              type="button"
                              aria-label={`Rename column ${rawHeaderLabel || dataColIdx + 1}`}
                              title="Rename column"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingHeader(dataColIdx);
                                setDraftHeaderValue(rawHeaderLabel);
                              }}
                              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded opacity-0 group-hover/hdr:opacity-80 hover:opacity-100 hover:bg-accent text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              <Pencil className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>

          <TableBody>
            {paddingTop > 0 && (
              <tr>
                <td colSpan={columns.length} style={{ height: `${paddingTop}px`, padding: 0 }} />
              </tr>
            )}
            {virtualItems.map((virtualRow) => {
              const row = tableRows[virtualRow.index];
              return (
                <TableRow key={row.id} style={{ height: `${virtualRow.size}px` }}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              );
            })}
            {paddingBottom > 0 && (
              <tr>
                <td colSpan={columns.length} style={{ height: `${paddingBottom}px`, padding: 0 }} />
              </tr>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};
