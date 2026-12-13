import { useCallback, useEffect, useState } from "react";
import { k8sInvoke } from "../../api";
import { exportContent } from "../../api/export";
import { cn } from "../../utils/cn";
import { Spinner } from "../../components/ui/Spinner";

export function EventsTab({ obj, clusterId }) {
  const [events, setEvents] = useState(null);
  const [fetching, setFetching] = useState(false);

  const load = useCallback(
    async () => {
      setFetching(true);
      try {
        const res = await k8sInvoke(
          "get_events",
          { name: obj.name, namespace: obj.namespace || null },
          clusterId,
        );
        setEvents(res);
      } catch (err) {
        setEvents({ events: [], error: String(err) });
      } finally {
        setFetching(false);
      }
    },
    [obj.name, obj.namespace, clusterId],
  );

  useEffect(() => { load(); }, [load]);

  const items = events?.events || [];
  const eventsText = items.length
    ? items
        .map(
          (ev) =>
            `[${ev.type}] ${ev.reason} (${ev.age})\n  From: ${ev.from}\n  Message: ${ev.message}`
        )
        .join("\n\n")
    : "No events";

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className={cn(
        "flex items-center gap-2 px-[10px] py-[5px] border-b border-line-strong flex-shrink-0",
        "bg-surface"
      )}>
        <span className={cn("text-xs", "text-primary")}>
          events
        </span>
        {fetching && <Spinner />}
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => exportContent(
            eventsText,
            `${obj.name}_events.txt`,
            [{ name: "Text", extensions: ["txt"] }],
          )}
          className={cn(
            "px-2 py-[2px] rounded text-xs cursor-pointer",
            "bg-transparent border border-line-strong text-muted",
            "hover:bg-surface-2 hover:border-line-strong hover:text-primary"
          )}
          title="Export to file"
        >
          ⬇ export
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        <table className={cn("w-full border-collapse text-[13px]")}>
          <thead>
            <tr className="sticky top-0 bg-surface">
              {["Type", "Reason", "Age", "From", "Message"].map((h) => (
                <th
                  key={h}
                  className={cn(
                    "text-left px-[13px] py-[7px] font-bold text-[11px] uppercase tracking-[0.09em]",
                    "text-faint border-b border-line"
                  )}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {fetching ? (
              <tr>
                <td colSpan={5} className="p-5">
                  <div className={cn("flex items-center gap-2 text-[13px]", "text-success")}>
                    <Spinner /> Loading…
                  </div>
                </td>
              </tr>
            ) : (
              items.map((ev, i) => (
                <tr key={i} className="border-b border-line">
                  <td
                    className={cn(
                      "px-[13px] py-[7px] font-bold",
                      ev.type === "Warning" ? "text-warning" : "text-success"
                    )}
                  >
                    {ev.type}
                  </td>
                  <td className="px-[13px] py-[7px] text-primary">{ev.reason}</td>
                  <td className="px-[13px] py-[7px] text-faint">{ev.age}</td>
                  <td className="px-[13px] py-[7px] text-faint">{ev.from}</td>
                  <td
                    className={cn(
                      "px-[13px] py-[7px] max-w-[300px] overflow-hidden text-ellipsis whitespace-nowrap",
                      "text-fg-2"
                    )}
                  >
                    {ev.message}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}