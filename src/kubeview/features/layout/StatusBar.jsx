import { Fragment } from "react";
import { cn } from "../../utils/cn";

// Bottom bar: connection state on the left, context-aware shortcut hints on
// the right (subtle — the main way shortcuts are surfaced).
export function StatusBar({ activeCluster, connected, kubeconfigPaths, hints = [] }) {
  return (
    <footer className="h-[30px] flex items-center gap-[18px] px-[22px] flex-shrink-0 bg-surface border-t border-line text-[11.5px] text-muted">
      <span className="flex items-center gap-[7px]">
        <span className={cn("w-[7px] h-[7px] rounded-full", connected ? "bg-success" : "bg-danger")} />
        {connected ? "Connected" : "Disconnected"} · {activeCluster?.label}
      </span>
      <span>{kubeconfigPaths?.length || 0} kubeconfig</span>
      <div className="ml-auto flex items-center gap-4 opacity-80">
        {hints.map(({ keys, label }) => (
          <span key={label} className="flex items-center gap-[5px]">
            {keys.map((k, i) => (
              <Fragment key={k}>
                {i > 0 && k !== "–" && null}
                {k === "–" ? <span>–</span> : <kbd className="kbd text-[10px] leading-[14px] min-w-[16px] px-1">{k}</kbd>}
              </Fragment>
            ))}
            {label}
          </span>
        ))}
      </div>
    </footer>
  );
}
