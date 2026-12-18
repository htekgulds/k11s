import { k8sInvoke } from "./resources";

export async function getPodMetrics(namespace, pod, clusterId) {
  return k8sInvoke("get_pod_metrics", { namespace, pod }, clusterId);
}
