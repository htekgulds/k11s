import { useEffect, useState } from "react";
import { getPodMetrics } from "../../api/metrics";
import { cn } from "../../utils/cn";

function Bar({ value, max, label, color }) {
  const pct = max > 0 ? Math.min((value / max) * 100, 100) : 0;
  const barColor =
    color || (pct > 90 ? "rgb(var(--danger))" : pct > 70 ? "rgb(var(--warning))" : "rgb(var(--success))");
  return (
    <div className="flex items-center gap-1.5 mt-1">
      <div className="flex-1 h-2.5 bg-surface-2 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%`, background: barColor }}
        />
      </div>
      <span className="text-xs min-w-[60px] text-right" style={{ color: barColor }}>
        {label}
      </span>
    </div>
  );
}

export function MetricsTab({ obj, clusterId }) {
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!obj?.namespace || !obj?.name) return;
    setLoading(true);
    setError(null);
    getPodMetrics(obj.namespace, obj.name, clusterId)
      .then((m) => {
        setMetrics(m);
        setLoading(false);
      })
      .catch((e) => {
        setError(String(e));
        setLoading(false);
      });
  }, [obj?.namespace, obj?.name, clusterId]);

  if (loading) {
    return (
      <div className={cn("p-6", "text-muted text-[13px]")}>
        Loading metrics…
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <div className={cn("text-danger text-[13px] mb-2")}>
          ⚠ {error}
        </div>
        {error.toLowerCase().includes("metrics-server") && (
          <div className={cn("text-primary text-[13px] leading-relaxed")}>
            The metrics-server must be installed in the cluster to view resource usage.
            <br />
            Install with:
            <pre className={cn(
              "mt-1.5 p-3 rounded bg-surface-2 text-[13px] text-info overflow-auto"
            )}>
              kubectl apply -f{" "}
              https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
            </pre>
          </div>
        )}
      </div>
    );
  }

  if (!metrics || metrics.length === 0) {
    return (
      <div className={cn("p-6", "text-muted text-[13px]")}>
        No metrics available for this pod.
      </div>
    );
  }

  return (
    <div className={cn("p-5 flex flex-col gap-4 overflow-auto h-full")}>
      {metrics.map((m) => (
        <div
          key={m.container}
          className={cn(
            "p-3.5 rounded-lg border",
            "bg-surface border-line"
          )}
        >
          <div className="flex justify-between mb-2.5">
            <span className={cn("font-semibold text-[13px]", "text-fg ")}>
              {m.container}
            </span>
            <span className={cn("text-[11px]", "text-muted")}>
              {new Date(m.timestamp).toLocaleTimeString()}
            </span>
          </div>

          {/* CPU */}
          <div className="mb-2.5">
            <div className={cn("text-xs mb-0.5", "text-primary")}>
              CPU
            </div>
            <div className={cn("text-[11px] mb-0.5", "text-fg")}>
              {m.cpu_usage_millicores.toFixed(1)}m
              {m.cpu_limit_millicores != null
                ? ` / ${m.cpu_limit_millicores.toFixed(0)}m`
                : ""}
              {m.cpu_request_millicores != null
                ? ` (req ${m.cpu_request_millicores.toFixed(0)}m)`
                : ""}
            </div>
            {m.cpu_limit_millicores != null && (
              <Bar
                value={m.cpu_usage_millicores}
                max={m.cpu_limit_millicores}
                label={`${(
                  (m.cpu_usage_millicores / m.cpu_limit_millicores) *
                  100
                ).toFixed(0)}%`}
                color="rgb(var(--primary))"
              />
            )}
          </div>

          {/* Memory */}
          <div>
            <div className={cn("text-xs mb-0.5", "text-info")}>
              Memory
            </div>
            <div className={cn("text-[11px] mb-0.5", "text-fg")}>
              {m.mem_usage_mib.toFixed(1)} MiB
              {m.mem_limit_mib != null
                ? ` / ${m.mem_limit_mib.toFixed(0)} MiB`
                : ""}
              {m.mem_request_mib != null
                ? ` (req ${m.mem_request_mib.toFixed(0)} MiB)`
                : ""}
            </div>
            {m.mem_limit_mib != null && (
              <Bar
                value={m.mem_usage_mib}
                max={m.mem_limit_mib}
                label={`${(
                  (m.mem_usage_mib / m.mem_limit_mib) *
                  100
                ).toFixed(0)}%`}
                color="rgb(var(--info))"
              />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}