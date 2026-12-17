import { useState, useCallback, useEffect, useMemo, useRef, useDeferredValue } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Plus } from "lucide-react";
import MiniSearch from "minisearch";
import { cn } from "./utils/cn";
import { loadSession, saveSession } from "./utils/session";
import { COMMON_RESOURCES, resourceMeta } from "./constants";
import { assignClusterColors, detailTabId, getClusterColor } from "./utils/clusterColors";
import {
  listClusters, getDefaultContext, getKubeconfigPaths,
  addKubeconfig, addKubeconfigByPath,
  k8sInvoke, listResource, discoverResources,
  startWatchers, stopWatchers, onResourceUpdate,
  readDroppedFile, setClusterProxy, clusterHealth,
} from "./api";

import { useClustersStore } from "./stores";
import { useDataStore } from "./stores";
import { useNavigationStore } from "./stores";
import { useClusterHealth, useWatchers, useTheme } from "./hooks";
import { useToasts, ToastContainer } from "./components/ui/Toast";

import { CommandPalette } from "./features/command-palette/CommandPalette";
import { ShortcutsModal } from "./features/layout/ShortcutsModal";
import { ProxyModal } from "./features/layout/ProxyModal";
import { TopBar } from "./features/layout/TopBar";
import { Sidebar } from "./features/layout/Sidebar";
import { StatusBar } from "./features/layout/StatusBar";
import { DetailView } from "./features/detail-view/DetailView";
import { ResourceListTab } from "./features/resource-list/ResourceListTab";
import { Dashboard } from "./features/dashboard/Dashboard";
import { HelmReleasesTab } from "./features/detail-view/HelmReleasesTab";
import { PvUsageTab } from "./features/detail-view/PvUsageTab";
import { DropZoneOverlay } from "./features/yaml-drop/DropZoneOverlay";
import { YamlPreviewModal } from "./features/yaml-drop/YamlPreviewModal";

// ── Helpers ──────────────────────────────────────────────────────────────

function resolveDetailObject(tab, data) {
  if (!tab || tab.type !== "detail") return null;
  const items = data[tab.resourceType] || [];
  if (tab.resourceType === "nodes")
    return items.find((r) => r.name === tab.name) || null;
  return items.find((r) => r.name === tab.name && r.namespace === tab.namespace) || null;
}

// ── Main component ────────────────────────────────────────────────────────

