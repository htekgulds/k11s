import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export function execPodShell(context, namespace, pod, container, cols, rows) {
  return invoke("exec_pod_shell", {
    context: context ?? null, namespace, pod, container: container ?? null,
    cols: cols ?? null, rows: rows ?? null,
  });
}

export function execPodResize(sessionId, cols, rows) {
  return invoke("exec_pod_resize", { sessionId, cols, rows });
}

export function execPodStdin(sessionId, data) {
  return invoke("exec_pod_stdin", { sessionId, data });
}

export function execPodStop(sessionId) {
  return invoke("exec_pod_stop", { sessionId });
}

export async function onShellOutput(callback) {
  return listen("shell-output", (event) => {
    callback(event.payload);
  });
}
