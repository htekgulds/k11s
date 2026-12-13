import { useState, useEffect, useRef, useMemo } from "react";
import { LayoutGrid, ChevronsUpDown, Check } from "lucide-react";
import { cn } from "../../utils/cn";
import { nsColor } from "../../utils/colors";

function computeAllNamespaces(data) {
  const set = new Set();
  set.add("All");
  for (const key of Object.keys(data)) {
    const arr = data[key];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (item.namespace) set.add(item.namespace);
    }
  }
  return [...set].sort((a, b) => {
    if (a === "All") return -1;
    if (b === "All") return 1;
    return a.localeCompare(b);
  });
}

export function NamespaceSwitcher({ activeNamespace, onNamespaceChange, data }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const ref = useRef(null);
  const inputRef = useRef(null);

  const allNs = useMemo(() => computeAllNamespaces(data), [data]);

  const filtered = useMemo(() => {
    if (!filter) return allNs;
    const q = filter.toLowerCase();
    return allNs.filter((ns) => ns.toLowerCase().includes(q));
  }, [allNs, filter]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
        setFilter("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  // Focus input when dropdown opens
  useEffect(() => {
    if (open && inputRef.current) {
      inputRef.current.focus();
    }
  }, [open]);

  const handleSelect = (ns) => {
    onNamespaceChange(ns);
    setOpen(false);
    setFilter("");
  };

  const display = activeNamespace || "All";
  const nsCount = allNs.length - 1; // exclude "All"


  return (
    <div ref={ref} className="relative flex-shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "h-[32px] flex items-center gap-2 px-2.5 rounded-lg border border-line bg-surface",
          "text-[13px] font-medium text-fg-2 cursor-pointer transition-colors hover:border-line-strong hover:text-fg",
          open && "border-line-strong text-fg"
        )}
        title={`Namespace: ${display} (${nsCount} total)`}
      >
        <LayoutGrid size={15} className="text-muted" />
        <span className="max-w-[140px] truncate">{display === "All" ? "All namespaces" : display}</span>
        <ChevronsUpDown size={14} className="text-muted" />
      </button>

      {open && (
        <div className="menu absolute top-[calc(100%+6px)] right-0 w-[240px] max-h-[340px] flex flex-col animate-fade-in">
          <div className="px-2 pt-1 pb-1.5 border-b border-line">
            <input
              ref={inputRef}
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter namespaces…"
              className="input h-[30px] w-full"
              onKeyDown={(e) => {
                if (e.key === "Escape") { setOpen(false); setFilter(""); }
                if (e.key === "Enter" && filtered.length > 0) { handleSelect(filtered[0]); }
              }}
            />
          </div>
          <div className="flex-1 overflow-y-auto py-1">
            {filtered.map((ns) => {
              const isActive = ns === activeNamespace || (ns === "All" && !activeNamespace);
              return (
                <button
                  key={ns}
                  type="button"
                  onClick={() => handleSelect(ns)}
                  className={cn("menu-item", isActive && "text-fg")}
                >
                  {ns === "All" ? (
                    <LayoutGrid size={13} className="text-muted" />
                  ) : (
                    <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: nsColor(ns) }} />
                  )}
                  <span className="truncate flex-1">{ns === "All" ? "All namespaces" : ns}</span>
                  {isActive && <Check size={14} className="text-primary" />}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="px-3 py-4 text-center text-xs text-muted">No namespaces match "{filter}"</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
