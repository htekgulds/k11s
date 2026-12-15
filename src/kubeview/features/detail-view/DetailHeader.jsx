import { useState } from "react";
import {
  ArrowLeft, ArrowRightLeft, RefreshCw, Undo2, History, FileCode2, Trash2, Copy, Check,
} from "lucide-react";
import { k8sInvoke, rolloutAction, deleteResource } from "../../api";
import { StatusDot } from "../../components/ui/StatusDot";
import { Tip } from "../../components/ui/Kbd";
import { cn } from "../../utils/cn";

const META_FIELDS = [
  ["namespace", "Namespace"],
  ["node", "Node"],
  ["ip", "IP", true],
  ["ready", "Ready"],
  ["restarts", "Restarts"],
  ["type", "Type"],
  ["cluster_ip", "Cluster IP", true],
  ["schedule", "Schedule", true],
  ["version", "Version"],
  ["age", "Age"],
];

function CopyButton({ text, label }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      title={`Copy ${label}`}
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
      className="text-faint hover:text-fg-2 transition-colors cursor-pointer"
    >
      {done ? <Check size={14} className="text-success" /> : <Copy size={14} />}
    </button>
  );
}

function Modal({ title, icon, children, onClose }) {
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50" onClick={onClose}>
      <div className="card shadow-pop p-5 w-[400px]" onClick={(e) => e.stopPropagation()}>
        <h3 className="m-0 mb-4 flex items-center gap-2 text-[15px] font-semibold">{icon}{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function DetailHeader({ obj, type, onGoTab, clusterId, onBack }) {
  const [forwardOpen, setForwardOpen] = useState(false);
  const [forwardPort, setForwardPort] = useState("");
  const [localPort, setLocalPort] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const kind = type === "statefulsets" ? "statefulset" : type === "deployments" ? "deployment" : type;
  const isRolloutKind = type === "deployments" || type === "statefulsets";
  const busy = feedback?.status === "running";

  const flash = (fb) => {
    setFeedback(fb);
    if (fb.status !== "running") setTimeout(() => setFeedback(null), 3500);
  };

  const runRollout = async (action) => {
    flash({ action, status: "running" });
    try {
      const res = await rolloutAction(clusterId, kind, obj.name, obj.namespace, action);
      flash({ action, status: "ok", msg: res?.message });
    } catch (e) {
      flash({ action, status: "err", msg: String(e) });
    }
  };

  const handlePortForward = async () => {
    if (!forwardPort) return;
    try {
      const info = await k8sInvoke("start_port_forward", {
        namespace: obj.namespace,
        podName: obj.name,
        remotePort: parseInt(forwardPort, 10),
        localPort: localPort ? parseInt(localPort, 10) : null,
      }, clusterId);
      flash({ action: "port-forward", status: "ok", msg: `localhost:${info?.local_port ?? localPort} → :${forwardPort}` });
      closeForward();
    } catch (e) {
      flash({ action: "port-forward", status: "err", msg: String(e) });
    }
  };

  const closeForward = () => { setForwardOpen(false); setForwardPort(""); setLocalPort(""); };

  const handleDelete = async () => {
    setDeleteOpen(false);
    flash({ action: "delete", status: "running" });
    try {
      await deleteResource(clusterId, type, obj.name, obj.namespace || "", null, false);
      flash({ action: "delete", status: "ok", msg: "Deleted" });
      onBack?.();
    } catch (e) {
      flash({ action: "delete", status: "err", msg: String(e) });
    }
  };

  const actions = [
    ...(type === "pods"
      ? [{ label: "Port forward", icon: <ArrowRightLeft size={15} />, fn: () => setForwardOpen(true) }]
      : []),
    ...(isRolloutKind
      ? [
          { label: "Restart", icon: <RefreshCw size={15} />, fn: () => runRollout("restart") },
          { label: "Undo", icon: <Undo2 size={15} />, fn: () => runRollout("undo") },
          { label: "History", icon: <History size={15} />, fn: () => runRollout("history") },
        ]
      : []),
    { label: "Edit YAML", icon: <FileCode2 size={15} />, fn: () => onGoTab("yaml") },
  ];

  const meta = META_FIELDS.filter(([k]) => obj[k] !== undefined && obj[k] !== null && obj[k] !== "");

  return (
    <div className="flex items-start gap-3 flex-shrink-0">
      <Tip label="Back" keys="Esc">
        <button type="button" onClick={onBack} className="btn-icon border border-line-strong bg-surface w-[34px] h-[34px]">
          <ArrowLeft size={16} />
        </button>
      </Tip>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="m-0 text-[19px] font-semibold tracking-tight truncate">{obj.name}</h1>
          <CopyButton text={obj.name} label="name" />
          {obj.status && <StatusDot status={obj.status} />}
        </div>
        <div className="flex flex-wrap gap-x-[18px] gap-y-1 mt-1.5 text-[12.5px] text-muted">
          {meta.map(([k, label, mono]) => (
            <span key={k}>
              {label}{" "}
              <b className={cn(
                "font-medium text-fg-2",
                mono && "font-mono",
                k === "restarts" && obj[k] > 0 && "text-warning"
              )}>
                {String(obj[k])}
              </b>
            </span>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        {feedback && (
          <span className={cn(
            "max-w-[260px] truncate text-xs mr-1",
            feedback.status === "err" ? "text-danger" : feedback.status === "ok" ? "text-success" : "text-muted"
          )} title={feedback.msg}>
            {feedback.status === "running" ? `${feedback.action}…` : feedback.msg || (feedback.status === "ok" ? "Done" : "Failed")}
          </span>
        )}
        {actions.map((a) => (
          <button key={a.label} type="button" onClick={a.fn} disabled={busy} className="btn">
            {a.icon}{a.label}
          </button>
        ))}
        <Tip label="Delete">
          <button type="button" onClick={() => setDeleteOpen(true)} disabled={busy} className="btn-danger px-2.5">
            <Trash2 size={15} />
          </button>
        </Tip>
      </div>

      {forwardOpen && (
        <Modal
          title="Port forward"
          icon={<ArrowRightLeft size={17} className="text-primary" />}
          onClose={closeForward}
        >
          <p className="mt-0 mb-4 text-fg-2">
            Pod <span className="font-mono text-fg">{obj.name}</span>
            {obj.namespace && <> in <span className="text-fg">{obj.namespace}</span></>}
          </p>
          <div className="flex gap-3">
            <label className="flex-1 flex flex-col gap-1.5 text-xs font-medium text-muted">
              Remote port
              <input
                autoFocus
                type="number"
                min="1"
                max="65535"
                value={forwardPort}
                onChange={(e) => setForwardPort(e.target.value)}
                placeholder="e.g. 8080"
                onKeyDown={(e) => { if (e.key === "Enter") handlePortForward(); }}
                className="input w-full"
              />
            </label>
            <label className="flex-1 flex flex-col gap-1.5 text-xs font-medium text-muted">
              Local port
              <input
                type="number"
                min="1"
                max="65535"
                value={localPort}
                onChange={(e) => setLocalPort(e.target.value)}
                placeholder="auto"
                onKeyDown={(e) => { if (e.key === "Enter") handlePortForward(); }}
                className="input w-full"
              />
            </label>
          </div>
          <p className="mt-2 mb-5 text-[11.5px] text-muted">Leave local port empty to pick a free one. Binds to 127.0.0.1.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={closeForward} className="btn">Cancel</button>
            <button type="button" onClick={handlePortForward} disabled={!forwardPort} className="btn-primary">Forward</button>
          </div>
        </Modal>
      )}

      {deleteOpen && (
        <Modal title={`Delete ${kind.replace(/s$/, "")}?`} icon={<Trash2 size={17} className="text-danger" />} onClose={() => setDeleteOpen(false)}>
          <p className="mt-0 mb-5 text-fg-2 leading-relaxed">
            <span className="font-mono text-fg">{obj.name}</span>
            {obj.namespace && <> in <span className="text-fg">{obj.namespace}</span></>} will be deleted.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDeleteOpen(false)} className="btn">Cancel</button>
            <button type="button" onClick={handleDelete} className="btn bg-danger border-danger text-white hover:bg-danger/90 hover:text-white">
              Delete
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
