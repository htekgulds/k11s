import { useMemo } from "react";
import { cn } from "../../utils/cn";
import { StatusDot } from "../../components/ui/StatusDot";
import { nsColor } from "../../utils/colors";

export function HelmReleasesTab({ data, loading, filter }) {
  const rows = useMemo(() => {
    if (!data) return [];
    if (!filter) return data;
    const lf = filter.toLowerCase();
    return data.filter((r) =>
      Object.values(r).some((v) => String(v).toLowerCase().includes(lf))
    );
  }, [data, filter]);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className={cn(
        "flex items-center gap-1.5 px-3 py-[4px] flex-shrink-0",
        "bg-surface border-b border-line"
      )}>
        <span className={cn("text-xs", "text-faint")}>
          {(data || []).length} releases
        </span>
      </div>
      {loading ? (
        <div className={cn("flex-1 flex items-center justify-center gap-2", "text-success text-[13px]")}>
          Loading helm releases…
        </div>
      ) : (
        <div className="flex-1 overflow-auto">
          <table className={cn("w-full border-collapse text-[13px]")}>
            <thead>
              <tr className={cn("sticky top-0 z-5 bg-surface")}>
                {["name", "namespace", "chart", "version", "status", "revision", "updated"].map((c) => (
                  <th
                    key={c}
                    className={cn(
                      "px-[13px] py-[7px] text-left",
                      "text-faint font-bold text-[11px] uppercase tracking-[0.09em]",
                      "border-b border-line cursor-pointer select-none whitespace-nowrap"
                    )}
                  >
                    {c.replace(/_/g, " ")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr
                  key={`${row.namespace}-${row.name}-${i}`}
                  className={cn(
                    "border-b border-line",
                    "hover:bg-surface-2 transition-colors duration-[70ms]"
                  )}
                >
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap font-semibold text-fg")}>
                    {row.name}
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap")}>
                    <span
                      className="text-[13px]"
                      style={{ color: nsColor(row.namespace) }}
                    >
                      {row.namespace}
                    </span>
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap text-info text-xs")}>
                    {row.chart}
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap text-muted")}>
                    {row.version}
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap")}>
                    <StatusDot status={row.status} />
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap text-muted")}>
                    v{row.revision}
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap text-muted text-xs")}>
                    {row.updated ? row.updated.slice(0, 19).replace("T", " ") : "—"}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className={cn(
                      "p-12 text-center text-[13px]",
                      "text-faint"
                    )}
                  >
                    No helm releases found{filter ? ` matching "${filter}"` : ""}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}