// Last UI session (open tabs and the namespace last used per cluster), kept in
// the app's own storage — the kubeconfig's current-context is never touched.
const KEY = "k11s_session";

const str = (v) => (typeof v === "string" && v ? v : null);

function cleanWorkspace(w) {
  if (!w || !str(w.clusterId)) return null;
  const d = w.detail;
  return {
    clusterId: w.clusterId,
    resource: str(w.resource) || "dashboard",
    namespace: str(w.namespace) || "All",
    detail: d && str(d.resourceType) && str(d.name)
      ? { resourceType: d.resourceType, name: d.name, namespace: typeof d.namespace === "string" ? d.namespace : "" }
      : null,
  };
}

export function loadSession() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { /* corrupt → fresh */ }
  const nsByCluster = s.nsByCluster && typeof s.nsByCluster === "object"
    ? s.nsByCluster
    : s.namespaces && typeof s.namespaces === "object" ? s.namespaces : {}; // v1
  let workspaces = Array.isArray(s.workspaces) ? s.workspaces.map(cleanWorkspace).filter(Boolean) : [];
  // v1: single cluster + menu item
  if (!workspaces.length && str(s.cluster)) {
    workspaces = [cleanWorkspace({ clusterId: s.cluster, resource: s.resource, namespace: nsByCluster[s.cluster] })];
  }
  const active = Number.isInteger(s.active) ? s.active : 0;
  return { workspaces, active, nsByCluster };
}

export function saveSession({ workspaces, active, nsByCluster }) {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      v: 2,
      workspaces: workspaces.map(({ clusterId, resource, detail, namespace }) => ({ clusterId, resource, detail, namespace })),
      active,
      nsByCluster,
    }));
  } catch {
    // storage full / unavailable — not worth surfacing
  }
}
