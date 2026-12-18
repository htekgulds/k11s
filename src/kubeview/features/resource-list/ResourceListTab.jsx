import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  createColumnHelper,
  flexRender,
} from "@tanstack/react-table";
import { Plus, Columns3, Search, X, ArrowUp, ArrowDown } from "lucide-react";
import { useHotkeys } from "react-hotkeys-hook";
import { getColumns, resourceMeta } from "../../constants";
import { nsColor } from "../../utils/colors";
import { Pill } from "../../components/ui/Pill";
import { Kbd } from "../../components/ui/Kbd";
import { Spinner } from "../../components/ui/Spinner";
import { StatusDot } from "../../components/ui/StatusDot";
import { deleteResource } from "../../api";
import { CreateCronJobModal } from "./CreateCronJobModal";
import { CreateJobModal } from "./CreateJobModal";
import { cn } from "../../utils/cn";

const columnHelper = createColumnHelper();

// Persistence keys
const getStorageKeys = (type) => ({
  visibility: `k11s_cols_${type}`,
  sorting: `k11s_sort_${type}`,
  order: `k11s_order_${type}`,
  sizing: `k11s_colw_${type}`,
});

// Load persisted state
const loadPersisted = (key, fallback) => {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch {
    return fallback;
  }
};

// Persist state to localStorage
const persist = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* ignore */ }
};

// Custom cell renderers
const CellRenderers = {
  status: (value) => <StatusDot status={value} />,
  namespace: (value) => value
    ? <span className="inline-flex items-center gap-1.5 text-fg-2"><span className="w-1.5 h-1.5 rounded-full" style={{ background: nsColor(value) }} />{value}</span>
    : <span className="text-faint">—</span>,
  restarts: (value) => {
    if (value > 5) return <span className="text-danger font-semibold tabular-nums">{value}</span>;
    if (value > 0) return <span className="text-warning font-semibold tabular-nums">{value}</span>;
    return <span className="tabular-nums">{value ?? "—"}</span>;
  },
  ready: (value, row) => (typeof value === "string" && value.startsWith("0") && !value.startsWith("0/0")
      && !["Completed", "Succeeded"].includes(row?.status))
    ? <span className="text-danger tabular-nums">{value}</span>
    : <span className="tabular-nums">{value ?? "—"}</span>,
  name: (value, row) => {
    const sub = row?.containers?.[0]?.image;
    return (
      <span className="block min-w-0">
        <span className="block truncate text-fg font-medium">{value ?? "—"}</span>
        {sub && <span className="block truncate text-[11px] text-muted font-mono mt-0.5">{sub}</span>}
      </span>
    );
  },
  type: (value) => value === "LoadBalancer"
    ? <Pill label={value} color="primary" />
    : <span>{value ?? "—"}</span>,
  external_ip: (value) => value && value !== "<none>"
    ? <span className="text-warning">{value}</span>
    : <span className="text-faint">{value ?? "—"}</span>,
  image: (value) => <span className="font-mono text-[12px] text-fg-2">{value ?? "—"}</span>,
  default: (value) => <span>{String(value ?? "—")}</span>,
};

// Build column definitions for react-table
const buildTableColumns = (type) => {
  const colDefs = getColumns(type);
  return colDefs.map((col) => {
    const id = col.id || col;
    const header = col.header || { ip: "IP", cluster_ip: "Cluster IP", external_ip: "External IP", cpu: "CPU" }[id] || id.replace(/_/g, " ");
    const renderer = CellRenderers[id] || CellRenderers.default;

    return columnHelper.accessor(id, {
      id,
      header,
      cell: (info) => renderer(info.getValue(), info.row.original),
      enableSorting: true,
      enableResizing: true,
      enableHiding: true,
      size: id === "name" ? 320 : 120,
      minSize: 60,
      maxSize: 400,
    });
  });
};

