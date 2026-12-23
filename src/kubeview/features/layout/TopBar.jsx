import { Boxes, Server, RefreshCw, Moon, Sun, ChevronRight } from "lucide-react";
import { cn } from "../../utils/cn";
import { Kbd, Tip } from "../../components/ui/Kbd";
import { NamespaceSwitcher } from "./NamespaceSwitcher";

// App header: breadcrumbs, global search (palette), namespace, refresh, theme.
export function TopBar({
  crumbs,
  onOpenPalette,
  onOpenClusterPalette,
  activeNamespace,
  onNamespaceChange,
  data,
  onRefresh,
  theme,
  onToggleTheme,
}) {
  return (
    <header className="h-14 flex items-center gap-4 px-[22px] flex-shrink-0 bg-surface border-b border-line">
      <nav className="flex items-center gap-2 min-w-0 text-[13px] font-medium text-muted">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <span key={i} className="flex items-center gap-2 min-w-0">
              {i > 0 && <ChevronRight size={14} className="text-faint flex-shrink-0" />}
              {c.onClick && !last ? (
                <button type="button" onClick={c.onClick} className="hover:text-fg cursor-pointer truncate">
                  {c.label}
                </button>
              ) : (
                <span className={cn("truncate", last && "text-fg font-semibold")}>{c.label}</span>
              )}
            </span>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={onOpenPalette}
        className={cn(
          "ml-4 w-[340px] max-w-[30vw] h-[34px] flex items-center gap-2 px-2.5 rounded-lg flex-shrink-0",
          "border border-line bg-surface-2 text-muted text-[13px] cursor-pointer",
          "transition-colors hover:border-line-strong"
        )}
      >
        <Boxes size={15} />
        <span className="flex-1 text-left truncate">Go to resource…</span>
        <Kbd keys="Ctrl K" />
      </button>
      {onOpenClusterPalette && (
        <Tip label="Switch cluster (Ctrl Shift K)">
          <button type="button" onClick={onOpenClusterPalette} className="btn-icon ml-1.5">
            <Server size={16} />
          </button>
        </Tip>
      )}

      <div className="ml-auto flex items-center gap-1.5">
        <NamespaceSwitcher activeNamespace={activeNamespace} onNamespaceChange={onNamespaceChange} data={data} />
        {onRefresh && (
          <Tip label="Refresh">
            <button type="button" onClick={onRefresh} className="btn-icon"><RefreshCw size={16} /></button>
          </Tip>
        )}
        <Tip label={theme === "dark" ? "Light theme" : "Dark theme"}>
          <button type="button" onClick={onToggleTheme} className="btn-icon">
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </Tip>
      </div>
    </header>
  );
}
