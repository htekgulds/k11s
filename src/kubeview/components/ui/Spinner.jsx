import { cn } from "../../utils/cn";

export function Spinner({ size = 16, className }) {
  return (
    <svg
      className={cn("animate-spin text-primary flex-shrink-0", className)}
      width={size}
      height={size}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle className="opacity-20" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
      <path className="opacity-90" stroke="currentColor" strokeWidth="3" strokeLinecap="round" d="M22 12a10 10 0 00-10-10" />
    </svg>
  );
}
