import { cn } from "../../utils/cn";
import { nsColor } from "../../utils/colors";
import { FieldRow } from "../../components/ui/FieldRow";
import { Pill } from "../../components/ui/Pill";
import { StatusDot } from "../../components/ui/StatusDot";
import { kindColor } from "../../utils/colors";
import { STATUS_COLOR } from "../../theme";

function detailFields(obj, type) {
  if (type === "pods") {
    return [
      { l: "Status", v: <StatusDot status={obj.status} /> },
      { l: "Namespace", v: <Pill label={obj.namespace} color={nsColor(obj.namespace)} /> },
      {
        l: "Ready",
        v: (
          <span className={cn("font-bold", obj.ready?.startsWith("0") ? "text-danger" : "text-success")}>
            {obj.ready}
          </span>
        ),
      },
      {
        l: "Restarts",
        v: (
          <span className={cn(
            "font-bold",
            obj.restarts > 5 ? "text-danger" : obj.restarts > 0 ? "text-warning" : "text-success"
          )}>
            {obj.restarts}
          </span>
        ),
      },
      { l: "Node", v: <span className="text-primary ">{obj.node}</span> },
      { l: "Pod IP", v: <span className="text-fg ">{obj.ip}</span> },
      { l: "Image", v: <span className="text-info ">{obj.image}</span>, wide: true },
      { l: "Age", v: <span className="text-muted ">{obj.age}</span> },
    ];
  }
  if (type === "deployments") {
    return [
      {
        l: "Ready",
        v: (
          <span className={cn("font-bold", obj.ready?.startsWith("0") ? "text-danger" : "text-success")}>
            {obj.ready}
          </span>
        ),
      },
      { l: "Namespace", v: <Pill label={obj.namespace} color={nsColor(obj.namespace)} /> },
      { l: "Up-to-date", v: <span className="text-fg ">{obj.up_to_date}</span> },
      {
        l: "Available",
        v: (
          <span className={cn("font-bold", obj.available === 0 ? "text-danger" : "text-success")}>
            {obj.available}
          </span>
        ),
      },
      { l: "Strategy", v: <Pill label={obj.strategy || "RollingUpdate"} color="rgb(var(--primary))" /> },
      { l: "Image", v: <span className="text-info ">{obj.image}</span>, wide: true },
      { l: "Age", v: <span className="text-muted ">{obj.age}</span> },
    ];
  }
  if (type === "services") {
    return [
      {
        l: "Type",
        v: <Pill label={obj.type} color={obj.type === "LoadBalancer" ? "rgb(var(--success))" : "rgb(var(--primary))"} />,
      },
      { l: "Namespace", v: <Pill label={obj.namespace} color={nsColor(obj.namespace)} /> },
      { l: "Cluster IP", v: <span className="text-primary ">{obj.cluster_ip}</span> },
      {
        l: "External IP",
        v: (
          <span className={cn("", obj.external_ip === "<none>" ? "text-faint" : "text-warning")}>
            {obj.external_ip}
          </span>
        ),
      },
      { l: "Ports", v: <span className="text-warning ">{obj.ports}</span>, wide: true },
      { l: "Age", v: <span className="text-muted ">{obj.age}</span> },
    ];
  }
  if (type === "nodes") {
    return [
      { l: "Status", v: <StatusDot status={obj.status} /> },
      { l: "Roles", v: <Pill label={obj.roles} color="rgb(var(--primary))" /> },
      { l: "Version", v: <span className="text-info ">{obj.version}</span> },
      { l: "CPU", v: <span className="text-warning ">{obj.cpu}</span> },
      { l: "Memory", v: <span className="text-success ">{obj.mem}</span> },
      { l: "Pods", v: <span className="text-fg ">{obj.pods}</span> },
      { l: "Age", v: <span className="text-muted ">{obj.age}</span> },
    ];
  }
  return Object.entries(obj).map(([k, v]) => ({
    l: k.replace(/_/g, " "),
    v: <span className="text-fg ">{String(v)}</span>,
  }));
}

export function InfoTab({ obj, type, related, onNavigate }) {
  return (
    <div className="flex-1 flex min-w-0">
      <div className="flex-1 overflow-y-auto p-[14px_18px]">
        <div className="grid grid-cols-2 gap-x-[22px]">
          {detailFields(obj, type).map((f, i) => (
            <FieldRow key={i} label={f.l} wide={f.wide}>
              {f.v}
            </FieldRow>
          ))}
        </div>
        <div className="mt-[18px]">
          <div className={cn(
            "text-[11px] uppercase tracking-[0.1em] text-faint mb-[7px]"
          )}>
            Labels
          </div>
          <div className="flex gap-[5px] flex-wrap">
            {[`app=${obj.name.split("-")[0]}`, `env=prod`, `managed-by=helm`].map((l) => (
              <span
                key={l}
                className={cn(
                  "px-2 py-0.5 rounded text-xs ",
                  "bg-surface-2 border border-line text-fg-2"
                )}
              >
                {l}
              </span>
            ))}
          </div>
        </div>
      </div>
      {related.length > 0 && (
        <div className={cn(
          "w-[200px] border-l border-line overflow-y-auto flex-shrink-0",
          "bg-surface"
        )}>
          <div className={cn(
            "px-[11px] py-[4px] text-[11px] uppercase tracking-[0.1em] ",
            "text-faint"
          )}>
            Related
          </div>
          {related.map((r, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onNavigate(r.resourceType, r.obj)}
              className={cn(
                "w-full flex flex-col gap-[2px] text-left bg-transparent border-none",
                "border-b border-line px-[11px] py-[7px] cursor-pointer",
                "hover:bg-surface-2 transition-colors"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold" style={{ color: kindColor(r.kind) }}>
                  {r.kind}
                </span>
                <span
                  className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                  style={{ background: STATUS_COLOR[r.status] || "rgb(var(--muted))" }}
                />
              </div>
              <span className={cn(
                "text-[13px] overflow-hidden text-ellipsis whitespace-nowrap",
                "text-fg-2"
              )}>
                {r.name}
              </span>
              {r.ns && <span className="text-xs" style={{ color: nsColor(r.ns) }}>{r.ns}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}