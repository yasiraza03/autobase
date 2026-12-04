import type { ReactNode } from "react";
import { cn } from "@/lib/text";

export type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted border-border",
  accent: "bg-accent-soft text-accent border-accent/25",
  success: "bg-success-soft text-success border-success/25",
  warning: "bg-warning-soft text-warning border-warning/30",
  danger: "bg-danger-soft text-danger border-danger/25",
  info: "bg-info-soft text-info border-info/25",
};

/** Status tag. Coloured tones carry a small square marker so state never relies on colour alone in print/forced-colours. */
export function Badge({ children, tone = "neutral", className, title }: { children: ReactNode; tone?: Tone; className?: string; title?: string }) {
  return (
    <span title={title} className={cn("inline-flex items-center gap-1.5 rounded-sm border px-1.5 py-px text-[11px] font-medium leading-4 whitespace-nowrap", tones[tone], className)}>
      {tone !== "neutral" ? <span aria-hidden className="h-1.5 w-1.5 shrink-0 bg-current" /> : null}
      {children}
    </span>
  );
}
