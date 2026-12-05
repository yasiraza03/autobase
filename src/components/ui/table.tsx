import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/text";

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto scrollbar-thin", className)}>
      <table className="w-full border-collapse text-[13.5px]">{children}</table>
    </div>
  );
}
export function THead({ children }: { children: ReactNode }) {
  return <thead className="border-b border-border bg-surface-2/50 text-start font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-subtle">{children}</thead>;
}
export function Th({ className, ...p }: ComponentProps<"th">) {
  return <th className={cn("px-4 py-2 font-medium whitespace-nowrap", className)} {...p} />;
}
export function Td({ className, ...p }: ComponentProps<"td">) {
  return <td className={cn("px-4 py-2 align-middle", className)} {...p} />;
}
export function Tr({ className, ...p }: ComponentProps<"tr">) {
  return <tr className={cn("border-b border-border last:border-0 transition-colors hover:bg-surface-2/60", className)} {...p} />;
}
export function TBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>;
}
