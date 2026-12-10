import { useCallback, useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import {
  execPodShell,
  execPodStdin,
  execPodStop,
  execPodResize,
  onShellOutput,
} from "../../api";
import { cn } from "../../utils/cn";

function decodeBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

const THEME = {
  background: "#020408",
  foreground: "#c8d6e5",
  cursor: "#39ff8a",
  cursorAccent: "#020408",
  selectionBackground: "#1e3a5288",
};

export function ShellTab({ obj, clusterId }) {
  const containers = (obj.containers || []).map((c) => c.name).filter(Boolean);
  const [container, setContainer] = useState(containers[0] || "");
  const [status, setStatus] = useState("idle"); // idle | connecting | running | ended | error

  const hostRef = useRef(null);
  const termRef = useRef(null);
  const fitRef = useRef(null);
  const sessionRef = useRef(null);
  // Output can arrive before execPodShell() resolves with the session id;
  // buffer it while connecting and flush once the id is known.
  const pendingRef = useRef(null);
  const handleRef = useRef(null);

  // ── Terminal instance (one per tab) ───────────────────────────────────
  useEffect(() => {
    const term = new Terminal({
      fontFamily: "'JetBrains Mono', monospace",
      fontSize: 12,
      lineHeight: 1.2,
      cursorBlink: true,
      scrollback: 5000,
      theme: THEME,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(hostRef.current);
    fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    const dataSub = term.onData((d) => {
      if (sessionRef.current) execPodStdin(sessionRef.current, d).catch(() => {});
    });
    const resizeSub = term.onResize(({ cols, rows }) => {
      if (sessionRef.current) execPodResize(sessionRef.current, cols, rows).catch(() => {});
    });

    const ro = new ResizeObserver(() => {
      try { fit.fit(); } catch { /* host not visible */ }
    });
    ro.observe(hostRef.current);

    return () => {
      ro.disconnect();
      dataSub.dispose();
      resizeSub.dispose();
      term.dispose();
      termRef.current = null;
    };
  }, []);

  // ── Output events ─────────────────────────────────────────────────────
  useEffect(() => {
    const handle = (payload) => {
      const term = termRef.current;
      if (!term) return;
      if (payload.type === "data") {
        term.write(decodeBase64(payload.data));
      } else if (payload.type === "exit") {
        sessionRef.current = null;
        term.write("\r\n\x1b[2m--- session ended ---\x1b[0m\r\n");
        setStatus("ended");
      }
    };

    handleRef.current = handle;

    let unlisten = null;
    let cancelled = false;
    onShellOutput((payload) => {
      if (pendingRef.current) {
        pendingRef.current.push(payload);
        return;
      }
      if (payload.session_id === sessionRef.current) handle(payload);
    }).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  // ── Stop session on unmount ───────────────────────────────────────────
  useEffect(() => () => {
    if (sessionRef.current) execPodStop(sessionRef.current).catch(() => {});
  }, []);

  const startShell = useCallback(async () => {
    const term = termRef.current;
    if (!term) return;
    term.reset();
    try { fitRef.current?.fit(); } catch { /* ignore */ }
    term.write(`\x1b[2mConnecting to ${obj.namespace}/${obj.name}${container ? ` (${container})` : ""}…\x1b[0m\r\n`);
    setStatus("connecting");
    pendingRef.current = [];
    try {
      const sid = await execPodShell(
        clusterId, obj.namespace, obj.name, container || null, term.cols, term.rows,
      );
      // Tab closed while connecting: drop the orphaned session.
      if (termRef.current !== term) {
        execPodStop(sid).catch(() => {});
        return;
      }
      sessionRef.current = sid;
      setStatus("running");
      const queued = pendingRef.current || [];
      pendingRef.current = null;
      queued.filter((p) => p.session_id === sid).forEach((p) => handleRef.current?.(p));
      term.focus();
    } catch (err) {
      pendingRef.current = null;
      if (termRef.current !== term) return;
      term.write(`\x1b[31mFailed: ${err}\x1b[0m\r\n`);
      setStatus("error");
    }
  }, [clusterId, obj.name, obj.namespace, container]);

  // ── Auto-connect when the tab opens ───────────────────────────────────
  useEffect(() => {
    startShell();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopShell = useCallback(() => {
    const sid = sessionRef.current;
    if (!sid) return;
    sessionRef.current = null;
    execPodStop(sid).catch(() => {});
    termRef.current?.write("\r\n\x1b[2m--- session stopped ---\x1b[0m\r\n");
    setStatus("ended");
  }, []);

  const running = status === "running";
  const busy = status === "connecting";

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Toolbar */}
      <div className={cn(
        "px-3.5 py-[5px] border-b border-[#0a1018] flex items-center gap-2",
        "bg-[#050910] flex-shrink-0"
      )}>
        <span className={cn(
          "text-[0.59rem] uppercase tracking-[0.1em] font-mono",
          running ? "text-[#39ff8a]" : "text-[#556]"
        )}>
          {running ? "● shell" : busy ? "… connecting" : "○ shell"}
        </span>

        {containers.length > 1 && (
          <select
            value={container}
            onChange={(e) => setContainer(e.target.value)}
            disabled={running || busy}
            className={cn(
              "px-1.5 py-[2px] rounded text-[0.67rem] font-mono outline-none",
              "bg-[#080e18] border border-[#0e1f2e] text-[#7dd3fc] disabled:opacity-50"
            )}
          >
            {containers.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}

        {running ? (
          <button
            type="button"
            onClick={stopShell}
            className={cn(
              "ml-auto px-2 py-[2px] rounded text-[0.67rem] font-mono cursor-pointer",
              "bg-transparent border border-[#3a1a1a] text-[#ff6b6b]",
              "hover:bg-[#1a0a0a] hover:border-[#5a1a1a]"
            )}
          >
            ■ stop
          </button>
        ) : (
          <button
            type="button"
            onClick={startShell}
            disabled={busy}
            className={cn(
              "ml-auto px-2 py-[2px] rounded text-[0.67rem] font-mono cursor-pointer",
              "bg-transparent border border-[#0e1f2e] text-[#39ff8a]",
              "hover:bg-[#0a1420] hover:border-[#1a3a4a] disabled:opacity-50"
            )}
          >
            ↻ restart
          </button>
        )}
      </div>

      {/* Terminal */}
      <div className="flex-1 min-h-0 bg-[#020408] p-[6px_8px]">
        <div ref={hostRef} className="w-full h-full" />
      </div>
    </div>
  );
}
