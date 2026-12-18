import { useState, useCallback, useEffect, useMemo, useRef, useDeferredValue } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Plus } from "lucide-react";
import MiniSearch from "minisearch";
import { cn } from "./utils/cn";
import { loadSession, saveSession } from "./utils/session";
import { COMMON_RESOURCES, resourceMeta } from "./constants";
import { assignClusterColors } from "./utils/clusterColors";
import {
  listClusters, getDefaultContext, getKubeconfigPaths,
  addKubeconfig, addKubeconfigByPath,
  k8sInvoke, listResource, discoverResources,
  startWatchers, stopWatchers, onResourceUpdate,
  readDroppedFile, setClusterProxy, clusterHealth,
} from "./api";

import { useClustersStore } from "./stores";
import { useDataStore } from "./stores";
import { useNavigationStore, useWorkspaces, makeWorkspace } from "./stores";
import { useClusterHealth, useWatchers, useTheme } from "./hooks";
import { useToasts, ToastContainer } from "./components/ui/Toast";

import { CommandPalette } from "./features/command-palette/CommandPalette";
import { ShortcutsModal } from "./features/layout/ShortcutsModal";
import { ProxyModal } from "./features/layout/ProxyModal";
import { TopBar } from "./features/layout/TopBar";
import { Sidebar } from "./features/layout/Sidebar";
import { StatusBar } from "./features/layout/StatusBar";
import { WorkspaceTabs } from "./features/layout/WorkspaceTabs";
import { DetailView } from "./features/detail-view/DetailView";
import { ResourceListTab } from "./features/resource-list/ResourceListTab";
import { Dashboard } from "./features/dashboard/Dashboard";
import { HelmReleasesTab } from "./features/detail-view/HelmReleasesTab";
import { PvUsageTab } from "./features/detail-view/PvUsageTab";
import { DropZoneOverlay } from "./features/yaml-drop/DropZoneOverlay";
import { YamlPreviewModal } from "./features/yaml-drop/YamlPreviewModal";

// ── Helpers ──────────────────────────────────────────────────────────────

function resolveDetailObject(detail, data) {
  if (!detail) return null;
  const items = data[detail.resourceType] || [];
  if (detail.resourceType === "nodes")
    return items.find((r) => r.name === detail.name) || null;
  return items.find((r) => r.name === detail.name && r.namespace === detail.namespace) || null;
}

// Types kept fresh by backend watchers (src-tauri/src/lib.rs start_watchers).
const WATCHED = new Set([
  "pods", "nodes", "deployments", "statefulsets", "services", "ingresses", "configmaps",
  "secrets", "pvcs", "daemonsets", "cronjobs", "jobs", "hpas",
]);

// ── Main component ────────────────────────────────────────────────────────

