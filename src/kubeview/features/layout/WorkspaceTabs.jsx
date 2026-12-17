import { useState } from "react";
import { X, Plus, Box } from "lucide-react";
import { COMMON_RESOURCES, DASHBOARD_ICON, resourceMeta } from "../../constants";
import { cn } from "../../utils/cn";

function tabInfo(ws) {
  if (ws.resource === "dashboard" && !ws.detail) return { Icon: DASHBOARD_ICON, label: "Overview" };
  const rt = ws.detail?.resourceType || ws.resource;
  const Icon = COMMON_RESOURCES.find((r) => r.key === rt)?.Icon || Box;
  return { Icon, label: ws.detail ? ws.detail.name : resourceMeta(rt).label };
}

// Browser-style tab strip; only rendered when 2+ tabs are open.
export function WorkspaceTabs({ workspaces, activeId, clusters, onActivate, onClose, onNew, onMove }) {
  const [dragId, setDragId] = useState(null);
  const multiCluster = new Set(workspaces.map((w) => w.clusterId)).size > 1;

  return (
    <div className="h-[38px] flex items-end gap-0.5 px-3 border-b border-line bg-surface flex-shrink-0 overflow-x-auto">
      {workspaces.map((ws, i) => {
        const { Icon, label } = tabInfo(ws);
        const cl = clusters.find((c) => c.id === ws.clusterId);
        const active = ws.id === activeId;
        const ns = ws.detail ? ws.detail.namespace : ws.namespace !== "All" ? ws.namespace : "";
        const title = [cl?.label || ws.clusterId, ns, label].filter(Boolean).join(" · ")
          + (i < 9 ? `  (Alt+${i + 1})` : "");
        return (
          <div
            key={ws.id}
            role="tab"
            aria-selected={active}
            title={title}
            draggable
            onDragStart={() => setDragId(ws.id)}
            onDragOver={(e) => { e.preventDefault(); if (dragId && dragId !== ws.id) onMove(dragId, ws.id); }}
            onDragEnd={() => setDragId(null)}
            onClick={() => onActivate(ws.id)}
            onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onClose(ws.id); } }}
            className={cn(
              "group relative h-[32px] min-w-[120px] max-w-[220px] flex items-center gap-2 pl-3 pr-1.5",
              "rounded-t-lg text-[12.5px] font-medium cursor-pointer select-none transition-colors",
              active
                ? "bg-bg text-fg shadow-[inset_0_0_0_1px_rgb(var(--line)),0_1px_0_rgb(var(--bg))] -mb-px"
                : "text-muted hover:text-fg hover:bg-surface-2"
            )}
          >
            {active && <span className="absolute left-2 right-2 top-0 h-[2px] rounded-full bg-primary" />}
            {multiCluster && (
              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: cl?.color }} />
            )}
            <Icon size={14} className={cn("flex-shrink-0", active ? "text-primary" : "")} />
            <span className="truncate flex-1">{label}</span>
            <button
              type="button"
              aria-label="Close tab"
              onClick={(e) => { e.stopPropagation(); onClose(ws.id); }}
              className={cn(
                "w-5 h-5 grid place-items-center rounded text-muted hover:text-fg hover:bg-line flex-shrink-0",
                active ? "opacity-100" : "opacity-0 group-hover:opacity-100"
              )}
            >
              <X size={12} />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={onNew}
        title="New tab (Ctrl+T)"
        className="mb-1 ml-1 w-7 h-7 grid place-items-center rounded-md text-muted hover:text-fg hover:bg-surface-2 flex-shrink-0"
      >
        <Plus size={15} />
      </button>
    </div>
  );
}
