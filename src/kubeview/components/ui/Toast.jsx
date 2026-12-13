import { useState, useCallback, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { cn } from "../../utils/cn";

let toastId = 0;

export function useToasts() {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = "success", duration = 3000) => {
    const id = ++toastId;
    setToasts((prev) => [...prev, { id, message, type, duration }]);
    return id;
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, addToast, removeToast };
}

export function ToastContainer({ toasts, onRemove }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div className={cn("fixed bottom-12 right-5 z-[9999] flex flex-col gap-2 pointer-events-none")}>
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onRemove={onRemove} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onRemove }) {
  const timerRef = useRef(null);

  useEffect(() => {
    timerRef.current = setTimeout(() => {
      onRemove(toast.id);
    }, toast.duration);
    return () => clearTimeout(timerRef.current);
  }, [toast.id, toast.duration, onRemove]);

  const tones = { success: "success", warning: "warning", error: "danger", info: "primary" };
  const tone = tones[toast.type] || "primary";

  
  return (
    <div
      className={cn(
        "rounded-lg px-3 py-2.5 text-[13px] flex items-center gap-2.5",
        "max-w-[420px] pointer-events-auto shadow-pop animate-fade-in",
        "bg-surface border border-line-strong text-fg"
      )}
      style={{ borderLeft: `3px solid rgb(var(--${tone}))` }}
    >
      <span className="flex-1 break-words">{toast.message}</span>
      <button
        type="button"
        onClick={() => onRemove(toast.id)}
        className="p-0 text-muted hover:text-fg transition-colors"
      >
        <X size={14} />
      </button>
    </div>
  );
}