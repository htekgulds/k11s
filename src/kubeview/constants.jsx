import {
  Server, Box, Layers, Database, Globe, Route, FileText, Lock, HardDrive, Clock,
  Play, Gauge, Anchor, Cpu, LayoutGrid,
} from "lucide-react";

// ── Common resources (dedicated sidebar items with icons + shortcuts) ──────

const R = (key, label, Icon, shortcut, cmd, group) => ({
  key, label, Icon, icon: <Icon size={14} />, shortcut, cmd, group,
});

export const COMMON_RESOURCES = [
  R("pods", "Pods", Box, "P", "list_pods", "workloads"),
  R("deployments", "Deployments", Layers, "D", "list_deployments", "workloads"),
  R("statefulsets", "StatefulSets", Database, "S", "list_statefulsets", "workloads"),
  R("daemonsets", "DaemonSets", Cpu, "M", "list_daemonsets", "workloads"),
  R("jobs", "Jobs", Play, "B", "list_jobs", "workloads"),
  R("cronjobs", "CronJobs", Clock, "J", "list_cronjobs", "workloads"),
  R("hpas", "HPAs", Gauge, "H", "list_hpas", "workloads"),
  R("services", "Services", Globe, "V", "list_services", "network"),
  R("ingresses", "Ingresses", Route, "I", "list_ingresses", "network"),
  R("configmaps", "ConfigMaps", FileText, "C", "list_configmaps", "config"),
  R("secrets", "Secrets", Lock, "X", "list_secrets", "config"),
  R("pvcs", "Volumes", HardDrive, "L", "list_persistentvolumeclaims", "config"),
  R("pv-usage", "Volume Usage", HardDrive, "U", "list_pv_usage", "config"),
  R("nodes", "Nodes", Server, "N", "list_nodes", "cluster"),
  R("helm", "Helm Releases", Anchor, "E", "list_helm_releases", "cluster"),
];

export const NAV_GROUPS = [
  { key: "workloads", label: "Workloads" },
  { key: "network", label: "Network" },
  { key: "config", label: "Config & Storage" },
  { key: "cluster", label: "Cluster" },
];

export const DASHBOARD_ICON = LayoutGrid;

export function resourceMeta(key) {
  if (key === "dashboard") return { key, label: "Overview", group: null };
  const r = COMMON_RESOURCES.find((x) => x.key === key);
  if (r) return { ...r, groupLabel: NAV_GROUPS.find((g) => g.key === r.group)?.label };
  return { key, label: key, group: "other", groupLabel: "Other" };
}

// Get icon for any resource (common or other)
export function getResourceIcon(plural) {
  const found = COMMON_RESOURCES.find((r) => r.key === plural);
  if (found) return found.icon;
  return <Box size={14} />;
}

// Heuristic: split k8s plural name into readable label
// e.g. "horizontalpodautoscalers" -> "HorizontalPodAutoscaler"
// Falls back to kind name from API discovery if available.
function pluralToLabel(plural, kind) {
  if (kind && kind !== plural) return kind;
  // Common irregular plurals
  const map = {
    endpoints: "Endpoints",
    events: "Events",
    namespaces: "Namespaces",
    persistentvolumeclaims: "PersistentVolumeClaim",
    persistentvolumes: "PersistentVolume",
    pods: "Pod",
    nodes: "Node",
  };
  if (map[plural]) return map[plural];
  // Generic: title-case, strip trailing 's'
  const singular = plural.endsWith("ies")
    ? plural.slice(0, -3) + "y"
    : plural.endsWith("es")
      ? plural.slice(0, -2)
      : plural.endsWith("s") && !plural.endsWith("ss")
        ? plural.slice(0, -1)
        : plural;
  return singular.charAt(0).toUpperCase() + singular.slice(1);
}

// ── Column definitions for known resource types ───────────────────────────

export const COLUMNS = {
  nodes: ["name", "status", "roles", "version", "cpu", "mem", "pods", "age"],
  pods: ["name", "namespace", "status", "ready", "restarts", "node", "ip", "age"],
  deployments: ["name", "namespace", "ready", "up_to_date", "available", "image", "age"],
  statefulsets: ["name", "namespace", "ready", "image", "age"],
  services: ["name", "namespace", "type", "cluster_ip", "external_ip", "ports", "age"],
  ingresses: ["name", "namespace", "class", "hosts", "address", "ports", "age"],
  configmaps: ["name", "namespace", "data", "age"],
  secrets: ["name", "namespace", "type", "data", "age"],
  pvcs: ["name", "namespace", "status", "capacity", "access_modes", "storageclass", "age"],
  daemonsets: ["name", "namespace", "desired", "current", "ready", "available", "node_selector", "age"],
  cronjobs: ["name", "namespace", "schedule", "suspend", "last_schedule", "age"],
  jobs: ["name", "namespace", "completions", "parallelism", "duration", "conditions", "age"],
  hpas: ["name", "namespace", "min", "max", "replicas", "target", "age"],
  helm: ["name", "namespace", "chart", "version", "status", "revision", "updated"],
};

// Fallback columns for unknown resource types
export const DEFAULT_COLUMNS = ["name", "namespace", "age"];

// ── Default nav state ─────────────────────────────────────────────────────

export const defaultNavState = () => ({
  tabs: [],
  activeTab: null,
  activeResource: "dashboard",
});

// ── Column helpers ────────────────────────────────────────────────────────

export function getColumns(type) {
  return COLUMNS[type] || DEFAULT_COLUMNS;
}