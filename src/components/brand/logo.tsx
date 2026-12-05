import { cn } from "@/lib/text";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-7 w-7", className)} aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--ink)" />
      <path d="M8 22 14.5 9h3L24 22h-3.4l-1.3-2.9h-6.6L11.4 22H8Zm5.9-5.8h4.2L16 11.6l-2.1 4.6Z" fill="var(--ink-fg)" />
      <circle cx="24" cy="9" r="2.4" fill="var(--accent)" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-tight text-fg">Autobase</span>
    </span>
  );
}
