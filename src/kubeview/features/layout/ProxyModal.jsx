import { useState } from "react";
import { Network, CheckCircle2, XCircle } from "lucide-react";
import { Spinner } from "../../components/ui/Spinner";

// Per-cluster proxy settings. onSave(url|null) must persist the setting and
// resolve to { ok: boolean, error?: string } from a connectivity check.
export function ProxyModal({ cluster, onSave, onClose }) {
  const [url, setUrl] = useState(cluster.proxy || "");
  const [state, setState] = useState(null); // null | "saving" | {ok, error}

  const save = async (value) => {
    setState("saving");
    try {
      setState(await onSave(value));
    } catch (e) {
      setState({ ok: false, error: String(e) });
    }
  };

  const busy = state === "saving";

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 animate-fade-in" onClick={onClose}>
      <div className="card shadow-pop p-5 w-[440px]" onClick={(e) => e.stopPropagation()}>
        <h3 className="m-0 mb-1 flex items-center gap-2 text-[15px] font-semibold">
          <Network size={17} className="text-primary" /> Proxy
        </h3>
        <p className="mt-0 mb-4 text-muted">
          Route all traffic to <span className="text-fg font-medium">{cluster.label}</span> (API, logs, shell,
          port-forward) through a proxy. Leave empty to use the kubeconfig as-is.
        </p>

        <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">
          Proxy URL
          <input
            autoFocus
            value={url}
            onChange={(e) => { setUrl(e.target.value); setState(null); }}
            onKeyDown={(e) => { if (e.key === "Enter" && !busy) save(url); if (e.key === "Escape") onClose(); }}
            placeholder="socks5://127.0.0.1:1080"
            spellCheck={false}
            className="input w-full font-mono"
          />
        </label>
        <p className="mt-2 mb-4 text-[11.5px] text-muted">
          Supported: <span className="font-mono">socks5://host:port</span> (e.g. <span className="font-mono">ssh -D 1080</span>) or{" "}
          <span className="font-mono">http://host:port</span>.
        </p>

        {state && state !== "saving" && (
          <div className={state.ok
            ? "mb-4 flex items-start gap-2 rounded-lg px-3 py-2 bg-success/10 text-success"
            : "mb-4 flex items-start gap-2 rounded-lg px-3 py-2 bg-danger/10 text-danger"}
          >
            {state.ok ? <CheckCircle2 size={16} className="mt-px flex-shrink-0" /> : <XCircle size={16} className="mt-px flex-shrink-0" />}
            <span className="break-words min-w-0">{state.ok ? "Saved — cluster reachable." : state.error || "Saved, but the cluster is not reachable."}</span>
          </div>
        )}

        <div className="flex items-center gap-2">
          {cluster.proxy && (
            <button type="button" onClick={() => { setUrl(""); save(null); }} disabled={busy} className="btn-danger">
              Remove proxy
            </button>
          )}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="btn">{state?.ok ? "Close" : "Cancel"}</button>
          <button type="button" onClick={() => save(url)} disabled={busy || !url.trim()} className="btn-primary">
            {busy && <Spinner size={14} className="text-white" />} Save & test
          </button>
        </div>
      </div>
    </div>
  );
}