export function ResourceListTab({
  type,
  data,
  loading,
  onSelect,
  filter,
  setFilter,
  namespace,
  onRefresh,
  clusterId,
  active = true,
}) {
  const storageKeys = getStorageKeys(type);
  const allCols = useMemo(() => getColumns(type).map((c) => c.id || c), [type]);
  const tableColumns = useMemo(() => buildTableColumns(type), [type]);

  // State with persistence
  const [sorting, setSorting] = useState(() => {
    const saved = loadPersisted(storageKeys.sorting, []);
    return Array.isArray(saved) && saved.every((s) => s && typeof s.id === "string") ? saved : [];
  });
  const [columnVisibility, setColumnVisibility] = useState(() =>
    loadPersisted(storageKeys.visibility, allCols.reduce((acc, c) => ({ ...acc, [c]: true }), {}))
  );
  const [columnOrder, setColumnOrder] = useState(() =>
    loadPersisted(storageKeys.order, [])
  );
  const [columnSizing, setColumnSizing] = useState(() =>
    loadPersisted(storageKeys.sizing, {})
  );
  const [showColPicker, setShowColPicker] = useState(false);
  const colPickerRef = useRef(null);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [delConfirm, setDelConfirm] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCreateJobModal, setShowCreateJobModal] = useState(false);
  const [statusFilter, setStatusFilter] = useState(null);
  const [cursor, setCursor] = useState(-1);
  const filterRef = useRef(null);
  const bodyRef = useRef(null);

  // Persist changes
  useEffect(() => persist(storageKeys.sorting, sorting), [sorting, storageKeys.sorting]);
  useEffect(() => persist(storageKeys.visibility, columnVisibility), [columnVisibility, storageKeys.visibility]);
  useEffect(() => persist(storageKeys.sizing, columnSizing), [columnSizing, storageKeys.sizing]);
  useEffect(() => persist(storageKeys.order, columnOrder), [columnOrder, storageKeys.order]);

  // Sync with allCols changes (type switch)
  useEffect(() => {
    setColumnVisibility((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => { if (!allCols.includes(k)) delete next[k]; });
      allCols.forEach((c) => { if (next[c] === undefined) next[c] = true; });
      return next;
    });
    setColumnOrder((prev) => Array.isArray(prev) ? prev.filter((c) => allCols.includes(c)) : []);
  }, [allCols]);

  // Filter rows (namespace + text), then by status segment
  const scopedData = useMemo(() => {
    return data.filter((r) => {
      const nsOk = !namespace || namespace === "All" || r.namespace === namespace || !r.namespace;
      const txOk = !filter || Object.values(r).some((v) => String(v).toLowerCase().includes(filter.toLowerCase()));
      return nsOk && txOk;
    });
  }, [data, filter, namespace]);

  const statusCounts = useMemo(() => {
    const m = new Map();
    for (const r of scopedData) if (r.status) m.set(r.status, (m.get(r.status) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [scopedData]);

  const filteredData = useMemo(
    () => (statusFilter ? scopedData.filter((r) => r.status === statusFilter) : scopedData),
    [scopedData, statusFilter],
  );

  // Create the table
  const table = useReactTable({
    data: filteredData,
    columns: tableColumns,
    state: {
      sorting,
      columnVisibility,
      columnOrder,
      columnSizing,
    },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnOrderChange: setColumnOrder,
    onColumnSizingChange: setColumnSizing,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    manualFiltering: true,
    columnResizeMode: "onChange",
  });

  // Context menu handlers
  const handleCtxDelete = useCallback(() => {
    const row = ctxMenu?.row;
    if (!row || !clusterId) return;
    setCtxMenu(null);
    setDelConfirm(row);
  }, [ctxMenu, clusterId]);

  const confirmDelete = useCallback(async (row) => {
    setDelConfirm(null);
    try {
      await deleteResource(clusterId, type, row.name, row.namespace || "", null, false);
      onRefresh();
    } catch (e) {
      console.error("Delete failed:", e);
    }
  }, [clusterId, type, onRefresh]);

  // Click outside handlers
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [ctxMenu]);

  useEffect(() => {
    if (!showColPicker) return;
    const close = (e) => {
      if (colPickerRef.current && !colPickerRef.current.contains(e.target)) setShowColPicker(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [showColPicker]);

  const kind = type.replace(/s$/, "");
  const meta = resourceMeta(type);
  const rows = table.getRowModel().rows;

  // ── Keyboard: / filter, ↑↓ select, ↵ open ──────────────────────────────
  const hk = { enabled: active };
  useHotkeys("/", () => filterRef.current?.focus(), { ...hk, useKey: true, preventDefault: true }, [active]);
  useHotkeys("down", () => setCursor((c) => Math.min(c + 1, rows.length - 1)), { ...hk, preventDefault: true }, [rows.length, active]);
  useHotkeys("up", () => setCursor((c) => Math.max(c - 1, 0)), { ...hk, preventDefault: true }, [active]);
  useHotkeys("enter", () => { if (rows[cursor]) onSelect(rows[cursor].original); }, hk, [rows, cursor, onSelect, active]);
  // Ctrl/Cmd+Enter → open in a new tab
  useHotkeys("mod+enter", () => { if (rows[cursor]) onSelect(rows[cursor].original, { newTab: true }); },
    { ...hk, preventDefault: true }, [rows, cursor, onSelect, active]);

  useEffect(() => { setCursor(-1); }, [filter, namespace, statusFilter, type]);
  useEffect(() => {
    if (cursor < 0) return;
    bodyRef.current?.children[cursor]?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const total = data.length;
  const nsLabel = !namespace || namespace === "All" ? "all namespaces" : namespace;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-4 px-6 py-5 overflow-hidden">
      {/* Page header */}
      <div className="flex items-end gap-3 flex-shrink-0">
        <div className="min-w-0">
          <h1 className="m-0 text-[19px] font-semibold tracking-tight">{meta.label}</h1>
          <p className="mt-1 mb-0 text-muted">
            {loading ? "Loading…" : <>{scopedData.length}{scopedData.length !== total && ` of ${total}`} in <span className="text-fg-2 font-medium">{nsLabel}</span> · updated live</>}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div className="relative" ref={colPickerRef}>
            <button type="button" onClick={() => setShowColPicker((v) => !v)} className="btn">
              <Columns3 size={15} /> Columns
            </button>
            {showColPicker && (
              <div className="menu absolute top-[calc(100%+6px)] right-0 min-w-[180px] animate-fade-in">
                <div className="menu-label">Visible columns</div>
                {allCols.map((c) => (
                  <label key={c} className="menu-item select-none">
                    <input
                      type="checkbox"
                      checked={columnVisibility[c] !== false}
                      onChange={() => setColumnVisibility((v) => ({ ...v, [c]: v[c] === false }))}
                      className="accent-[rgb(var(--primary))]"
                    />
                    <span className="capitalize">{c.replace(/_/g, " ")}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          {(type === "cronjobs" || type === "jobs") && (
            <button
              type="button"
              onClick={() => (type === "cronjobs" ? setShowCreateModal(true) : setShowCreateJobModal(true))}
              className="btn-primary"
            >
              <Plus size={15} /> Create
            </button>
          )}
        </div>
      </div>

      {/* Table card */}
      <div className="card flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="flex items-center gap-1.5 px-3.5 py-3 border-b border-line flex-shrink-0">
          {statusCounts.length > 0 && (
            <div className="flex gap-0.5">
              {[[null, scopedData.length], ...statusCounts].map(([st, n]) => (
                <button
                  key={st || "all"}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={cn(
                    "flex items-center gap-1.5 px-2.5 py-[5px] rounded-[7px] text-[13px] font-medium cursor-pointer transition-colors",
                    statusFilter === st
                      ? "bg-surface-2 text-fg shadow-[inset_0_0_0_1px_rgb(var(--line-strong))]"
                      : "text-muted hover:text-fg"
                  )}
                >
                  {st || "All"}
                  <span className={cn("text-[11px]", statusFilter === st ? "text-muted" : "text-faint")}>{n}</span>
                </button>
              ))}
            </div>
          )}
          <div className="ml-auto w-[240px] h-[30px] flex items-center gap-2 px-2.5 rounded-[7px] border border-line focus-within:border-primary">
            <Search size={14} className="text-muted flex-shrink-0" />
            <input
              ref={filterRef}
              value={filter || ""}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") { setFilter(""); e.currentTarget.blur(); }
                if (e.key === "ArrowDown" || e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); setCursor(0); }
              }}
              placeholder={`Filter ${meta.label.toLowerCase()}`}
              className="flex-1 min-w-0 bg-transparent outline-none text-[13px] text-fg placeholder:text-muted"
            />
            {filter ? (
              <button type="button" onClick={() => setFilter("")} className="text-muted hover:text-fg"><X size={14} /></button>
            ) : (
              <Kbd keys="/" />
            )}
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          {loading && !data.length ? (
            <div className="flex items-center justify-center gap-2 py-20 text-muted"><Spinner /> Loading {meta.label.toLowerCase()}…</div>
          ) : (
          <table className="w-full border-collapse text-[13px] table-fixed">
            <thead>
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const sorted = header.column.getIsSorted();
                    return (
                      <th
                        key={header.id}
                        style={{ width: header.getSize() }}
                        onClick={header.column.getToggleSortingHandler()}
                        className={cn(
                          "sticky top-0 z-[5] bg-surface px-3.5 py-2.5 text-left text-[11px] font-medium capitalize",
                          "border-b border-line cursor-pointer select-none whitespace-nowrap relative",
                          sorted ? "text-fg" : "text-muted hover:text-fg-2"
                        )}
                      >
                        <span className="inline-flex items-center gap-1">
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sorted === "asc" && <ArrowUp size={12} />}
                          {sorted === "desc" && <ArrowDown size={12} />}
                        </span>
                        <div
                          onMouseDown={header.getResizeHandler()}
                          onTouchStart={header.getResizeHandler()}
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-2 bottom-2 w-[3px] rounded cursor-col-resize hover:bg-line-strong"
                        />
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody ref={bodyRef}>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={table.getVisibleLeafColumns().length} className="text-center py-20 text-muted">
                    No {meta.label.toLowerCase()} found{filter ? ` matching "${filter}"` : ""}
                  </td>
                </tr>
              ) : (
                rows.map((row, i) => (
                  <tr
                    key={row.id}
                    onClick={(e) => onSelect(row.original, { newTab: e.ctrlKey || e.metaKey })}
                    onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onSelect(row.original, { newTab: true, background: true }); } }}
                    onMouseMove={() => cursor !== i && cursor !== -1 && setCursor(i)}
                    onContextMenu={(e) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, row: row.original }); }}
                    className={cn(
                      "border-b border-line last:border-b-0 cursor-pointer transition-colors text-fg-2",
                      cursor === i ? "bg-primary/10 shadow-[inset_2px_0_0_rgb(var(--primary))]" : "hover:bg-surface-2"
                    )}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-3.5 py-[11px] whitespace-nowrap overflow-hidden text-ellipsis">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
          )}
        </div>
      </div>

      {/* Context Menu */}
      {ctxMenu && (
        <div className="menu fixed min-w-[180px] animate-fade-in" style={{ left: ctxMenu.x, top: ctxMenu.y }}>
          {[
            { label: "Copy name", fn: () => navigator.clipboard.writeText(ctxMenu.row.name) },
            { label: "Copy namespace", fn: () => navigator.clipboard.writeText(ctxMenu.row.namespace) },
            { label: `Copy ${kind}/name`, fn: () => navigator.clipboard.writeText(`${kind}/${ctxMenu.row.name}`) },
            { sep: true },
            { label: "Delete…", danger: true, fn: handleCtxDelete },
          ].map((it, i) => it.sep ? (
            <div key={i} className="my-1 border-t border-line" />
          ) : (
            <button
              key={it.label}
              type="button"
              onClick={() => { it.fn(); setCtxMenu(null); }}
              className={cn("menu-item", it.danger && "text-danger hover:text-danger")}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}

      {/* Delete Confirmation */}
      {delConfirm && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50" onClick={() => setDelConfirm(null)}>
          <div className="card shadow-pop p-5 w-[380px]" onClick={(e) => e.stopPropagation()}>
            <h3 className="m-0 text-[15px] font-semibold">Delete {kind}?</h3>
            <p className="mt-2 mb-5 text-fg-2 leading-relaxed">
              <span className="font-mono text-fg">{delConfirm.name}</span>
              {delConfirm.namespace && <> in <span className="text-fg">{delConfirm.namespace}</span></>} will be deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDelConfirm(null)} className="btn">Cancel</button>
              <button
                type="button"
                onClick={() => confirmDelete(delConfirm)}
                className="btn bg-danger border-danger text-white hover:bg-danger/90 hover:text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {showCreateModal && (
        <CreateCronJobModal
          clusterId={clusterId}
          onClose={() => setShowCreateModal(false)}
          onCreated={onRefresh}
        />
      )}
      {showCreateJobModal && (
        <CreateJobModal
          clusterId={clusterId}
          onClose={() => setShowCreateJobModal(false)}
          onCreated={onRefresh}
        />
      )}
    </div>
  );
}