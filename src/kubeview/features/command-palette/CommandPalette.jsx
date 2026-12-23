import { useEffect, useRef, useState } from "react";
import { Box, Boxes, Server } from "lucide-react";
import { useHotkeys } from "react-hotkeys-hook";
import { cn } from "../../utils/cn";

// Ctrl+K: jump to a resource type (Deployments, ServiceAccounts, CRDs…) by name,
// kind or short name. Ctrl+Shift+K: switch cluster. Tab toggles between the two.
// Enter applies to the current tab, Ctrl+Enter opens a new one.
const MODES = {
  resource: { Icon: Boxes, label: "Resources", placeholder: "Go to resource type… (deploy, sa, ingress, crd)", empty: "No matching resource type" },
  cluster: { Icon: Server, label: "Clusters", placeholder: "Switch cluster…", empty: "No matching cluster" },
};

export function CommandPalette({ open, query, setQuery, items, onClose, inputRef, mode = "resource", onModeChange }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef(null);

  useEffect(() => {
    if (open) setSelectedIndex(0);
  }, [open]);

  useEffect(() => {
    const el = listRef.current?.children[selectedIndex];
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  const run = (item, opts = {}) => {
    if (!item) return;
    item.fn(opts);
    onClose();
  };

  const hk = { enableOnFormTags: true, enabled: open, preventDefault: true };
  useHotkeys("down", () => setSelectedIndex((i) => Math.min(i + 1, items.length - 1)), hk, [items.length, open]);
  useHotkeys("up", () => setSelectedIndex((i) => Math.max(i - 1, 0)), hk, [open]);
  useHotkeys("enter", () => run(items[selectedIndex]), hk, [items, selectedIndex, open]);
  useHotkeys("mod+enter", () => run(items[selectedIndex], { newTab: true }), hk, [items, selectedIndex, open]);
  useHotkeys("tab", () => { onModeChange?.(mode === "cluster" ? "resource" : "cluster"); setSelectedIndex(0); }, hk, [mode, open, onModeChange]);

  const M = MODES[mode] || MODES.resource;

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[2000] flex items-start justify-center pt-[13vh] bg-black/50 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-[min(580px,90vw)] rounded-[14px] overflow-hidden bg-surface border border-line-strong shadow-pop animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-line">
          <M.Icon size={17} className="text-primary flex-shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder={M.placeholder}
            className="flex-1 bg-transparent border-none outline-none text-[14px] text-fg placeholder:text-muted"
          />
          <div className="flex items-center rounded-md border border-line p-0.5 flex-shrink-0">
            {Object.entries(MODES).map(([key, m]) => (
              <button
                key={key}
                type="button"
                title={`${m.label} (${key === "cluster" ? "Ctrl Shift K" : "Ctrl K"})`}
                onClick={() => { onModeChange?.(key); setSelectedIndex(0); inputRef?.current?.focus(); }}
                className={cn(
                  "flex items-center gap-1 px-1.5 py-0.5 rounded text-[11.5px] cursor-pointer",
                  mode === key ? "bg-primary/15 text-primary" : "text-muted hover:text-fg"
                )}
              >
                <m.Icon size={12} />
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <div ref={listRef} className="max-h-[380px] overflow-y-auto p-2">
          {items.map((item, idx) => {
            const isSelected = selectedIndex === idx;
            const Icon = item.Icon || Box;
            return (
              <button
                key={`${item.label}-${idx}`}
                type="button"
                onClick={(e) => run(item, { newTab: e.ctrlKey || e.metaKey })}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={cn(
                  "flex items-center gap-2.5 w-full text-left px-2.5 py-2 rounded-lg text-[13px] cursor-pointer",
                  isSelected ? "bg-primary/10 text-fg" : "text-fg-2"
                )}
              >
                {item.clusterColor ? (
                  <span className="relative flex-shrink-0">
                    <Server size={15} className={isSelected ? "text-primary" : "text-muted"} />
                    <span className="absolute -right-0.5 -bottom-0.5 w-[7px] h-[7px] rounded-full ring-2 ring-surface" style={{ background: item.clusterColor }} />
                  </span>
                ) : (
                  <Icon size={15} className={cn("flex-shrink-0", isSelected ? "text-primary" : "text-muted")} />
                )}
                <span className="truncate">{item.label}</span>
                <span className="flex-1 min-w-0 truncate text-[11.5px] text-faint">{item.hint}</span>
                {isSelected && <kbd className="kbd">↵</kbd>}
              </button>
            );
          })}
          {!items.length && <div className="px-3 py-5 text-center text-muted">{M.empty}</div>}
        </div>
        <div className="flex gap-4 px-4 py-2.5 border-t border-line bg-surface-2 text-[11.5px] text-muted">
          <span className="flex items-center gap-1.5"><kbd className="kbd">↑</kbd><kbd className="kbd">↓</kbd> select</span>
          <span className="flex items-center gap-1.5"><kbd className="kbd">↵</kbd> open</span>
          <span className="flex items-center gap-1.5"><kbd className="kbd">Ctrl</kbd><kbd className="kbd">↵</kbd> new tab</span>
          <span className="flex items-center gap-1.5"><kbd className="kbd">Tab</kbd> {mode === "cluster" ? "resources" : "clusters"}</span>
          <span className="flex items-center gap-1.5"><kbd className="kbd">Esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}
