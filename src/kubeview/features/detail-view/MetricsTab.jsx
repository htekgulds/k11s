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
const HISTORY_MS = 5 * 60 * 1000;

// htop-style mini chart over the last HISTORY_MS. Y scale: limit if set, else peak.
function Sparkline({ points, field, limit, color }) {
  const W = 300, H = 44;
  const now = Date.now();
  const vals = points.map((p) => p[field]);
  const peak = Math.max(...vals, 0);
  const max = limit > 0 ? Math.max(limit, peak) : peak * 1.25 || 1;
  const x = (t) => W - ((now - t) / HISTORY_MS) * W;
  const y = (v) => H - (v / max) * (H - 2) - 1;
  const line = points.map((p) => `${x(p.t).toFixed(1)},${y(p[field]).toFixed(1)}`).join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <div className="relative mt-1.5 h-11 rounded bg-surface-2 overflow-hidden">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="rgb(var(--line))" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        {points.length > 1 && (
          <>
            <polygon
              points={`${x(first.t).toFixed(1)},${H} ${line} ${x(last.t).toFixed(1)},${H}`}
              fill={color} fillOpacity="0.15"
            />
            <polyline points={line} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </>
        )}
      </svg>
      {points.length < 2 && (
        <div className="absolute inset-0 grid place-items-center text-[10.5px] text-faint">collecting…</div>
      )}
      <span className="absolute left-1.5 top-0.5 text-[10px] text-faint">5m</span>
    </div>
  );
}

function loadInterval() {
  const v = Number(localStorage.getItem(INTERVAL_KEY));
  return INTERVALS.includes(v) ? v : 15;
}

function Toolbar({ interval, setInterval: setIv, onRefresh, busy, live }) {
  return (
    <div className="flex items-center gap-2 px-5 pt-4 text-[12px] text-muted">
      <span
        className={cn("relative w-2 h-2 rounded-full", live ? "bg-success" : "bg-faint")}
        title={live ? "Live" : "Auto-refresh off"}
      >
        {live && <span className="absolute inset-0 rounded-full bg-success animate-ping opacity-60" />}
      </span>
      <span>{live ? "Live" : "Paused"}</span>
      <span className="w-px h-3.5 bg-line mx-1" />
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

  // Per-container samples kept while the tab is open (metrics-server has no history).
  const [history, setHistory] = useState({});

  // First load per pod shows the spinner; later refreshes keep the old values visible.
  useEffect(() => {
    setLoading(true);
    setMetrics(null);
    setHistory({});
  }, [obj?.namespace, obj?.name, clusterId]);

  const record = (list) => {
    const now = Date.now();
    setHistory((prev) => {
      const next = {};
      for (const m of list) {
        const t = Date.parse(m.timestamp) || now;
        const pts = (prev[m.name] || []).filter((p) => p.t >= now - HISTORY_MS);
        // Same sample from metrics-server → don't add a duplicate point.
        if (!pts.length || pts[pts.length - 1].t !== t) pts.push({ t, cpu: m.cpu, mem: m.memory });
        next[m.name] = pts;
      }
      return next;
    });
  };

  useEffect(() => {
    if (!obj?.namespace || !obj?.name) return;
    let cancelled = false;
    setBusy(true);
    getPodMetrics(obj.namespace, obj.name, clusterId)
      .then((m) => { if (!cancelled) { setMetrics(m); setError(null); record(m); } })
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
    <Toolbar
      interval={interval} setInterval={setInterval_} onRefresh={() => setTick((t) => t + 1)}
      busy={busy} live={!!interval && active && !error}
    />
  );

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      {toolbar}
      <div className="flex-1 overflow-auto">
        <MetricsBody loading={loading} error={error} metrics={metrics} history={history} />
      </div>
    </div>
  );
}

function MetricsBody({ loading, error, metrics, history }) {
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
    <div className="p-5 grid gap-4 grid-cols-[repeat(auto-fill,minmax(340px,1fr))]">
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
            <Sparkline points={history[m.name] || []} field="cpu" limit={m.cpu_limit} color="rgb(var(--primary))" />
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
            <Sparkline points={history[m.name] || []} field="mem" limit={m.memory_limit} color="rgb(var(--info))" />
          </div>
        </div>
      ))}
    </div>
  );
}