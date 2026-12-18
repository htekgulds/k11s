import { useState, useCallback } from "react";

// A workspace is one tab: its own cluster, page, open detail, namespace and filter.
let seq = 0;
const newId = () => `ws-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function makeWorkspace({ clusterId, resource = "dashboard", detail = null, namespace = "All", filter = "" }) {
  return { id: newId(), clusterId, resource, detail, namespace, filter };
}

const patchOf = (w, patch) => ({ ...w, ...(typeof patch === "function" ? patch(w) : patch) });

export function useWorkspaces() {
  const [state, setState] = useState({ list: [], active: null });
  const activeWs = state.list.find((w) => w.id === state.active) || state.list[0] || null;

  const update = useCallback((id, patch) => {
    setState((s) => ({ ...s, list: s.list.map((w) => (w.id === id ? patchOf(w, patch) : w)) }));
  }, []);

  const updateActive = useCallback((patch) => {
    setState((s) => {
      const id = s.active ?? s.list[0]?.id;
      return { ...s, list: s.list.map((w) => (w.id === id ? patchOf(w, patch) : w)) };
    });
  }, []);

  // Opens right after the active tab, like a browser.
  // background: keep the current tab focused (middle-click).
  const open = useCallback((ws, { background = false } = {}) => {
    setState((s) => {
      const idx = s.list.findIndex((w) => w.id === s.active);
      const list = [...s.list];
      list.splice(idx < 0 ? list.length : idx + 1, 0, ws);
      return { list, active: background ? (s.active ?? s.list[0]?.id ?? ws.id) : ws.id };
    });
  }, []);

  const close = useCallback((id) => {
    setState((s) => {
      if (s.list.length <= 1) return s;
      const idx = s.list.findIndex((w) => w.id === id);
      if (idx < 0) return s;
      const list = s.list.filter((w) => w.id !== id);
      const active = s.active === id ? (list[idx] || list[idx - 1]).id : s.active;
      return { list, active };
    });
  }, []);

  const activate = useCallback((id) => setState((s) => ({ ...s, active: id })), []);

  const activateIndex = useCallback((i) => {
    setState((s) => (s.list[i] ? { ...s, active: s.list[i].id } : s));
  }, []);

  const cycle = useCallback((dir) => {
    setState((s) => {
      const n = s.list.length;
      if (n < 2) return s;
      const i = s.list.findIndex((w) => w.id === s.active);
      return { ...s, active: s.list[(i + dir + n) % n].id };
    });
  }, []);

  const move = useCallback((fromId, toId) => {
    setState((s) => {
      const from = s.list.findIndex((w) => w.id === fromId);
      const to = s.list.findIndex((w) => w.id === toId);
      if (from < 0 || to < 0 || from === to) return s;
      const list = [...s.list];
      const [w] = list.splice(from, 1);
      list.splice(to, 0, w);
      return { ...s, list };
    });
  }, []);

  const reset = useCallback((list, activeIndex = 0) => {
    setState({ list, active: list[activeIndex]?.id ?? list[0]?.id ?? null });
  }, []);

  return {
    workspaces: state.list, activeWs,
    update, updateActive, open, close, activate, activateIndex, cycle, move, reset,
  };
}
