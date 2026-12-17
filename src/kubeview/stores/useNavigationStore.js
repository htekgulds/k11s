import { useState } from "react";

// Overlay UI state (command palette, shortcuts). Page/tab navigation lives in useWorkspaces.
export function useNavigationStore() {
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  return {
    cmdOpen, setCmdOpen,
    cmdQuery, setCmdQuery,
    shortcutsOpen, setShortcutsOpen,
  };
}