export default function KubeClient() {
  const {
    clusters, setClusters, clustersError, setClustersError,
    activeClusterId, setActiveClusterId,
    kubeconfigPaths, setKubeconfigPaths,
  } = useClustersStore();

  const {
    clusterData, setClusterData, clusterLoading, setClusterLoading,
    discoveredResources, setDiscoveredResources,
    discCacheRef, resourceLookup, fetchResource,
  } = useDataStore();

  const {
    cmdOpen, setCmdOpen, cmdQuery, setCmdQuery,
    shortcutsOpen, setShortcutsOpen,
  } = useNavigationStore();

  const {
    workspaces, activeWs, update: updateWs, updateActive, open: openWs,
    close: closeWs, activate: activateWs, activateIndex, cycle: cycleWs, move: moveWs, reset: resetWs,
  } = useWorkspaces();
  const activeWsRef = useRef(activeWs);
  activeWsRef.current = activeWs;

  const { connected } = useClusterHealth(activeClusterId);
  const { theme, toggle: toggleTheme } = useTheme();

  useWatchers({
    activeClusterId, connected,
    setClusterData, setClusterLoading, setDiscoveredResources, discCacheRef,
  });

  const { toasts, addToast, removeToast } = useToasts();

  const cmdRef = useRef(null);
  const activeIdRef = useRef(activeClusterId);
  activeIdRef.current = activeClusterId;

  const deferredQuery = useDeferredValue(cmdQuery);
  const searchStale = cmdQuery !== deferredQuery;

  // ── Drag & Drop (YAML apply) ─────────────────────────────────────────────

  const [dropOver, setDropOver] = useState(false);
  const [droppedFile, setDroppedFile] = useState(null);
  const [previewContent, setPreviewContent] = useState(null);

  const handleApplyYaml = useCallback(async (content, namespace) => {
    try {
      const { applyYaml } = await import("./api");
      const result = await applyYaml(activeClusterId, content, namespace);
      addToast(result, "success");
      setPreviewContent(null);
      setDroppedFile(null);
    } catch (e) {
      addToast(`Apply failed: ${e}`, "error");
    }
  }, [activeClusterId, addToast]);

  useEffect(() => {
    let unlisten = null;
    (async () => {
      try {
        const win = getCurrentWindow();
        unlisten = await win.onDragDropEvent(async (event) => {
          if (event.payload.type === "over") {
            setDropOver(true);
          } else if (event.payload.type === "leave") {
            setDropOver(false);
          } else if (event.payload.type === "drop") {
            setDropOver(false);
            const paths = event.payload.paths;
            if (paths && paths.length > 0) {
              const filePath = paths[0];
              setDroppedFile(filePath);
              try {
                const content = await readDroppedFile(filePath);
                setPreviewContent(content);
              } catch (e) {
                addToast(`Failed to read file: ${e}`, "error");
              }
            }
          }
        });
      } catch (e) {
        console.warn("Drag-drop listener unavailable:", e);
      }
    })();
    return () => { if (unlisten) unlisten(); };
  }, [addToast]);

  // ── Derived data ─────────────────────────────────────────────────────────

  // The active tab decides which cluster is live (watchers, health, sidebar counts).
  useEffect(() => {
    if (activeWs && activeWs.clusterId !== activeClusterId) setActiveClusterId(activeWs.clusterId);
  }, [activeWs?.clusterId]);

  const data = clusterData[activeClusterId] || {};
  const loading = clusterLoading[activeClusterId] || {};
  const activeCluster = clusters.find((c) => c.id === activeClusterId);
  const activeDetailObj = activeWs ? resolveDetailObject(activeWs.detail, clusterData[activeWs.clusterId] || {}) : null;
  const inDetailView = !!activeDetailObj;

  // ── Session (open tabs + last namespace per cluster) ────────────────────

  const sessionRef = useRef(null);
  if (sessionRef.current === null) sessionRef.current = loadSession();
  const nsByClusterRef = useRef(sessionRef.current.nsByCluster);
  const nsFor = (cid) => nsByClusterRef.current[cid] || "All";

  const restoreWorkspaces = useCallback((colored) => {
    const { workspaces: saved, active } = sessionRef.current;
    const valid = saved.filter((w) => colored.some((c) => c.id === w.clusterId));
    if (!valid.length) return false;
    resetWs(valid.map((w) => makeWorkspace(w)), Math.max(0, valid.indexOf(saved[active])));
    return true;
  }, [resetWs]);

  const startFresh = useCallback((cid) => {
    if (cid) resetWs([makeWorkspace({ clusterId: cid, namespace: nsFor(cid) })]);
  }, [resetWs]);

  useEffect(() => {
    if (!workspaces.length) return; // don't clobber the saved session before clusters load
    saveSession({
      workspaces,
      active: Math.max(0, workspaces.findIndex((w) => w.id === activeWs?.id)),
      nsByCluster: nsByClusterRef.current,
    });
  }, [workspaces, activeWs]);

  // Non-watched types (helm, pv-usage, discovered CRDs) need an explicit fetch
  // when a tab shows them for the first time (restored session, new tab, …).
  const requestedRef = useRef(new Set());
  useEffect(() => {
    if (!activeWs || activeWs.clusterId !== activeClusterId) return;
    const rt = activeWs.detail?.resourceType || activeWs.resource;
    if (!rt || rt === "dashboard" || WATCHED.has(rt)) return;
    const key = `${activeClusterId}:${rt}`;
    if (requestedRef.current.has(key) || clusterData[activeClusterId]?.[rt] !== undefined) return;
    const isCommon = COMMON_RESOURCES.some((r) => r.key === rt);
    if (!isCommon && !resourceLookup[rt]) return; // wait for discovery
    requestedRef.current.add(key);
    fetchResource(rt, activeClusterId, resourceLookup);
  }, [activeWs, activeClusterId, resourceLookup, clusterData, fetchResource]);

  // ── Navigation callbacks ─────────────────────────────────────────────────

  const openResourceView = useCallback((resType, opts = {}) => {
    const ws = activeWsRef.current;
    if (!ws) return;
    fetchResource(resType, ws.clusterId, resourceLookup);
    if (opts.newTab) openWs(makeWorkspace({ clusterId: ws.clusterId, resource: resType, namespace: ws.namespace }), { background: opts.background });
    else updateActive({ resource: resType, detail: null, filter: "" });
  }, [fetchResource, resourceLookup, openWs, updateActive]);

  const openDetail = useCallback((resType, obj, clusterId, opts = {}) => {
    const ws = activeWsRef.current;
    if (!ws) return;
    const cid = clusterId || ws.clusterId;
    const detail = { resourceType: resType, name: obj.name, namespace: obj.namespace || "" };
    if (opts.newTab) {
      openWs(makeWorkspace({
        clusterId: cid, resource: resType, detail,
        namespace: cid === ws.clusterId ? ws.namespace : nsFor(cid),
      }), { background: opts.background });
    } else {
      updateActive((w) => ({
        resource: resType, detail,
        ...(cid !== w.clusterId ? { clusterId: cid, namespace: nsFor(cid), filter: "" } : {}),
      }));
    }
  }, [openWs, updateActive]);

  const switchCluster = useCallback((cid) => {
    updateActive((w) => (w.clusterId === cid ? {} : { clusterId: cid, detail: null, namespace: nsFor(cid), filter: "" }));
  }, [updateActive]);

  const setNamespace = useCallback((ns) => {
    const ws = activeWsRef.current;
    if (!ws) return;
    nsByClusterRef.current = { ...nsByClusterRef.current, [ws.clusterId]: ns };
    updateActive({ namespace: ns });
  }, [updateActive]);

  const newTab = useCallback(() => {
    const ws = activeWsRef.current;
    if (ws) openWs(makeWorkspace({ clusterId: ws.clusterId, resource: ws.resource, namespace: ws.namespace }));
  }, [openWs]);

  // ── Initial load ─────────────────────────────────────────────────────────

  const initialLoadDone = useRef(false);
  useEffect(() => {
    if (initialLoadDone.current) return;
    initialLoadDone.current = true;
    listClusters()
      .then((list) => {
        const colored = assignClusterColors(list);
        setClusters(colored);
        setClustersError(null);
        if (restoreWorkspaces(colored)) return;
        getDefaultContext()
          .then((ctx) => startFresh(colored.find((c) => c.id === ctx) ? ctx : colored[0]?.id))
          .catch(() => startFresh(colored[0]?.id));
      })
      .catch((err) => setClustersError(String(err)));
    getKubeconfigPaths().then(setKubeconfigPaths).catch(() => {});
  }, []);

  // ── Cluster mutation callbacks ──────────────────────────────────────────

  const handleAddCluster = useCallback(async () => {
    const updated = await addKubeconfig();
    if (!updated) return;
    const colored = assignClusterColors(updated);
    setClusters(colored);
    setClustersError(null);
    if (!activeWsRef.current) startFresh(colored[0]?.id);
    getKubeconfigPaths().then(setKubeconfigPaths).catch(() => {});
  }, [startFresh]);

  const handleAddKubeconfigByPath = useCallback(async (path) => {
    try {
      const updated = await addKubeconfigByPath(path);
      if (!updated) { addToast("No changes: path is already configured", "warning"); return; }
      const colored = assignClusterColors(updated);
      setClusters(colored);
      setClustersError(null);
      if (!activeWsRef.current) startFresh(colored[0]?.id);
      getKubeconfigPaths().then((paths) => {
        setKubeconfigPaths(paths);
        addToast(`Kubeconfig added: ${path}`, "success");
      }).catch(() => {});
    } catch (e) {
      console.error("Failed to add kubeconfig by path:", e);
      addToast(`Failed to add kubeconfig: ${e}`, "error");
    }
  }, [addToast, startFresh]);

  // ── Proxy settings ──────────────────────────────────────────────────────

  const [proxyCluster, setProxyCluster] = useState(null);

  const handleSaveProxy = useCallback(async (url) => {
    const ctx = proxyCluster.id;
    const updated = await setClusterProxy(ctx, url);
    setClusters(assignClusterColors(updated));
    // Reconnect watchers so they pick up the new transport
    if (ctx === activeIdRef.current) {
      await stopWatchers(ctx).catch(() => {});
      startWatchers(ctx).catch(() => {});
    }
    try {
      const ok = await clusterHealth(ctx);
      return { ok: !!ok };
    } catch (e) {
      return { ok: false, error: String(e) };
    }
  }, [proxyCluster, setClusters]);

  // ── Command palette items ───────────────────────────────────────────────

  const cmdItems = useMemo(() => [
    ...clusters
      .filter((c) => c.id !== activeClusterId)
      .map((c) => ({ label: `Switch to ${c.label}`, fn: () => switchCluster(c.id) })),
    ...COMMON_RESOURCES.map((r) => ({ label: `Open ${r.label}`, fn: () => openResourceView(r.key) })),
    { label: "Refresh all", fn: () => COMMON_RESOURCES.forEach((rt) => fetchResource(rt.key)) },
    { label: "New tab", fn: newTab },
    ...(workspaces.length > 1
      ? [{ label: "Close other tabs", fn: () => activeWs && resetWs([activeWs]) }]
      : []),
  ], [clusters, activeClusterId, switchCluster, openResourceView, fetchResource, newTab, workspaces.length, activeWs, resetWs]);

  // ── MiniSearch index (incremental updates via ref) ────────────────────

  const searchIndexRef = useRef({ miniSearch: null, entries: [], docIdCounter: 0, initialized: false });

  useEffect(() => {
    // Initialize MiniSearch on first run
    if (!searchIndexRef.current.miniSearch) {
      searchIndexRef.current.miniSearch = new MiniSearch({
        fields: ["name", "namespace", "type", "cluster"],
        storeFields: ["clusterId", "rt", "clusterLabel", "clusterColor", "typeShort", "objName", "objNamespace"],
        idField: "id",
      });
    }

    const ms = searchIndexRef.current.miniSearch;
    const entries = searchIndexRef.current.entries;
    let docIdCounter = searchIndexRef.current.docIdCounter;

    // Build a map of current resources for diffing
    const currentResources = new Map();
    for (const [cid, cdata] of Object.entries(clusterData)) {
      const cl = clusters.find((c) => c.id === cid);
      const clLabel = cl?.label || cid;
      const clColor = cl?.color || "#666";
      for (const [rtKey, items] of Object.entries(cdata)) {
        if (!Array.isArray(items)) continue;
        const rt = COMMON_RESOURCES.find((r) => r.key === rtKey);
        const rtLabel = rt?.label || rtKey;
        for (const obj of items) {
          const key = `${cid}:${rtKey}:${obj.namespace || ""}:${obj.name}`;
          currentResources.set(key, { cid, clLabel, clColor, rtKey, rtLabel, obj });
        }
      }
    }

    // Track which docIds are still present
    const seenDocIds = new Set();

    // Add or update entries
    for (const [key, res] of currentResources) {
      let entry = entries.find((e) => e && e.key === key);
      if (!entry) {
        // New entry
        const id = String(docIdCounter++);
        entry = {
          id,
          key,
          name: res.obj.name,
          namespace: res.obj.namespace || "",
          type: res.rtLabel,
          cluster: res.clLabel,
          clusterId: res.cid,
          rt: res.rtKey,
          clusterLabel: res.clLabel,
          clusterColor: res.clColor,
          typeShort: res.rtLabel.slice(0, 4),
          objName: res.obj.name,
          objNamespace: res.obj.namespace || "",
          _obj: res.obj,
        };
        entries.push(entry);
        if (ms) ms.add(entry);
      } else {
        // Existing entry - update stored fields if needed
        entry.name = res.obj.name;
        entry.namespace = res.obj.namespace || "";
        entry.type = res.rtLabel;
        entry.cluster = res.clLabel;
        entry.clusterLabel = res.clLabel;
        entry.clusterColor = res.clColor;
        entry.typeShort = res.rtLabel.slice(0, 4);
        entry.objName = res.obj.name;
        entry.objNamespace = res.obj.namespace || "";
        entry._obj = res.obj;
        seenDocIds.add(entry.id);
      }
      seenDocIds.add(entry.id);
    }

    // Remove entries no longer present
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i];
      if (entry && !seenDocIds.has(entry.id)) {
        if (ms) ms.discard(entry.id);
        entries.splice(i, 1);
      }
    }

    searchIndexRef.current.docIdCounter = docIdCounter;
    searchIndexRef.current.initialized = true;
  }, [clusterData, clusters, COMMON_RESOURCES]);

  // Expose stable reference for search results
  const searchIndex = useMemo(
    () => ({ miniSearch: searchIndexRef.current.miniSearch, entries: searchIndexRef.current.entries }),
    [searchIndexRef.current.initialized, clusterData, clusters],
  );

  // ── Search results via MiniSearch (triggered by deferred query) ────────

  const resourceItems = useMemo(
    () => (cmdOpen && deferredQuery && searchIndex.entries.length > 0
      ? (() => {
          const q = deferredQuery;
          const raw = searchIndex.miniSearch.search(q, {
            prefix: true,
            fuzzy: 0.15,
            boost: { name: 3, cluster: 2 },
          });
          const results = [];
          // Deduplicate by obj identity
          const seen = new Set();
          for (const hit of raw) {
            const entry = searchIndex.entries[parseInt(hit.id)];
            if (!entry || seen.has(entry._obj)) continue;
            seen.add(entry._obj);
            results.push({
              label: `${entry.typeShort} ${entry.name} ${entry.namespace ? `(${entry.namespace})` : ""}`,
              clusterLabel: entry.clusterLabel,
              clusterColor: entry.clusterColor,
              clusterId: entry.clusterId,
              rt: entry.rt,
              obj: entry._obj,
            });
            if (results.length >= 30) break;
          }
          results.sort((a, b) => {
            const aExact = a.obj.name.toLowerCase() === q.toLowerCase() ? 0 : 1;
            const bExact = b.obj.name.toLowerCase() === q.toLowerCase() ? 0 : 1;
            return aExact - bExact || a.obj.name.localeCompare(b.obj.name);
          });
          return results;
        })()
      : []),
    [cmdOpen, deferredQuery, searchIndex],
  );

  const paletteItems = useMemo(
    () => resourceItems.length > 0
      ? [
          ...resourceItems.map((r) => ({
            label: r.clusterLabel
              ? `${r.label}  — ${r.clusterLabel}`
              : r.label,
            clusterColor: r.clusterColor,
            obj: r.obj,
            rt: r.rt,
            clusterId: r.clusterId,
            fn: () => openDetail(r.rt, r.obj, r.clusterId),
          })),
          ...(cmdItems.some((i) => !cmdQuery || i.label.toLowerCase().includes(cmdQuery.toLowerCase()))
            ? [{ separator: true }] : []),
          ...cmdItems.filter((i) => !cmdQuery || i.label.toLowerCase().includes(cmdQuery.toLowerCase())),
        ]
      : cmdItems.filter((i) => !cmdQuery || i.label.toLowerCase().includes(cmdQuery.toLowerCase())),
    [resourceItems, cmdItems, cmdQuery, openDetail],
  );

  // ── Hotkeys ──────────────────────────────────────────────────────────────

  useHotkeys("escape", () => { setCmdOpen(false); setShortcutsOpen(false); }, { enableOnFormTags: true });
  // Esc (outside inputs/terminal) leaves the detail page
  useHotkeys("escape", () => {
    if (cmdOpen || shortcutsOpen) return;
    if (activeWsRef.current?.detail) updateActive({ detail: null });
  }, [cmdOpen, shortcutsOpen, updateActive]);
  useHotkeys("mod+k", () => setCmdOpen(true), { preventDefault: true, enableOnFormTags: true });
  useHotkeys(":", () => setCmdOpen(true), { useKey: true, preventDefault: true });
  useHotkeys(
    COMMON_RESOURCES.map((r) => r.shortcut.toLowerCase()).join(", "),
    (e) => {
      const rt = COMMON_RESOURCES.find((r) => r.shortcut === e.key.toUpperCase());
      if (rt) openResourceView(rt.key);
    },
    { preventDefault: true },
    [openResourceView],
  );
  // "?" is a produced character (Shift+/ on most layouts) → match by key, not code
  useHotkeys("?", () => setShortcutsOpen((v) => !v), { useKey: true, preventDefault: true });
  useHotkeys("mod+slash", () => setShortcutsOpen((v) => !v), { preventDefault: true, enableOnFormTags: true });
  // Tabs
  useHotkeys("mod+t", newTab, { preventDefault: true, enableOnFormTags: true }, [newTab]);
  useHotkeys("mod+w", () => { if (activeWsRef.current) closeWs(activeWsRef.current.id); },
    { preventDefault: true, enableOnFormTags: true }, [closeWs]);
  useHotkeys("ctrl+tab, ctrl+pagedown", () => cycleWs(1), { preventDefault: true, enableOnFormTags: true }, [cycleWs]);
  useHotkeys("ctrl+shift+tab, ctrl+pageup", () => cycleWs(-1), { preventDefault: true, enableOnFormTags: true }, [cycleWs]);
  useHotkeys("alt+1, alt+2, alt+3, alt+4, alt+5, alt+6, alt+7, alt+8, alt+9", (e) => {
    const n = Number(e.code.replace("Digit", ""));
    if (n) activateIndex(n === 9 ? workspaces.length - 1 : n - 1);
  }, { preventDefault: true, enableOnFormTags: true }, [activateIndex, workspaces.length]);

  useEffect(() => { if (cmdOpen) cmdRef.current?.focus(); }, [cmdOpen]);

  // ── Empty state ─────────────────────────────────────────────────────────

  if (!activeClusterId || !clusters.length || !activeWs) {
    const msg = clustersError || "No kubeconfig contexts found. Add a kubeconfig file or folder to get started.";
    return (
      <div className="flex flex-col items-center justify-center h-[100vh] gap-4 bg-bg text-fg-2">
        <div className="text-sm text-center max-w-[380px] leading-relaxed">{msg}</div>
        <button type="button" onClick={handleAddCluster} className="btn-primary">
          <Plus size={16} /> Add cluster
        </button>
      </div>
    );
  }

  // ── Main content area ────────────────────────────────────────────────────

  const renderWorkspace = (ws, active) => {
    const cid = ws.clusterId;
    const wsData = clusterData[cid] || {};
    const wsLoading = clusterLoading[cid] || {};
    const detailObj = resolveDetailObject(ws.detail, wsData);

    if (detailObj) {
      const d = ws.detail;
      return (
        <DetailView
          key={`${cid}:${d.resourceType}:${d.namespace}/${d.name}`}
          obj={detailObj}
          type={d.resourceType}
          allData={wsData}
          clusterId={cid}
          active={active}
          onNavigate={(rt, obj) => openDetail(rt, obj, cid)}
          onBack={() => updateWs(ws.id, { detail: null })}
        />
      );
    }

    // Detail object not (yet) loaded → show its list until it appears.
    const rt = ws.detail?.resourceType || ws.resource;

    if (rt === "dashboard") {
      return (
        <Dashboard
          clusterId={cid}
          onRefreshResource={(r) => fetchResource(r, cid, resourceLookup)}
          onOpenResource={openResourceView}
        />
      );
    }
    if (rt === "helm") {
      return <HelmReleasesTab key="helm" data={wsData.helm || []} loading={wsLoading.helm} filter={ws.filter} />;
    }
    if (rt === "pv-usage") {
      return <PvUsageTab key="pv-usage" data={wsData["pv-usage"] || []} loading={wsLoading["pv-usage"]} filter={ws.filter} />;
    }
    return (
      <ResourceListTab
        key={rt}
        type={rt}
        data={wsData[rt] || []}
        loading={wsLoading[rt]}
        onSelect={(row, o) => openDetail(rt, row, cid, o)}
        filter={ws.filter}
        setFilter={(v) => updateWs(ws.id, { filter: v })}
        namespace={ws.namespace}
        onRefresh={() => fetchResource(rt, cid, resourceLookup)}
        clusterId={cid}
        active={active}
      />
    );
  };

  // ── Layout ───────────────────────────────────────────────────────────────

  const currentResource = activeWs.detail?.resourceType || activeWs.resource;
  const meta = resourceMeta(currentResource || "dashboard");
  const crumbs = [
    ...(meta.groupLabel ? [{ label: meta.groupLabel }] : []),
    {
      label: meta.label,
      onClick: inDetailView ? () => updateActive({ detail: null }) : undefined,
    },
    ...(inDetailView ? [{ label: activeDetailObj.name }] : []),
  ];

  const hints = inDetailView
    ? [
        { keys: ["Esc"], label: "back" },
        { keys: ["1", "–", "9"], label: "tabs" },
        { keys: ["Ctrl", "K"], label: "search" },
        { keys: ["?"], label: "all shortcuts" },
      ]
    : currentResource !== "dashboard"
    ? [
        { keys: ["↑", "↓"], label: "select" },
        { keys: ["↵"], label: "open" },
        { keys: ["Ctrl", "↵"], label: "new tab" },
        { keys: ["/"], label: "filter" },
        { keys: ["Ctrl", "K"], label: "search" },
        { keys: ["?"], label: "all shortcuts" },
      ]
    : [
        { keys: ["Ctrl", "K"], label: "search" },
        { keys: ["P"], label: "pods" },
        { keys: ["D"], label: "deployments" },
        { keys: ["?"], label: "all shortcuts" },
      ];

  return (
    <div className="flex h-[100vh] overflow-hidden bg-bg text-fg">
      <CommandPalette
        open={cmdOpen}
        query={cmdQuery}
        setQuery={setCmdQuery}
        items={paletteItems}
        inputRef={cmdRef}
        stale={searchStale}
        onClose={() => { setCmdOpen(false); setCmdQuery(""); }}
      />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      {proxyCluster && (
        <ProxyModal
          cluster={clusters.find((c) => c.id === proxyCluster.id) || proxyCluster}
          onSave={handleSaveProxy}
          onClose={() => setProxyCluster(null)}
        />
      )}

      <DropZoneOverlay isDragging={dropOver} />
      {previewContent && (
        <YamlPreviewModal
          open={true}
          yamlContent={previewContent}
          fileName={droppedFile}
          clusterId={activeClusterId}
          onClose={() => { setPreviewContent(null); setDroppedFile(null); }}
        />
      )}

      <Sidebar
        currentResource={currentResource}
        clusters={clusters}
        activeCluster={activeCluster}
        onSwitchCluster={switchCluster}
        data={data}
        loading={loading}
        onOpenResource={openResourceView}
        onAddCluster={handleAddCluster}
        onAddKubeconfigByPath={handleAddKubeconfigByPath}
        onEditProxy={setProxyCluster}
        discoveredResources={discoveredResources}
      />

      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <TopBar
          crumbs={crumbs}
          onOpenPalette={() => setCmdOpen(true)}
          activeNamespace={activeWs.namespace || "All"}
          onNamespaceChange={setNamespace}
          data={data}
          onRefresh={currentResource && currentResource !== "dashboard"
            ? () => fetchResource(currentResource, activeClusterId, resourceLookup)
            : undefined}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        {workspaces.length > 1 && (
          <WorkspaceTabs
            workspaces={workspaces}
            activeId={activeWs.id}
            clusters={clusters}
            onActivate={activateWs}
            onClose={closeWs}
            onNew={newTab}
            onMove={moveWs}
          />
        )}
        {/* Every tab stays mounted so background logs/shells keep running. */}
        <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {workspaces.map((ws) => {
            const active = ws.id === activeWs.id;
            return (
              <div key={ws.id} className={cn("flex-1 min-h-0 flex-col overflow-hidden", active ? "flex" : "hidden")}>
                {renderWorkspace(ws, active)}
              </div>
            );
          })}
        </main>
        <StatusBar
          activeCluster={activeCluster}
          connected={connected}
          kubeconfigPaths={kubeconfigPaths}
          hints={hints}
        />
      </div>
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
