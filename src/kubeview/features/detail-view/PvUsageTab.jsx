import { useMemo } from "react";
import { cn } from "../../utils/cn";
import { StatusDot } from "../../components/ui/StatusDot";

export function PvUsageTab({ data, loading, filter }) {
  const rows = useMemo(() => {
    if (!filter) return data || [];
    const lf = filter.toLowerCase();
    return (data || []).filter((r) =>
      Object.values(r).some((v) => String(v).toLowerCase().includes(lf))
    );
  }, [data, filter]);

  if (loading) {
    return (
      <div className={cn("flex-1 flex items-center justify-center gap-2", "text-success text-[13px]")}>
        Loading PV/PVC usage…
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className={cn(
        "flex items-center gap-1.5 px-3 py-[4px] flex-shrink-0",
        "bg-surface border-b border-line"
      )}>
        <span className={cn("text-xs", "text-faint")}>
          {(data || []).length} volumes
        </span>
      </div>
      <div className="flex-1 overflow-auto">
        <table className={cn("w-full border-collapse text-[13px]")}>
          <thead>
            <tr className={cn(
              "bg-surface text-muted uppercase tracking-[0.05em]",
              "text-xs sticky top-0 z-10"
            )}>
              <th className={cn("px-[10px] py-[6px] text-left border-b border-line")}>PV Name</th>
              <th className={cn("px-[10px] py-[6px] text-left border-b border-line")}>Capacity</th>
              <th className={cn("px-[10px] py-[6px] text-left border-b border-line")}>Status</th>
              <th className={cn("px-[10px] py-[6px] text-left border-b border-line")}>StorageClass</th>
              <th className={cn("px-[10px] py-[6px] text-left border-b border-line")}>PVC (NS/Name)</th>
              <th className={cn("px-[10px] py-[6px] text-left border-b border-line")}>Usage</th>
              <th className={cn("px-[10px] py-[6px] text-left border-b border-line")}>Age</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-5 text-center text-muted">
                  No persistent volumes found
                </td>
              </tr>
            ) : rows.map((r, i) => (
              <tr
                key={r.pv_name + "-" + i}
                className={cn(
                  "border-b border-line",
                  i % 2 === 0 ? "bg-transparent" : "bg-white/[0.015]"
                )}
              >
                <td className={cn("px-[10px] py-[5px] text-fg")}>{r.pv_name}</td>
                <td className={cn("px-[10px] py-[5px] text-fg")}>{r.capacity}</td>
                <td className="px-[10px] py-[5px]">
                  <StatusDot status={r.status.toLowerCase()} />
                  <span className={cn("ml-1.5 text-fg")}>{r.status}</span>
                </td>
                <td className={cn("px-[10px] py-[5px] text-fg")}>{r.storage_class}</td>
                <td className={cn("px-[10px] py-[5px] text-fg")}>{r.used_by}</td>
                <td className={cn("px-[10px] py-[5px]", r.usage_percent !== "—" ? "text-success" : "text-muted")}>
                  {r.usage_percent}
                </td>
                <td className={cn("px-[10px] py-[5px] text-muted")}>{r.age}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}