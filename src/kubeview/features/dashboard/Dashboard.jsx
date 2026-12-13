import { useState, useEffect, useCallback } from "react";
import { RefreshCw, AlertTriangle, Info, Server, Cloud, Cpu, Database } from "lucide-react";
import { cn } from "../../utils/cn";
import { getClusterDashboard } from "../../api/dashboard";
import { PROVIDER_ICON } from "../../theme";
import { Spinner } from "../../components/ui/Spinner";

// ── Pieces ─────────────────────────────────────────────────────────────────

function StatCard({ icon, tone = "primary", label, value, sub }) {
  return (
    <div className="card p-4 flex items-center gap-3.5">
      <span
        className="w-10 h-10 rounded-[10px] grid place-items-center flex-shrink-0"
        style={{ color: `rgb(var(--${tone}))`, background: `rgb(var(--${tone}) / 0.12)` }}
      >
        {icon}
      </span>
      <div className="min-w-0">
        <div className="text-xs text-muted">{label}</div>
        <div className="text-[20px] font-semibold leading-tight tracking-tight">{value}</div>
        {sub && <div className="text-[11.5px] text-muted mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}

// ── Main Dashboard component ───────────────────────────────────────────────

export function Dashboard({ clusterId, onRefreshResource, onOpenResource }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchDashboard = useCallback(async () => {
    if (!clusterId) return;
    setLoading(true);
    setError(null);
    try {
      const result = await getClusterDashboard(clusterId);
      setData(result);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [clusterId]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  if (loading && !data) {
    return <div className="flex-1 flex items-center justify-center gap-2 text-muted"><Spinner /> Loading cluster overview…</div>;
  }

  if (error) {
    return (
      <div className="flex-1 px-6 py-5">
        <div className="card p-4 flex items-center gap-2 text-danger border-danger/30 bg-danger/10">
          <AlertTriangle size={16} /> Failed to load overview: {error}
        </div>
      </div>
    );
  }

  if (!data) return null;

  const { node_health: nh, resource_counts: rc, recent_events: events, cluster_info: ci } = data;
  const warnings = events.filter((e) => e.type === "Warning").length;

  const resources = [
    ["pods", "Pods", rc.pods], ["deployments", "Deployments", rc.deployments],
    ["statefulsets", "StatefulSets", rc.statefulsets], ["services", "Services", rc.services],
    ["ingresses", "Ingresses", rc.ingresses], ["configmaps", "ConfigMaps", rc.configmaps],
    ["secrets", "Secrets", rc.secrets], ["pvcs", "Volumes", rc.pvcs],
  ];

  return (
    <div className="flex-1 overflow-auto px-6 py-5 flex flex-col gap-5">
      <div className="flex items-end gap-3">
        <div>
          <h1 className="m-0 text-[19px] font-semibold tracking-tight">Overview</h1>
          <p className="mt-1 mb-0 text-muted flex items-center gap-1.5">
            {ci.name || clusterId} · Kubernetes {ci.version} ·
            <span className="inline-flex items-center gap-1">{PROVIDER_ICON[ci.platform?.toLowerCase()] || <Cloud size={12} />}{ci.platform}</span>
          </p>
        </div>
        <button type="button" onClick={fetchDashboard} className="btn ml-auto">
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(210px,1fr))]">
        <StatCard
          icon={<Server size={18} />}
          tone={nh.ready === nh.total ? "success" : nh.ready > 0 ? "warning" : "danger"}
          label="Nodes ready"
          value={`${nh.ready} / ${nh.total}`}
          sub={nh.not_ready || nh.unknown ? `${nh.not_ready} not ready · ${nh.unknown} unknown` : "All healthy"}
        />
        <StatCard icon={<Cpu size={18} />} tone="primary" label="CPU capacity" value={nh.total_cpu || "—"} sub="cores" />
        <StatCard icon={<Database size={18} />} tone="info" label="Memory capacity" value={nh.total_memory || "—"} />
        <StatCard
          icon={<AlertTriangle size={18} />}
          tone={warnings ? "warning" : "success"}
          label="Recent warnings"
          value={warnings}
          sub={`${events.length} events`}
        />
      </div>

      <div>
        <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint mb-2">Resources</div>
        <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
          {resources.map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              onClick={() => onOpenResource?.(key)}
              className="card px-4 py-3 text-left cursor-pointer transition-colors hover:border-line-strong hover:bg-surface-2"
            >
              <div className="text-[20px] font-semibold tracking-tight">{count}</div>
              <div className="text-xs text-muted">{label}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="px-4 py-3 border-b border-line flex items-center gap-2">
          <span className="font-semibold">Recent events</span>
          <span className="text-xs text-muted">{events.length}</span>
        </div>
        {events.length === 0 ? (
          <div className="px-4 py-6 text-center text-muted">No recent events.</div>
        ) : (
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="text-[11px] text-muted">
                <th className="text-left font-medium px-4 py-2.5 border-b border-line w-[110px]">Type</th>
                <th className="text-left font-medium px-4 py-2.5 border-b border-line w-[150px]">Reason</th>
                <th className="text-left font-medium px-4 py-2.5 border-b border-line">Object</th>
                <th className="text-left font-medium px-4 py-2.5 border-b border-line">Message</th>
                <th className="text-right font-medium px-4 py-2.5 border-b border-line w-[70px]">Count</th>
                <th className="text-right font-medium px-4 py-2.5 border-b border-line w-[80px]">Age</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev, i) => {
                const warn = ev.type === "Warning";
                return (
                  <tr key={`${ev.namespace}/${ev.name}/${i}`} className="border-b border-line last:border-b-0 text-fg-2">
                    <td className="px-4 py-2.5">
                      <span className={cn("badge", warn ? "text-warning bg-warning/10" : "text-primary bg-primary/10")}>
                        {warn ? <AlertTriangle size={12} /> : <Info size={12} />}{ev.type}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-fg">{ev.reason}</td>
                    <td className="px-4 py-2.5 truncate max-w-[260px]">{[ev.namespace, ev.name || ev.object].filter(Boolean).join("/")}</td>
                    <td className="px-4 py-2.5 truncate max-w-[420px]" title={ev.message}>{ev.message}</td>
                    <td className="px-4 py-2.5 text-right text-muted tabular-nums">{ev.count > 1 ? `×${ev.count}` : ""}</td>
                    <td className="px-4 py-2.5 text-right text-muted">{ev.last_seen || ev.age}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
