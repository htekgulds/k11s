import { useState, useRef, useEffect, useCallback } from "react";
import { cn } from "../../utils/cn";

export function Dropdown({ value, options, onChange, className }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const handleClickOutside = useCallback((e) => {
    if (ref.current && !ref.current.contains(e.target)) setOpen(false);
  }, []);

  useEffect(() => {
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [handleClickOutside]);

  return (
    <div ref={ref} className={cn("relative inline-block", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "w-full flex items-center gap-2 px-2 py-1 rounded",
          "bg-surface-2 border border-line-strong text-primary",
          "text-xs outline-none cursor-pointer",
          "hover:bg-surface-2 transition-colors whitespace-nowrap"
        )}
      >
        <span className="truncate flex-1">{value}</span>
        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[1rem] text-faint">▾</span>
      </button>
      {open && (
        <div className={cn(
          "absolute top-full left-0 right-0 z-[100] mt-1 rounded",
          "bg-surface-2 border border-line-strong max-h-[200px] overflow-y-auto"
        )}>
          {options.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => { onChange(opt); setOpen(false); }}
              className={cn(
                "w-full text-left px-2 py-1 text-xs cursor-pointer",
                "hover:bg-surface-2 transition-colors",
                opt === value
                  ? "bg-surface-2 text-primary"
                  : "text-muted"
              )}
            >
              {opt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}