import { cn } from "../../utils/cn";

export function FieldRow({ label, children, wide }) {
  return (
    <div className={cn("flex flex-col gap-1 pb-3 border-b border-line", wide && "col-span-full")}>
      <span className="text-[11px] font-medium text-muted">{label}</span>
      <div className="text-[13px] text-fg">{children}</div>
    </div>
  );
}