export default function KubeClient() {
  const {
    clusters, setClusters, clustersError, setClustersError,
    activeClusterId, setActiveClusterId,
    kubeconfigPaths, setKubeconfigPaths,
    switchCluster,
  } = useClustersStore();

  const {
    clusterData, setClusterData, clusterLoading, setClusterLoading,
    discoveredResources, setDiscoveredResources,
    discCacheRef, resourceLookup, fetchResource,
    getTF, setTF, tabFilters,
  } = useDataStore();

  const {
    nav, setNav, setTabs, setActiveTab,
    cmdOpen, setCmdOpen, cmdQuery, setCmdQuery,
    shortcutsOpen, setShortcutsOpen,
  } = useNavigationStore();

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

  const data = clusterData[activeClusterId] || {};
  const loading = clusterLoading[activeClusterId] || {};

  const activeDetailTab = nav.tabs.find((t) => t.id === nav.activeTab && t.type === "detail");
  const tabClusterId = activeDetailTab?.clusterId || activeClusterId;
  const tabData = clusterData[tabClusterId] || {};
  const detailObj = resolveDetailObject(activeDetailTab, tabData);
  const activeCluster = clusters.find((c) => c.id === activeClusterId);

  const inDetailView = !!(activeDetailTab && detailObj);

  // ── Navigation callbacks ─────────────────────────────────────────────────

  const openResourceView = useCallback(
    (resType, cid) => {
      const clusterId = cid || activeClusterId;
      if (!clusterId) return;
      if (clusterId !== activeClusterId) setActiveClusterId(clusterId);
      fetchResource(resType, clusterId, resourceLookup);
      setNav((n) => ({ ...n, activeResource: resType, activeTab: null }));
    },
    [activeClusterId, fetchResource, resourceLookup, setNav, setActiveClusterId],
  );

  const addTab = useCallback(
    (resourceType, obj, clusterId) => {
      const cid = clusterId || activeClusterId;
      if (!cid) return null;
      const ns = obj.namespace || "";
      const id = detailTabId(cid, resourceType, ns, obj.name);
      const lbl = obj.name.length > 16 ? `${obj.name.slice(0, 14)}…` : obj.name;
      const color = getClusterColor(clusters, cid);
      setTabs((prev) => {
        if (prev.find((t) => t.id === id)) return prev;
        return [...prev, {
          id, type: "detail", clusterId: cid, color,
          resourceType, name: obj.name, namespace: ns, label: lbl,
        }];
      });
      return id;
    },
    [activeClusterId, clusters, setTabs],
  );

  const openDetail = useCallback(
    (resType, obj, clusterId) => {
      const id = addTab(resType, obj, clusterId);
      if (id) setActiveTab(id);
    },
    [addTab, setActiveTab],
  );

  const closeTab = useCallback(
    (id, e) => {
      if (e) e.stopPropagation();
      setTabs((prev) => prev.filter((t) => t.id !== id));
      setActiveTab((prev) => (prev === id ? null : prev));
    },
    [setTabs, setActiveTab],
  );

  // ── Session restore / persist ───────────────────────────────────────────

  const sessionRef = useRef(null);
  if (sessionRef.current === null) sessionRef.current = loadSession();
  // Restored menu item that still needs a fetch (non-watched or discovered types).
  const pendingFetchRef = useRef(null);

  useEffect(() => {
    const { resource, namespaces } = sessionRef.current;
    for (const [cid, ns] of Object.entries(namespaces)) {
      if (ns && ns !== "All") setTF(cid, { namespace: ns });
    }
    if (resource && resource !== "dashboard") {
      setNav((n) => ({ ...n, activeResource: resource }));
      pendingFetchRef.current = resource;
    }
  }, [setTF, setNav]);

  useEffect(() => {
    const rt = pendingFetchRef.current;
    if (!rt || !activeClusterId) return;
    const isCommon = COMMON_RESOURCES.some((r) => r.key === rt);
    if (!isCommon && !resourceLookup[rt]) return; // wait for discovery
    pendingFetchRef.current = null;
    fetchResource(rt, activeClusterId, resourceLookup);
  }, [activeClusterId, resourceLookup, fetchResource]);

  useEffect(() => {
    if (!activeClusterId) return; // don't clobber the saved session before clusters load
    const namespaces = { ...sessionRef.current.namespaces };
    for (const [cid, tf] of Object.entries(tabFilters)) {
      if (tf?.namespace) namespaces[cid] = tf.namespace;
    }
    const session = { cluster: activeClusterId, resource: nav.activeResource, namespaces };
    sessionRef.current = session;
    saveSession(session);
  }, [activeClusterId, nav.activeResource, tabFilters]);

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
        const saved = sessionRef.current.cluster;
        if (saved && colored.find((c) => c.id === saved)) {
          setActiveClusterId(saved);
          return;
        }
        getDefaultContext()
          .then((ctx) => {
            if (ctx && colored.find((c) => c.id === ctx)) setActiveClusterId(ctx);
            else if (colored[0]?.id) setActiveClusterId(colored[0].id);
          })
          .catch(() => { if (colored[0]?.id) setActiveClusterId(colored[0].id); });
      })
      .catch((err) => setClustersError(String(err)));
    getKubeconfigPaths().then(setKubeconfigPaths).catch(() => {});
  }, []);

  // ── Stale tab cleanup ───────────────────────────────────────────────────

  useEffect(() => {
    const staleTab = nav.tabs.find((t) => {
      if (t.type !== "detail") return false;
      const td = clusterData[t.clusterId] || {};
      return !resolveDetailObject(t, td);
    });
    if (staleTab) closeTab(staleTab.id, null);
  }, [clusterData, nav.tabs, closeTab]);

  // ── Cluster mutation callbacks ──────────────────────────────────────────

  const handleAddCluster = useCallback(async () => {
    const updated = await addKubeconfig();
    if (!updated) return;
    const colored = assignClusterColors(updated);
    setClusters(colored);
    setClustersError(null);
    setActiveClusterId((prev) => prev || colored[0]?.id || null);
    getKubeconfigPaths().then(setKubeconfigPaths).catch(() => {});
  }, []);

  const handleAddKubeconfigByPath = useCallback(async (path) => {
    try {
      const updated = await addKubeconfigByPath(path);
      if (!updated) { addToast("No changes: path is already configured", "warning"); return; }
      const colored = assignClusterColors(updated);
      setClusters(colored);
      setClustersError(null);
      setActiveClusterId((prev) => prev || colored[0]?.id || null);
      getKubeconfigPaths().then((paths) => {
        setKubeconfigPaths(paths);
        addToast(`Kubeconfig added: ${path}`, "success");
      }).catch(() => {});
    } catch (e) {
      console.error("Failed to add kubeconfig by path:", e);
      addToast(`Failed to add kubeconfig: ${e}`, "error");
    }
  }, [addToast]);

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
    { label: "Close all tabs", fn: () => { setTabs(() => []); setActiveTab(null); } },
  ], [clusters, activeClusterId, switchCluster, openResourceView, fetchResource, setTabs, setActiveTab]);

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
    if (nav.activeTab) setActiveTab(null);
  }, [cmdOpen, shortcutsOpen, nav.activeTab, setActiveTab]);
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
  useHotkeys("mod+w", (e) => { if (nav.activeTab) closeTab(nav.activeTab, e); },
    { preventDefault: true }, [nav.activeTab, closeTab]);

  useEffect(() => { if (cmdOpen) cmdRef.current?.focus(); }, [cmdOpen]);

  // ── Empty state ─────────────────────────────────────────────────────────

  if (!activeClusterId || !clusters.length) {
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

  const renderMain = () => {
    if (activeDetailTab && detailObj) {
      return (
        <DetailView
          key={`${activeDetailTab.id}-${tabClusterId}`}
          obj={detailObj}
          type={activeDetailTab.resourceType}
          allData={tabData}
          clusterId={tabClusterId}
          onNavigate={(rt, obj) => openDetail(rt, obj, tabClusterId)}
          onBack={() => setActiveTab(null)}
        />
      );
    }

    if (activeDetailTab && !detailObj) {
      const rt = activeDetailTab.resourceType;
      const cid = activeDetailTab.clusterId;
      const missingData = clusterData[cid] || {};
      const missingLoading = clusterLoading[cid] || {};
      const tf = getTF(cid);
      return (
        <ResourceListTab
          key={`${activeDetailTab.id}-missing`}
          type={rt}
          data={missingData[rt] || []}
          loading={missingLoading[rt]}
          onSelect={(row) => openDetail(rt, row, cid)}
          filter={tf.filter}
          setFilter={(v) => setTF(cid, { filter: v })}
          namespace={tf.namespace}
          onRefresh={() => fetchResource(rt, cid, resourceLookup)}
          clusterId={cid}
        />
      );
    }

    if (nav.activeResource === "dashboard") {
      return (
        <Dashboard
          clusterId={activeClusterId}
          onRefreshResource={(rt) => fetchResource(rt, activeClusterId, resourceLookup)}
          onOpenResource={openResourceView}
        />
      );
    }

    if (nav.activeResource === "helm") {
      const tf = getTF(activeClusterId);
      return (
        <HelmReleasesTab
          key="helm"
          data={data.helm || []}
          loading={loading.helm}
          filter={tf.filter}
        />
      );
    }

    if (nav.activeResource === "pv-usage") {
      const tf = getTF(activeClusterId);
      return (
        <PvUsageTab
          key="pv-usage"
          data={data["pv-usage"] || []}
          loading={loading["pv-usage"]}
          filter={tf.filter}
        />
      );
    }

    if (nav.activeResource) {
      const rt = nav.activeResource;
      const tf = getTF(activeClusterId);
      return (
        <ResourceListTab
          key={rt}
          type={rt}
          data={data[rt] || []}
          loading={loading[rt]}
          onSelect={(row) => openDetail(rt, row, activeClusterId)}
          filter={tf.filter}
          setFilter={(v) => setTF(activeClusterId, { filter: v })}
          namespace={tf.namespace}
          onRefresh={() => fetchResource(rt, activeClusterId, resourceLookup)}
          clusterId={activeClusterId}
        />
      );
    }

    return null;
  };

  // ── Layout ───────────────────────────────────────────────────────────────

  const currentResource = inDetailView ? activeDetailTab.resourceType : nav.activeResource;
  const meta = resourceMeta(currentResource || "dashboard");
  const crumbs = [
    ...(meta.groupLabel ? [{ label: meta.groupLabel }] : []),
    {
      label: meta.label,
      onClick: inDetailView ? () => { setActiveTab(null); openResourceView(currentResource); } : undefined,
    },
    ...(inDetailView ? [{ label: detailObj.name }] : []),
  ];

  const hints = inDetailView
    ? [
        { keys: ["Esc"], label: "back" },
        { keys: ["1", "–", "9"], label: "tabs" },
        { keys: ["Ctrl", "K"], label: "search" },
        { keys: ["?"], label: "all shortcuts" },
      ]
    : nav.activeResource && nav.activeResource !== "dashboard"
    ? [
        { keys: ["↑", "↓"], label: "select" },
        { keys: ["↵"], label: "open" },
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
          activeNamespace={getTF(activeClusterId).namespace || "All"}
          onNamespaceChange={(ns) => setTF(activeClusterId, { namespace: ns })}
          data={data}
          onRefresh={currentResource && currentResource !== "dashboard"
            ? () => fetchResource(currentResource, activeClusterId, resourceLookup)
            : undefined}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <main className="flex-1 min-h-0 flex flex-col overflow-hidden">{renderMain()}</main>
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
