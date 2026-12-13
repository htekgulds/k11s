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
  if (line.includes("[ERROR]") || line.includes("[FATAL]") || line.includes("Error")) return "text-[#ff6b6b]";
  if (line.includes("[WARN]") || line.includes("Warning")) return "text-[#f5c518]";
  return "text-[#4a7a8a]";
}

const LogLine = memo(function LogLine({ line }) {
  const ts = line.match(/^\S+T[\d:.Z]+/)?.[0];
  return (
    <>
      {ts && <span className="text-[#1e3a52]">{ts}</span>}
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
    estimateSize: () => 21,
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

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className={cn(
        "px-[13px] py-1 border-b border-[#0a1018] flex items-center gap-2",
        "bg-[#050910] flex-shrink-0 flex-wrap"
      )}>
        <span className={cn(
          "text-[0.59rem] uppercase tracking-[0.1em] text-[#1e3a52] font-mono"
        )}>
          stdout · stderr
          {previous && <span className="ml-[6px] text-[#f9a8d4]">· previous</span>}
          {multiContainer && container && <span className="ml-[6px] text-[#39ff8a]">· {container}</span>}
        </span>

        {multiContainer && (
          <select
            value={container || ""}
            onChange={(e) => setContainer(e.target.value || null)}
            className={cn(
              "px-1 py-[2px] rounded text-[0.67rem] font-mono outline-none",
              "bg-[#0a1018] border border-[#0e1f2e] text-[#39ff8a]"
            )}
          >
            {containers.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        )}

        <select
          value={tailLines ?? "all"}
          onChange={(e) => setTailLines(e.target.value === "all" ? null : Number(e.target.value))}
          title="Number of lines to load"
          className={cn(
            "px-1 py-[2px] rounded text-[0.67rem] font-mono outline-none",
            "bg-[#0a1018] border border-[#0e1f2e] text-[#7dd3fc]"
          )}
        >
          {TAIL_OPTIONS.map((o) => (
            <option key={o.label} value={o.value ?? "all"}>{o.label}</option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setPrevious((p) => !p)}
          className={cn(
            "px-1.5 py-[2px] rounded text-[0.67rem] font-mono cursor-pointer transition-colors",
            "border",
            previous
              ? "bg-[#f9a8d4]/13 border-[#f9a8d4] text-[#f9a8d4]"
              : "bg-transparent border-[#0e1f2e] text-[#667] hover:bg-[#0a1420] hover:border-[#1a3a4a] hover:text-[#7dd3fc]"
          )}
          title="Show logs from previous container instance (--previous)"
        >
          prev
        </button>
        <button
          type="button"
          onClick={toggleTail}
          className={cn(
            "px-1.5 py-[2px] rounded text-[0.67rem] font-mono cursor-pointer transition-colors",
            "border",
            tailing
              ? "bg-[#39ff8a]/13 border-[#39ff8a] text-[#39ff8a]"
              : "bg-transparent border-[#0e1f2e] text-[#667] hover:bg-[#0a1420] hover:border-[#1a3a4a] hover:text-[#7dd3fc]"
          )}
          title="Stream logs live (tail -f)"
        >
          {tailing ? "● tailing" : "tail"}
        </button>
        <button
          type="button"
          onClick={() => exportContent(
            linesRef.current.join("\n"),
            `${obj.name}_logs.txt`,
            [{ name: "Text", extensions: ["txt"] }],
          )}
          className={cn(
            "px-1.5 py-[2px] rounded text-[0.67rem] font-mono cursor-pointer",
            "bg-transparent border border-[#0e1f2e] text-[#4a7a8a]",
            "hover:bg-[#0a1420] hover:border-[#1a3a4a] hover:text-[#7dd3fc]"
          )}
          title="Export to file"
        >
          ⬇ export
        </button>
        <button
          type="button"
          onClick={() => { setTailing(false); stopTail(); load(); }}
          className={cn(
            "px-1.5 py-[2px] rounded text-[0.67rem] font-mono cursor-pointer",
            "bg-transparent border border-[#0e1f2e] text-[#39ff8a]",
            "hover:bg-[#0a1a0a] hover:border-[#1a3a1a] hover:text-[#5aff9e]"
          )}
        >
          ↻ refresh
        </button>
      </div>
      <div ref={scrollRef} onScroll={onScroll} className="flex-1 overflow-auto p-[10px_13px]">
        {fetching ? (
          <div className={cn("flex items-center gap-2", "text-[#39ff8a] font-mono text-[0.72rem]")}>
            <Spinner /> Loading…
          </div>
        ) : error ? (
          <pre className="m-0 font-mono text-[0.71rem] text-[#ff6b6b] whitespace-pre-wrap">{error}</pre>
        ) : lines.length === 0 ? (
          <div className="font-mono text-[0.71rem] text-[#4a7a8a]">No logs</div>
        ) : (
          <div
            className="relative w-full font-mono text-[0.71rem] leading-[1.9] whitespace-pre-wrap break-all"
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