import { useCallback, useEffect, useState } from "react";
import { Plug, X, ChevronDown } from "lucide-react";
import { k8sInvoke } from "../../api";
import { cn } from "../../utils/cn";

export function PortForwardPanel({ clusterId }) {
  const [forwards, setForwards] = useState([]);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const list = await k8sInvoke("list_port_forwards", {}, clusterId);
      setForwards(Array.isArray(list) ? list : []);
      setError(null);
    } catch (err) {
      setError(String(err));
    }
  }, [clusterId]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);

  const handleStop = async (id) => {
    try {
      await k8sInvoke("stop_port_forward", { id }, clusterId);
      refresh();
    } catch (err) {
      setError(String(err));
    }
  };

  const count = forwards.length;

  return (
    <div>
      <button
        type="button"
        onClick={() => count && setOpen((v) => !v)}
        className={cn(
          "w-full flex items-center gap-2.5 px-2.5 py-[7px] rounded-lg text-left text-[13px] font-medium",
          "text-fg-2 transition-colors",
          count ? "cursor-pointer hover:bg-surface-2 hover:text-fg" : "cursor-default"
        )}
      >
        <Plug size={16} className="flex-shrink-0" />
        Port forwards
        <span className={cn(
          "ml-auto text-[11px] font-semibold px-1.5 rounded-md",
          count ? "text-success bg-success/10" : "text-faint"
        )}>
          {count}
        </span>
        {count > 0 && <ChevronDown size={14} className={cn("text-muted transition-transform", open && "rotate-180")} />}
      </button>
      {error && <div className="px-2.5 text-[11px] text-danger truncate" title={error}>{error}</div>}
      {open && count > 0 && (
        <div className="mt-0.5 mb-1 flex flex-col gap-0.5">
          {forwards.map((pf) => (
            <div key={pf.id} className="group flex items-center gap-2 pl-9 pr-2 py-1 rounded-md hover:bg-surface-2">
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-[12px] text-fg">:{pf.local_port} → {pf.remote_port}</span>
                <span className="block truncate text-[11px] text-muted">{pf.pod_name}</span>
              </span>
              <button
                type="button"
                onClick={() => handleStop(pf.id)}
                className="opacity-0 group-hover:opacity-100 text-muted hover:text-danger transition"
                title={`Stop forward ${pf.local_port}:${pf.remote_port}`}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
