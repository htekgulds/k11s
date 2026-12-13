import { statusTone } from "../../theme";
import { cn } from "../../utils/cn";

// Status badge: soft background, colored dot + label.
export function StatusDot({ status, className }) {
  const tone = statusTone(status);
  return (
    <span
      className={cn("badge", className)}
      style={{ color: `rgb(var(--${tone}))`, background: `rgb(var(--${tone}) / 0.12)` }}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current flex-shrink-0" />
      {status || "—"}
    </span>
  );
}
