import { useState } from "react";
import { ChevronRight, Box } from "lucide-react";
import { COMMON_RESOURCES, NAV_GROUPS, DASHBOARD_ICON } from "../../constants";
import { cn } from "../../utils/cn";
import { Kbd } from "../../components/ui/Kbd";
import { PortForwardPanel } from "../port-forward/PortForwardPanel";
import { ClusterDropdown } from "./ClusterDropdown";

const ERR_STATUSES = ["CrashLoopBackOff", "NotReady", "Error", "Failed", "OOMKilled"];

export function Sidebar({
  currentResource,
  clusters,
  activeCluster,
  onSwitchCluster,
  data,
  loading,
  onOpenResource,
  onAddCluster,
  onAddKubeconfigByPath,
  onEditProxy,
  discoveredResources,
}) {
  const [otherOpen, setOtherOpen] = useState(false);
  const otherResources = (discoveredResources || []).filter((r) => !r.is_common);

  const item = ({ key, label, Icon = Box, shortcut }) => {
    const items = data[key] || [];
    const hasErr = items.some((r) => ERR_STATUSES.includes(r.status));
    const active = currentResource === key;
    return (
      <button
        key={key}
        type="button"
        onClick={(e) => onOpenResource(key, { newTab: e.ctrlKey || e.metaKey })}
        onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onOpenResource(key, { newTab: true, background: true }); } }}
        className={cn(
          "group w-full flex items-center gap-2.5 px-2.5 py-[7px] rounded-lg text-left text-[13px] font-medium",
          "transition-colors cursor-pointer",
          active ? "bg-primary/10 text-primary" : "text-fg-2 hover:bg-surface-2 hover:text-fg"
        )}
      >
        <Icon size={16} className="flex-shrink-0" />
        <span className="truncate">{label}</span>
        <span className="ml-auto flex items-center gap-1.5">
          {shortcut && (
            <Kbd keys={shortcut} className="opacity-0 group-hover:opacity-100 transition-opacity delay-300" />
          )}
          {hasErr && <span className="w-1.5 h-1.5 rounded-full bg-danger" title="Has failing resources" />}
          <span className={cn("text-[11px] tabular-nums", active ? "text-primary" : "text-muted")}>
            {items.length || ""}
          </span>
        </span>
      </button>
    );
  };

  return (
    <aside className="w-[232px] h-full flex flex-col flex-shrink-0 bg-surface border-r border-line">
      <div className="h-14 flex items-center px-[18px] flex-shrink-0">
        <span className="relative font-mono font-extrabold text-[17px] leading-none text-fg">
          <span className="text-primary">›</span>k11s
          <span className="absolute left-0 -bottom-[5px] w-[13px] h-[3px] rounded-full bg-success" />
        </span>
      </div>

      <ClusterDropdown
        clusters={clusters}
        activeCluster={activeCluster}
        onSwitch={onSwitchCluster}
        onAddCluster={onAddCluster}
        onAddKubeconfigByPath={onAddKubeconfigByPath}
        onEditProxy={onEditProxy}
      />

      <nav className="flex-1 overflow-y-auto px-3 pb-3">
        {item({ key: "dashboard", label: "Overview", Icon: DASHBOARD_ICON })}

        {NAV_GROUPS.map((g) => (
          <div key={g.key}>
            <div className="mt-3.5 mb-1.5 px-2 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint">
              {g.label}
            </div>
            {COMMON_RESOURCES.filter((r) => r.group === g.key).map(item)}
          </div>
        ))}

        {otherResources.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setOtherOpen((v) => !v)}
              className="mt-3.5 mb-1.5 px-2 w-full flex items-center gap-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint hover:text-muted cursor-pointer"
            >
              <ChevronRight size={12} className={cn("transition-transform", otherOpen && "rotate-90")} />
              Other resources
              <span className="ml-auto normal-case tracking-normal font-medium">{otherResources.length}</span>
            </button>
            {otherOpen && otherResources.map((r) => item({ key: r.plural, label: r.kind || r.plural }))}
          </div>
        )}
      </nav>

      <div className="border-t border-line p-3 flex-shrink-0">
        <PortForwardPanel clusterId={activeCluster?.id} />
      </div>
    </aside>
  );
}
