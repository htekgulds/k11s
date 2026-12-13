import { useState, useEffect, useMemo } from "react";
import { cn } from "../../utils/cn";
import { listIngressRules } from "../../api/ingressRules";

export function IngressRulesTab({ clusterId }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterText, setFilterText] = useState("");

  useEffect(() => {
    setLoading(true);
    setFilterText("");
    listIngressRules(clusterId)
      .then(setData)
      .catch(() => setData([]))
      .finally(() => setLoading(false));
  }, [clusterId]);

  const rows = useMemo(() => {
    if (!filterText) return data;
    const lf = filterText.toLowerCase();
    return data.filter((r) =>
      Object.values(r).some((v) => String(v).toLowerCase().includes(lf))
    );
  }, [data, filterText]);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className={cn(
        "flex items-center gap-1.5 px-3 py-[4px] flex-shrink-0",
        "bg-surface border-b border-line"
      )}>
        <input
          type="text"
          placeholder="Filter rules…"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          className={cn(
            "rounded px-2 py-[3px] text-[13px] outline-none",
            "bg-surface-2 border border-line-strong text-fg-2 w-[180px]",
            "focus:border-success/40"
          )}
        />
        <span className={cn("ml-auto text-xs", "text-faint")}>
          {(data || []).length} rules
        </span>
      </div>
      {loading ? (
        <div className={cn("flex-1 flex items-center justify-center gap-2", "text-success text-[13px]")}>
          Loading ingress rules…
        </div>
      ) : (
        <div className="flex-1 overflow-auto">
          <table className={cn("w-full border-collapse text-[13px]")}>
            <thead>
              <tr className={cn("sticky top-0 z-5 bg-surface")}>
                {["Host", "Path", "PathType", "Service", "Port", "TLS"].map((c) => (
                  <th
                    key={c}
                    className={cn(
                      "px-[13px] py-[7px] text-left",
                      "text-faint font-bold text-[11px] uppercase tracking-[0.09em]",
                      "border-b border-line cursor-pointer select-none whitespace-nowrap"
                    )}
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr
                  key={`${row.host}-${row.path}-${i}`}
                  className={cn(
                    "border-b border-line",
                    "hover:bg-surface-2 transition-colors duration-[70ms]"
                  )}
                >
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap font-semibold text-fg")}>
                    {row.host || "*"}
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap text-info ")}>
                    {row.path}
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap text-muted")}>
                    {row.path_type}
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap text-fg")}>
                    {row.service_name}
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap text-muted")}>
                    {row.service_port}
                  </td>
                  <td className={cn("px-[13px] py-[7px] whitespace-nowrap text-success")}>
                    {row.tls_hosts || "—"}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className={cn(
                      "p-12 text-center text-[13px]",
                      "text-faint"
                    )}
                  >
                    No ingress rules found{filterText ? ` matching "${filterText}"` : ""}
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