import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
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

// metrics-server's --metric-resolution can't go below 10s (default 15s),
// so polling faster than that only returns the same sample.
const INTERVALS = [0, 10, 15, 20, 30];
const INTERVAL_KEY = "k11s_metrics_interval";

function loadInterval() {
  const v = Number(localStorage.getItem(INTERVAL_KEY));
  return INTERVALS.includes(v) ? v : 15;
}

function Toolbar({ interval, setInterval: setIv, onRefresh, busy }) {
  return (
    <div className="flex items-center gap-2 px-5 pt-4 text-[12px] text-muted">
      <span>Refresh</span>
      <select
        value={interval}
        onChange={(e) => setIv(Number(e.target.value))}
        className="bg-surface-2 border border-line rounded px-1.5 py-0.5 text-fg cursor-pointer"
      >
        {INTERVALS.map((v) => (
          <option key={v} value={v}>{v === 0 ? "Off" : `${v}s`}</option>
        ))}
      </select>
      <button
        type="button"
        onClick={onRefresh}
        title="Refresh now"
        className="w-6 h-6 grid place-items-center rounded hover:bg-surface-2 hover:text-fg"
      >
        <RefreshCw size={13} className={busy ? "animate-spin" : ""} />
      </button>
    </div>
  );
}

export function MetricsTab({ obj, clusterId, active = true }) {
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [interval, setIntervalState] = useState(loadInterval);
  const [tick, setTick] = useState(0);

  const setInterval_ = (v) => {
    setIntervalState(v);
    localStorage.setItem(INTERVAL_KEY, String(v));
  };

  // First load per pod shows the spinner; later refreshes keep the old values visible.
  useEffect(() => {
    setLoading(true);
    setMetrics(null);
  }, [obj?.namespace, obj?.name, clusterId]);

  useEffect(() => {
    if (!obj?.namespace || !obj?.name) return;
    let cancelled = false;
    setBusy(true);
    getPodMetrics(obj.namespace, obj.name, clusterId)
      .then((m) => { if (!cancelled) { setMetrics(m); setError(null); } })
      .catch((e) => { if (!cancelled) setError(String(e)); })
      .finally(() => { if (!cancelled) { setLoading(false); setBusy(false); } });
    return () => { cancelled = true; };
  }, [obj?.namespace, obj?.name, clusterId, tick]);

  // Poll only while this workspace tab is visible; catch up on return.
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) setTick((t) => t + 1);
    wasActive.current = active;
    if (!interval || !active) return;
    const id = window.setInterval(() => setTick((t) => t + 1), interval * 1000);
    return () => window.clearInterval(id);
  }, [interval, active]);

  const toolbar = (
    <Toolbar interval={interval} setInterval={setInterval_} onRefresh={() => setTick((t) => t + 1)} busy={busy} />
  );

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {toolbar}
      <div className="flex-1 overflow-auto">
        <MetricsBody loading={loading} error={error} metrics={metrics} />
      </div>
    </div>
  );
}

function MetricsBody({ loading, error, metrics }) {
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
    <div className={cn("p-5 flex flex-col gap-4")}>
      {metrics.map((m) => (
        <div
          key={m.name}
          className={cn(
            "p-3.5 rounded-lg border",
            "bg-surface border-line"
          )}
        >
          <div className="flex justify-between mb-2.5">
            <span className={cn("font-semibold text-[13px]", "text-fg ")}>
              {m.name}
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
              {m.cpu.toFixed(1)}m
              {m.cpu_limit > 0
                ? ` / ${m.cpu_limit.toFixed(0)}m`
                : ""}
              {m.cpu_request > 0
                ? ` (req ${m.cpu_request.toFixed(0)}m)`
                : ""}
            </div>
            {m.cpu_limit > 0 && (
              <Bar
                value={m.cpu}
                max={m.cpu_limit}
                label={`${(
                  (m.cpu / m.cpu_limit) *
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
              {m.memory.toFixed(1)} MiB
              {m.memory_limit > 0
                ? ` / ${m.memory_limit.toFixed(0)} MiB`
                : ""}
              {m.memory_request > 0
                ? ` (req ${m.memory_request.toFixed(0)} MiB)`
                : ""}
            </div>
            {m.memory_limit > 0 && (
              <Bar
                value={m.memory}
                max={m.memory_limit}
                label={`${(
                  (m.memory / m.memory_limit) *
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