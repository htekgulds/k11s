export const CLUSTER_COLORS = [
  "#1b84ff",
  "#12aa48",
  "#8657f4",
  "#d69600",
  "#e81e50",
  "#0ea5e9",
  "#d9468f",
  "#ea580c",
  "#0891b2",
  "#65a30d",
];

function hashString(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function assignClusterColors(clusters) {
  return clusters.map((c) => ({
    ...c,
    color: CLUSTER_COLORS[hashString(c.id) % CLUSTER_COLORS.length],
  }));
}

export function getClusterColor(clusters, clusterId) {
  return clusters.find((c) => c.id === clusterId)?.color || CLUSTER_COLORS[0];
}

export function detailTabId(clusterId, resourceType, namespace, name) {
  return `detail·${clusterId}·${resourceType}·${namespace || "_"}·${name}`;
}
