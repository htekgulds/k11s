import { X } from "lucide-react";
import { COMMON_RESOURCES } from "../../constants";
import { Kbd } from "../../components/ui/Kbd";

const SECTIONS = [
  {
    title: "General",
    items: [
      { keys: "Ctrl K", desc: "Go to resource type" },
      { keys: "Ctrl Shift K", desc: "Switch cluster" },
      { keys: "?", desc: "Show this panel" },
      { keys: "Esc", desc: "Close dialog · back from detail page" },
    ],
  },
  {
    title: "Resource list",
    items: [
      { keys: "↑ ↓", desc: "Select row" },
      { keys: "↵", desc: "Open selected" },
      { keys: "Ctrl ↵", desc: "Open selected in new tab" },
      { keys: "/", desc: "Filter" },
    ],
  },
  {
    title: "Detail page",
    items: [
      { keys: "1 … 9", desc: "Switch tab" },
      { keys: "Esc", desc: "Back to list" },
    ],
  },
  {
    title: "Tabs",
    items: [
      { keys: "Ctrl T", desc: "New tab" },
      { keys: "Ctrl W", desc: "Close tab" },
      { keys: "Ctrl Tab", desc: "Next tab (Ctrl Shift Tab: previous)" },
      { keys: "Alt 1 … 9", desc: "Go to tab" },
      { keys: "Ctrl click", desc: "Open menu item / row in new tab" },
    ],
  },
  {
    title: "Go to",
    items: COMMON_RESOURCES.map((r) => ({ keys: r.shortcut, desc: r.label })),
  },
];

export function ShortcutsModal({ open, onClose }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 animate-fade-in" onClick={onClose}>
      <div className="card shadow-pop w-[560px] max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <span className="text-[15px] font-semibold">Keyboard shortcuts</span>
          <button type="button" onClick={onClose} className="btn-icon w-7 h-7"><X size={16} /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4 grid grid-cols-2 gap-x-8 gap-y-5">
          {SECTIONS.map((sec) => (
            <div key={sec.title} className={sec.title === "Go to" ? "col-span-2" : ""}>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-faint mb-2">{sec.title}</div>
              <div className={sec.title === "Go to" ? "grid grid-cols-3 gap-x-6" : ""}>
                {sec.items.map((s) => (
                  <div key={s.desc} className="flex items-center justify-between py-1.5 text-[13px]">
                    <span className="text-fg-2">{s.desc}</span>
                    <Kbd keys={s.keys} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
