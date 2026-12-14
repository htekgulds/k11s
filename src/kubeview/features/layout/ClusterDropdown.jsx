import { useState, useEffect, useRef } from "react";
import { ChevronsUpDown, Check, FilePlus, FileInput, Network } from "lucide-react";
import { cn } from "../../utils/cn";
import { ENV_TONE } from "../../theme";

function initials(label = "") {
  const parts = label.split(/[-_.\s/:]+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || parts[0]?.[1] || "")).toUpperCase() || "K";
}

function Avatar({ cluster, size = 30 }) {
  return (
    <span
      className="rounded-lg grid place-items-center font-bold text-[11.5px] flex-shrink-0"
      style={{
        width: size, height: size,
        color: cluster.color,
        background: `color-mix(in srgb, ${cluster.color} 14%, transparent)`,
      }}
    >
      {initials(cluster.label)}
    </span>
  );
}

// Sidebar cluster switcher card + dropdown (switch / add kubeconfig).
export function ClusterDropdown({ clusters, activeCluster, onSwitch, onAddCluster, onAddKubeconfigByPath, onEditProxy }) {
  const [open, setOpen] = useState(false);
  const [pathMode, setPathMode] = useState(false);
  const [path, setPath] = useState("");
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setPathMode(false); }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  if (!activeCluster) return null;

  const submitPath = async () => {
    const p = path.trim();
    if (!p) return;
    await onAddKubeconfigByPath?.(p);
    setPath("");
    setPathMode(false);
    setOpen(false);
  };

  const meta = [activeCluster.env, activeCluster.provider, activeCluster.region !== "—" && activeCluster.region]
    .filter(Boolean).join(" · ");
  const proxyHost = activeCluster.proxy?.replace(/^[a-z0-9]+:\/\//, "");

  return (
    <div ref={ref} className="relative mx-3 mb-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "w-full flex items-center gap-2.5 p-2 rounded-[10px] border border-line bg-surface-2",
          "text-left cursor-pointer transition-colors hover:border-line-strong",
          open && "border-line-strong"
        )}
      >
        <Avatar cluster={activeCluster} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-[12.5px] text-fg">{activeCluster.label}</span>
          <span className="block truncate text-[11px] text-muted">
            {proxyHost ? <span className="inline-flex items-center gap-1" title={activeCluster.proxy}><Network size={11} className="text-primary" />via {proxyHost}</span> : meta}
          </span>
        </span>
        <ChevronsUpDown size={15} className="text-muted flex-shrink-0" />
      </button>

      {open && (
        <div className="menu absolute top-[calc(100%+6px)] left-0 right-0 max-h-[60vh] overflow-y-auto animate-fade-in">
          <div className="menu-label">Clusters</div>
          {clusters.map((cl) => {
            const tone = ENV_TONE[cl.env] || "muted";
            const isActive = cl.id === activeCluster.id;
            return (
              <button
                key={cl.id}
                type="button"
                onClick={() => { onSwitch(cl.id); setOpen(false); }}
                className={cn("menu-item", isActive && "text-fg")}
              >
                <Avatar cluster={cl} size={22} />
                <span className="truncate flex-1">{cl.label}</span>
                {cl.proxy && <Network size={13} className="text-muted flex-shrink-0" title={`Proxy: ${cl.proxy}`} />}
                <span
                  className="text-[10.5px] font-medium px-1.5 rounded"
                  style={{ color: `rgb(var(--${tone}))`, background: `rgb(var(--${tone}) / 0.12)` }}
                >
                  {cl.env}
                </span>
                {isActive && <Check size={14} className="text-primary" />}
              </button>
            );
          })}
          <div className="my-1 border-t border-line" />
          <button type="button" className="menu-item" onClick={() => { setOpen(false); onEditProxy?.(activeCluster); }}>
            <Network size={15} className="text-muted" />
            <span className="flex-1">Proxy…</span>
            {activeCluster.proxy && <span className="text-[11px] text-primary truncate max-w-[110px]">{proxyHost}</span>}
          </button>
          {pathMode ? (
            <div className="px-2 py-1.5 flex gap-1.5">
              <input
                autoFocus
                value={path}
                onChange={(e) => setPath(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") submitPath();
                  if (e.key === "Escape") { setPathMode(false); setPath(""); }
                }}
                placeholder="/path/to/kubeconfig"
                className="input h-[28px] text-xs flex-1 min-w-0 font-mono"
              />
              <button type="button" onClick={submitPath} className="btn-primary btn-sm">Add</button>
            </div>
          ) : (
            <>
              <button type="button" className="menu-item" onClick={() => { setOpen(false); onAddCluster?.(); }}>
                <FilePlus size={15} className="text-muted" /> Add kubeconfig file…
              </button>
              <button type="button" className="menu-item" onClick={() => setPathMode(true)}>
                <FileInput size={15} className="text-muted" /> Add by path…
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
