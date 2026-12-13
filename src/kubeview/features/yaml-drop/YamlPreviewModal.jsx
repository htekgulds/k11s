import { useState } from "react";
import { applyYaml } from "../../api";
import { cn } from "../../utils/cn";
import { Spinner } from "../../components/ui/Spinner";

const COMMON_NAMESPACES = ["default", "kube-system", "kube-public", "kube-node-lease"];

export function YamlPreviewModal({ open, yamlContent, fileName, clusterId, onClose }) {
  const [namespace, setNamespace] = useState("");
  const [namespaceInput, setNamespaceInput] = useState("");
  const [useCustomNs, setUseCustomNs] = useState(false);
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState(null);

  if (!open) return null;

  const effectiveNamespace = useCustomNs ? namespaceInput : namespace;

  const handleApply = async () => {
    setApplying(true);
    setResult(null);
    try {
      const res = await applyYaml(clusterId, yamlContent, effectiveNamespace || null);
      setResult({ ok: true, message: res });
    } catch (err) {
      setResult({ ok: false, message: String(err) });
    } finally {
      setApplying(false);
    }
  };

  const handleClose = () => {
    setNamespace("");
    setNamespaceInput("");
    setUseCustomNs(false);
    setResult(null);
    onClose();
  };

  return (
    <div
      className={cn(
        "fixed inset-0 z-[2500] flex items-center justify-center",
        "bg-black/82 animate-[fadeIn_0.13s_ease]"
      )}
      onClick={handleClose}
    >
      <div
        className={cn(
          "w-[min(720px,92vw)] max-h-[85vh] flex flex-col overflow-hidden",
          "bg-surface border border-line-strong rounded-lg",
          "shadow-[0_24px_64px_rgba(0,0,0,0.95)]"
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={cn(
          "px-[14px] py-[10px] border-b border-line",
          "flex items-center gap-[9px] flex-shrink-0"
        )}>
          <span className={cn("text-[13px] text-success font-mono")}>
            📄 {fileName || "YAML preview"}
          </span>
          <button
            type="button"
            onClick={handleClose}
            className={cn(
              "ml-auto px-[8px] py-[2px] rounded text-xs font-mono cursor-pointer",
              "bg-transparent border border-line-strong text-muted",
              "hover:bg-surface-2 hover:border-line-strong hover:text-primary"
            )}
          >
            ✕ close
          </button>
        </div>

        {/* YAML content */}
        <div className="flex-1 overflow-auto p-[10px_14px] min-h-[200px]">
          <pre className={cn(
            "m-0 font-mono text-[13px] leading-[1.9] whitespace-pre-wrap",
            "bg-surface border border-line-strong rounded p-[10px]"
          )}>
            {yamlContent.split("\n").map((line, i) => {
              const ind = line.match(/^(\s*)/)?.[1]?.length ?? 0;
              let c = "rgb(var(--muted))";
              if (line.trim().startsWith("#")) c = "rgb(var(--faint))";
              else if (ind === 0 && /\w+:/.test(line)) c = "rgb(var(--primary))";
              else if (ind <= 2 && /\w+:/.test(line)) c = "rgb(var(--info))";
              else if (/\w+:/.test(line)) c = "rgb(var(--primary))";
              else if (/^(\s*)-/.test(line)) c = "rgb(var(--success))";
              else c = "rgb(var(--warning))";
              return (
                <span key={i} className="block" style={{ color: c }}>
                  {line}
                </span>
              );
            })}
          </pre>
        </div>

        {/* Namespace override + Apply */}
        <div className={cn(
          "px-[14px] py-[10px] border-t border-line",
          "flex items-center gap-[10px] flex-shrink-0 flex-wrap"
        )}>
          {/* Namespace selector */}
          <div className="flex items-center gap-[6px]">
            <span className={cn("text-xs text-muted font-mono")}>
              Namespace:
            </span>
            {!useCustomNs ? (
              <select
                value={namespace}
                onChange={(e) => setNamespace(e.target.value)}
                className={cn(
                  "px-[6px] py-[2px] rounded text-xs font-mono outline-none cursor-pointer",
                  "bg-surface-2 border border-line-strong text-primary max-w-[160px]"
                )}
              >
                <option value="">— use from YAML —</option>
                {COMMON_NAMESPACES.map((ns) => (
                  <option key={ns} value={ns}>{ns}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={namespaceInput}
                onChange={(e) => setNamespaceInput(e.target.value)}
                placeholder="custom namespace"
                className={cn(
                  "px-[6px] py-[2px] rounded text-xs font-mono outline-none w-[140px]",
                  "bg-surface-2 border border-line-strong text-primary"
                )}
              />
            )}
            <button
              type="button"
              onClick={() => { setUseCustomNs((p) => !p); setNamespace(""); setNamespaceInput(""); }}
              className={cn(
                "text-[11px] font-mono cursor-pointer underline",
                "bg-transparent border-none text-muted",
                "hover:text-primary"
              )}
            >
              {useCustomNs ? "pick" : "custom"}
            </button>
          </div>

          <div className="flex-1" />

          {/* Result message */}
          {result && (
            <span className={cn(
              "text-xs font-mono max-w-[280px] overflow-hidden text-ellipsis whitespace-nowrap",
              result.ok ? "text-success" : "text-danger"
            )}>
              {result.ok ? "✅ " : "❌ "}{result.message}
            </span>
          )}

          {/* Apply button */}
          <button
            type="button"
            onClick={handleApply}
            disabled={applying}
            className={cn(
              "px-[14px] py-[4px] rounded text-[13px] font-mono",
              "flex items-center gap-[6px] transition-colors",
              applying
                ? "bg-success/10 border border-success/30 text-faint cursor-not-allowed"
                : "bg-transparent border border-success/30 text-success hover:bg-success/10 hover:border-success/40 cursor-pointer"
            )}
          >
            {applying && <Spinner />}
            {applying ? "applying…" : "▶ apply"}
          </button>
        </div>
      </div>
    </div>
  );
}