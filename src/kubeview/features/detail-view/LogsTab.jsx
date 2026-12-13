import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { k8sInvoke } from "../../api";
import { exportContent } from "../../api/export";
import { cn } from "../../utils/cn";
import { Spinner } from "../../components/ui/Spinner";
import { listen } from "@tauri-apps/api/event";

const TAIL_OPTIONS = [
  { label: "500", value: 500 },
  { label: "1k", value: 1000 },
  { label: "5k", value: 5000 },
  { label: "all", value: null },
];
// Keep at most this many lines in memory while tailing.
const MAX_LINES = 20000;

function splitLines(text) {
  if (!text) return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function lineClass(line) {
  if (/\b(ERROR|FATAL|PANIC)\b|\[ERROR\]|\bError\b|level=error/.test(line)) return "text-danger";
  if (/\bWARN(ING)?\b|\[WARN\]|\bWarning\b|level=warn/.test(line)) return "text-warning";
  return "text-fg-2";
}

const LogLine = memo(function LogLine({ line }) {
  const ts = line.match(/^\S+T[\d:.Z]+/)?.[0];
  return (
    <>
      {ts && <span className="text-faint mr-3.5">{ts}</span>}
      <span className={lineClass(line)}>{ts ? line.slice(ts.length) : line}</span>
    </>
  );
});

export function LogsTab({ obj, clusterId }) {
  // Lines live in a ref; `version` triggers re-render. `dropped` counts lines
  // trimmed from the front so row keys stay stable.
  const linesRef = useRef([]);
  const droppedRef = useRef(0);
  const [, setVersion] = useState(0);
  const [error, setError] = useState(null);
  const [fetching, setFetching] = useState(false);
  const [previous, setPrevious] = useState(false);
  const containers = (obj?.containers || []).map((c) => c?.name ?? c).filter(Boolean);
  const multiContainer = containers.length > 1;
  // The log API needs an explicit container for multi-container pods.
  const [container, setContainer] = useState(containers[0] || null);
  const [tailLines, setTailLines] = useState(1000);
  const [tailing, setTailing] = useState(false);
  const unlistenRef = useRef(null);
  const scrollRef = useRef(null);
  const stickRef = useRef(true);

  const setLines = useCallback((lines) => {
    linesRef.current = lines;
    droppedRef.current = 0;
    setVersion((v) => v + 1);
  }, []);

  const appendLines = useCallback((more) => {
    let lines = linesRef.current.concat(more);
    if (lines.length > MAX_LINES) {
      const drop = lines.length - MAX_LINES;
      droppedRef.current += drop;
      lines = lines.slice(drop);
    }
    linesRef.current = lines;
    setVersion((v) => v + 1);
  }, []);

  const stopTail = useCallback(() => {
    k8sInvoke("stop_log_stream", { name: obj.name, namespace: obj.namespace }, clusterId).catch(() => {});
    if (unlistenRef.current) {
      unlistenRef.current();
      unlistenRef.current = null;
    }
  }, [obj.name, obj.namespace, clusterId]);

  const load = useCallback(async () => {
    setFetching(true);
    setError(null);
    try {
      const res = await k8sInvoke(
        "get_pod_logs",
        { name: obj.name, namespace: obj.namespace, previous, container, tailLines },
        clusterId,
      );
      setLines(splitLines(res?.logs));
    } catch (err) {
      setLines([]);
      setError(String(err));
    } finally {
      setFetching(false);
    }
  }, [obj.name, obj.namespace, clusterId, previous, container, tailLines, setLines]);

  const startTail = useCallback(async () => {
    stopTail();
    setTailing(true);
    stickRef.current = true;

    const unlisten = await listen("log-line", (event) => {
      const { name, namespace, lines, error: err } = event.payload;
      if (name !== obj.name || namespace !== obj.namespace) return;
      const batch = err ? [...lines, `[STREAM ERROR] ${err}`] : lines;
      if (batch.length) appendLines(batch);
    });
    unlistenRef.current = unlisten;

    // Already showing a snapshot: only stream new lines.
    const streamTail = linesRef.current.length > 0 ? 0 : tailLines;
    await k8sInvoke(
      "start_log_stream",
      { name: obj.name, namespace: obj.namespace, previous, container, tailLines: streamTail },
      clusterId,
    ).catch((e) => appendLines([`[STREAM ERROR] ${e}`]));
  }, [obj.name, obj.namespace, clusterId, stopTail, previous, container, tailLines, appendLines]);

  const toggleTail = useCallback(() => {
    if (tailing) {
      stopTail();
      setTailing(false);
    } else {
      startTail();
    }
  }, [tailing, startTail, stopTail]);

  useEffect(() => () => stopTail(), [stopTail]);

  // (Re)load the snapshot when source params change; stops any active tail.
  useEffect(() => {
    setTailing(false);
    stopTail();
    load();
  }, [load, stopTail]);

  const lines = linesRef.current;
  const virtualizer = useVirtualizer({
    count: lines.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 22,
    overscan: 20,
    getItemKey: (i) => droppedRef.current + i,
  });

  // Follow the bottom while tailing unless the user scrolled up.
  useEffect(() => {
    if (tailing && stickRef.current && lines.length) {
      virtualizer.scrollToIndex(lines.length - 1, { align: "end" });
    }
  });

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    if (el) stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  }, []);

  const selectCls = "h-[26px] px-2 rounded-md border border-line-strong bg-surface text-fg-2 text-xs font-medium outline-none cursor-pointer hover:bg-surface-2";

  return (
    <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2.5 border-b border-line flex-shrink-0 flex-wrap">
        {multiContainer && (
          <select value={container || ""} onChange={(e) => setContainer(e.target.value || null)} className={selectCls} title="Container">
            {containers.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        <select
          value={tailLines ?? "all"}
          onChange={(e) => setTailLines(e.target.value === "all" ? null : Number(e.target.value))}
          title="Lines to load"
          className={selectCls}
        >
          {TAIL_OPTIONS.map((o) => (
            <option key={o.label} value={o.value ?? "all"}>{o.value ? `Last ${o.label}` : "All lines"}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={toggleTail}
          title="Stream logs live (tail -f)"
          className={cn("chip", tailing && "chip-live")}
        >
          {tailing && <span className="w-1.5 h-1.5 rounded-full bg-success shadow-[0_0_0_3px_rgb(var(--success)/0.2)]" />}
          {tailing ? "Live" : "Follow"}
        </button>
        <button
          type="button"
          onClick={() => setPrevious((p) => !p)}
          title="Logs of the previous container instance (--previous)"
          className={cn("chip", previous && "chip-on")}
        >
          Previous
        </button>
        <span className="ml-auto text-xs text-muted tabular-nums">
          {fetching ? "" : `${lines.length.toLocaleString()} lines`}
        </span>
        <button
          type="button"
          onClick={() => exportContent(
            linesRef.current.join("\n"),
            `${obj.name}_logs.txt`,
            [{ name: "Text", extensions: ["txt"] }],
          )}
          className="chip"
        >
          Export
        </button>
        <button type="button" onClick={() => { setTailing(false); stopTail(); load(); }} className="chip">
          Reload
        </button>
      </div>
      <div ref={scrollRef} onScroll={onScroll} className="flex-1 overflow-auto bg-code px-4 py-3">
        {fetching ? (
          <div className="flex items-center gap-2 text-muted"><Spinner size={14} /> Loading…</div>
        ) : error ? (
          <pre className="m-0 font-mono text-[12px] text-danger whitespace-pre-wrap">{error}</pre>
        ) : lines.length === 0 ? (
          <div className="text-muted">No logs</div>
        ) : (
          <div
            className="relative w-full font-mono text-[12px] leading-[1.8] whitespace-pre-wrap break-all"
            style={{ height: virtualizer.getTotalSize() }}
          >
            {virtualizer.getVirtualItems().map((v) => (
              <div
                key={v.key}
                data-index={v.index}
                ref={virtualizer.measureElement}
                className="absolute left-0 top-0 w-full"
                style={{ transform: `translateY(${v.start}px)` }}
              >
                <LogLine line={lines[v.index]} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
