import { cn } from "../../utils/cn";

// Soft-tinted label. `color` may be a hex/rgb string or a token name.
const TOKENS = ["primary", "success", "warning", "danger", "info", "muted"];

export function Pill({ label, color = "muted", className }) {
  const token = TOKENS.includes(color) ? color : null;
  const c = token ? `rgb(var(--${token}))` : color;
  return (
    <span
      className={cn("badge", className)}
      style={{
        color: c,
        background: token ? `rgb(var(--${token}) / 0.12)` : `color-mix(in srgb, ${c} 12%, transparent)`,
      }}
    >
      {label}
    </span>
  );
}
