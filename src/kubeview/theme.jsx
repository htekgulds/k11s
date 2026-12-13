// Colors as CSS-variable strings so inline styles follow the active theme.
export const tokenColor = (name, alpha = 1) =>
  alpha === 1 ? `rgb(var(--${name}))` : `rgb(var(--${name}) / ${alpha})`;

// Semantic tone of a resource status
export const STATUS_TONE = {
  Running: "success",
  Ready: "success",
  Bound: "success",
  Active: "success",
  Succeeded: "info",
  Completed: "info",
  Pending: "warning",
  ContainerCreating: "warning",
  Terminating: "warning",
  NotReady: "danger",
  CrashLoopBackOff: "danger",
  Error: "danger",
  Failed: "danger",
  OOMKilled: "danger",
  ImagePullBackOff: "danger",
  ErrImagePull: "danger",
};

export const statusTone = (status) => STATUS_TONE[status] || "muted";

export const STATUS_COLOR = new Proxy(
  {},
  { get: (_, status) => (STATUS_TONE[status] ? tokenColor(STATUS_TONE[status]) : undefined) },
);

// Mid-tone hues readable on both light and dark surfaces
export const NS_COLORS = [
  "#1b84ff",
  "#8657f4",
  "#12aa48",
  "#d69600",
  "#e81e50",
  "#0ea5e9",
  "#d9468f",
];

export const kindColorMap = {
  Deployment: "#1b84ff",
  Pod: "#12aa48",
  Service: "#d9468f",
  Ingress: "#d69600",
  ConfigMap: "#8657f4",
  Secret: "#ea580c",
  Node: "#0ea5e9",
  StatefulSet: "#0891b2",
  PVC: "#f97316",
};

export const ENV_TONE = {
  prod: "danger",
  staging: "warning",
  dev: "success",
};

export const mono = { fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', monospace" };

import { Cloud, Hexagon, Box, Triangle, Circle } from "lucide-react";

export const PROVIDER_ICON = {
  eks: <Cloud size={12} />,
  gke: <Hexagon size={12} />,
  kind: <Box size={12} />,
  aks: <Triangle size={12} />,
  k8s: <Circle size={12} />,
};
