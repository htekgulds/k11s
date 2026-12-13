import { cn } from "../../utils/cn";

// Keyboard hint. `keys` may be a string ("Ctrl K" → two keys) or array.
export function Kbd({ keys, className }) {
  const list = Array.isArray(keys) ? keys : String(keys).split(" ");
  return (
    <span className={cn("inline-flex items-center gap-[3px]", className)}>
      {list.map((k) => <kbd key={k} className="kbd">{k}</kbd>)}
    </span>
  );
}

// Subtle tooltip shown on hover after a short delay, with optional shortcut.
export function Tip({ label, keys, side = "bottom", children, className }) {
  return (
    <span className={cn("tip-wrap inline-flex", className)}>
      {children}
      <span className={cn("tip", side === "right" && "tip-right")}>
        {label}
        {keys && <Kbd keys={keys} />}
      </span>
    </span>
  );
}
