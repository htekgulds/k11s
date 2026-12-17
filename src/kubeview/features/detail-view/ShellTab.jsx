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

// The terminal stays dark in both app themes.
const THEME = {
  background: "#0a0b0e",
  foreground: "#d4d6e0",
  cursor: "#d4d6e0",
  cursorAccent: "#0a0b0e",
  selectionBackground: "#1b84ff55",
  black: "#1e2027", red: "#f8285a", green: "#17c653", yellow: "#f6b100",
  blue: "#1b84ff", magenta: "#8657f4", cyan: "#22d3ee", white: "#d4d6e0",
  brightBlack: "#5b5e6b", brightRed: "#ff5c82", brightGreen: "#4ade80", brightYellow: "#fcd34d",
  brightBlue: "#60a5fa", brightMagenta: "#a78bfa", brightCyan: "#67e8f9", brightWhite: "#ffffff",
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
      fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', monospace",
      fontSize: 12.5,
      lineHeight: 1.25,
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

    const host = hostRef.current;
    const ro = new ResizeObserver(() => {
      // Hidden (background workspace tab): keep the last size instead of shrinking to 0.
      if (!host.clientWidth || !host.clientHeight) return;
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

  const [size, setSize] = useState(null);
  useEffect(() => {
    const t = termRef.current;
    if (!t) return;
    const sub = t.onResize(({ cols, rows }) => setSize(`${cols}×${rows}`));
    setSize(`${t.cols}×${t.rows}`);
    return () => sub.dispose();
  }, []);

  return (
    <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-line flex-shrink-0">
        {containers.length > 1 ? (
          <select
            value={container}
            onChange={(e) => setContainer(e.target.value)}
            disabled={running || busy}
            title="Container"
            className="h-[26px] px-2 rounded-md border border-line-strong bg-surface text-fg-2 text-xs font-medium outline-none cursor-pointer disabled:opacity-60"
          >
            {containers.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        ) : container ? (
          <span className="chip cursor-default">{container}</span>
        ) : null}
        <span className={cn(
          "chip cursor-default",
          running ? "chip-live" : status === "error" ? "border-transparent bg-danger/10 text-danger" : ""
        )}>
          {running && <span className="w-1.5 h-1.5 rounded-full bg-success" />}
          {running ? "Connected" : busy ? "Connecting…" : status === "error" ? "Failed" : "Disconnected"}
        </span>
        {size && <span className="text-xs text-muted">{size}</span>}
        <span className="flex-1" />
        {running ? (
          <button type="button" onClick={stopShell} className="chip text-danger">Disconnect</button>
        ) : (
          <button type="button" onClick={startShell} disabled={busy} className="chip disabled:opacity-50">Reconnect</button>
        )}
      </div>
      <div className="flex-1 min-h-0 bg-[#0a0b0e] px-3 py-2">
        <div ref={hostRef} className="w-full h-full" />
      </div>
    </div>
  );
}
