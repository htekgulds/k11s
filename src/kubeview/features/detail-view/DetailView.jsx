import { useState, useMemo } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { buildGraph, getRelated } from "../../utils/graph";
import { DetailHeader } from "./DetailHeader";
import { DetailTabs } from "./DetailTabs";
import { getAvailableTabs, getTabComponent, getTabProps } from "./detailTabs";

// Full-page resource detail: header, underline tabs, tab content in a card.
export function DetailView({ obj, type, allData, clusterId, onNavigate, onBack, active = true }) {
  const [subTab, setSubTab] = useState("info");

  const graph = useMemo(() => buildGraph(obj, type, allData), [obj, type, allData]);
  const related = useMemo(() => getRelated(obj, type, allData), [obj, type, allData]);

  const tabData = useMemo(() => ({
    obj, type, allData, clusterId, graph, related, onNavigate, active,
  }), [obj, type, allData, clusterId, graph, related, onNavigate, active]);

  const availableTabs = getAvailableTabs(type);
  const activeTabKey = availableTabs.includes(subTab) ? subTab : availableTabs[0] || "info";
  const TabComponent = getTabComponent(activeTabKey);

  // 1–9 jump to tab (ignored while typing / in the terminal)
  useHotkeys("1,2,3,4,5,6,7,8,9", (e) => {
    const t = availableTabs[Number(e.key) - 1];
    if (t) setSubTab(t);
  }, { enabled: active }, [availableTabs, active]);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3.5 px-6 pt-5 pb-5 overflow-hidden">
      <DetailHeader obj={obj} type={type} clusterId={clusterId} onGoTab={setSubTab} onBack={onBack} />
      <DetailTabs type={type} subTab={activeTabKey} onGoTab={setSubTab} />
      <div className="card flex-1 min-h-0 flex overflow-hidden">
        {TabComponent ? (
          <TabComponent {...getTabProps(activeTabKey, tabData)} />
        ) : (
          <div className="flex-1 flex items-center justify-center text-muted">No detail view for this resource type</div>
        )}
      </div>
    </div>
  );
}
