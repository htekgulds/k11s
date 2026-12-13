import { DETAIL_TABS, getAvailableTabs } from "./detailTabs";
import { cn } from "../../utils/cn";

export function DetailTabs({ type, subTab, onGoTab }) {
  const dtabs = getAvailableTabs(type);
  return (
    <div className="flex items-center gap-[22px] border-b border-line flex-shrink-0">
      {dtabs.map((t, i) => (
        <button
          key={t}
          type="button"
          onClick={() => onGoTab(t)}
          title={i < 9 ? `${DETAIL_TABS[t]?.label || t}  (${i + 1})` : undefined}
          className={cn(
            "py-2.5 -mb-px border-b-2 text-[13px] font-medium cursor-pointer transition-colors",
            subTab === t ? "border-primary text-primary" : "border-transparent text-muted hover:text-fg"
          )}
        >
          {DETAIL_TABS[t]?.label || t}
        </button>
      ))}
    </div>
  );
}
