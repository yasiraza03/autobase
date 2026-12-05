import type { ReactNode } from "react";
import { cn } from "@/lib/text";

export function Card({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return <section id={id} className={cn("rounded-xl border border-border bg-surface", className)}>{children}</section>;
}

/** Panel header. `code` is an optional mono reference (e.g. "STK-02") shown before the title. */
export function CardHeader({ title, description, actions, className, code }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string; code?: string }) {
  return (
    <header className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-3.5", className)}>
      <div className="min-w-0">
        <h2 className="flex items-baseline gap-2 text-[14px] font-semibold tracking-[-0.01em] text-fg">
          {code ? <span className="label-tech">{code}</span> : null}
          {title}
        </h2>
        {description ? <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function CardBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("px-5 py-4", className)}>{children}</div>;
}
