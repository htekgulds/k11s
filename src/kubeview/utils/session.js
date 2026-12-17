// Last UI session (cluster, menu item, namespace per cluster), kept in the
// app's own storage — the kubeconfig's current-context is never touched.
const KEY = "k11s_session";

export function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "{}");
    return {
      cluster: typeof s.cluster === "string" ? s.cluster : null,
      resource: typeof s.resource === "string" ? s.resource : null,
      namespaces: s.namespaces && typeof s.namespaces === "object" ? s.namespaces : {},
    };
  } catch {
    return { cluster: null, resource: null, namespaces: {} };
  }
}

export function saveSession(session) {
  try {
    localStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // storage full / unavailable — not worth surfacing
  }
}
