import { cn } from "../../utils/cn";

export function DropZoneOverlay({ isDragging }) {
  if (!isDragging) return null;

  return (
    <div className={cn(
      "fixed inset-0 z-[3000] flex items-center justify-center",
      "bg-black/82 animate-fade-in"
    )}>
      <div className={cn(
        "border-2 border-dashed rounded-xl p-[48px_64px] text-center",
        "border-success/40 "
      )}>
        <div className="text-6xl mb-3 text-success">
          📄
        </div>
        <div className="text-xl text-fg mb-2">
          Drop YAML file here
        </div>
        <div className="text-sm text-muted">
          .yaml or .yml — will be applied to the active cluster
        </div>
      </div>
    </div>
  );
}