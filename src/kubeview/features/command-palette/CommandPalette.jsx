import { useCallback, useEffect, useRef, useState } from "react";
import { Search, CornerDownRight } from "lucide-react";
import { Spinner } from "../../components/ui/Spinner";
import { useHotkeys } from "react-hotkeys-hook";
import { cn } from "../../utils/cn";

export function CommandPalette({ open, query, setQuery, items, onClose, inputRef, stale }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const visible = items.filter((i) => !i.separator).slice(0, 10);
  const listRef = useRef(null);

  useEffect(() => {
    if (open) setSelectedIndex(0);
  }, [open]);

  useEffect(() => {
    const el = listRef.current?.children[selectedIndex];
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  useHotkeys("down", () => setSelectedIndex((i) => Math.min(i + 1, visible.length - 1)), { enableOnFormTags: true, enabled: open, preventDefault: true }, [visible.length, open]);
  useHotkeys("up", () => setSelectedIndex((i) => Math.max(i - 1, 0)), { enableOnFormTags: true, enabled: open, preventDefault: true }, [open]);
  useHotkeys("enter", () => {
    const item = visible[selectedIndex];
    if (item) { item.fn(); onClose(); }
  }, { enableOnFormTags: true, enabled: open }, [visible, selectedIndex, onClose, open]);

  const runItem = useCallback((item) => {
    item.fn();
    onClose();
  }, [onClose]);

  if (!open) return null;

  let renderIdx = 0;
  const hasResources = items.some((i) => i.obj);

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
          <Search size={17} className="text-muted flex-shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search resources, open a view, switch cluster…"
            className="flex-1 bg-transparent border-none outline-none text-[14px] text-fg placeholder:text-muted"
          />
          {stale && <Spinner size={14} />}
          <kbd className="kbd">Esc</kbd>
        </div>
        <div ref={listRef} className="max-h-[360px] overflow-y-auto p-2">
          {hasResources && <div className="menu-label">Resources</div>}
          {items.map((item, i) => {
            if (item.separator) {
              return <div key={`sep-${i}`} className="menu-label mt-1">Actions</div>;
            }
            const idx = renderIdx++;
            const isSelected = selectedIndex === idx;
            return (
              <button
                key={i}
                type="button"
                onClick={() => runItem(item)}
                onMouseEnter={() => setSelectedIndex(idx)}
                className={cn(
                  "flex items-center gap-2.5 w-full text-left px-2.5 py-2 rounded-lg text-[13px] cursor-pointer",
                  isSelected ? "bg-primary/10 text-fg" : "text-fg-2"
                )}
              >
                {item.clusterColor ? (
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: item.clusterColor }} />
                ) : (
                  <CornerDownRight size={14} className="text-muted flex-shrink-0" />
                )}
                <span className="truncate flex-1 min-w-0">{item.label}</span>
                {isSelected && <kbd className="kbd">↵</kbd>}
              </button>
            );
          })}
          {!items.length && <div className="px-3 py-5 text-center text-muted">No match</div>}
        </div>
        <div className="flex gap-4 px-4 py-2.5 border-t border-line bg-surface-2 text-[11.5px] text-muted">
          <span className="flex items-center gap-1.5"><kbd className="kbd">↑</kbd><kbd className="kbd">↓</kbd> select</span>
          <span className="flex items-center gap-1.5"><kbd className="kbd">↵</kbd> open</span>
          <span className="flex items-center gap-1.5"><kbd className="kbd">Esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}
