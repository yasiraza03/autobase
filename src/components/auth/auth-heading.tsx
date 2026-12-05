import type { ReactNode } from "react";

export function AuthHeading({ kicker, title, children }: { kicker?: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="motion-safe:animate-[ab-reveal_500ms_var(--ease-precise)_both]">
      {kicker ? (
        <p className="flex items-center gap-2 text-[13px] font-semibold text-accent">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-signal" /> {kicker}
        </p>
      ) : null}
      <h1 className="mt-3 font-display text-[34px] font-bold leading-[1.02] sm:text-[40px]">{title}</h1>
      {children ? <div className="mt-3 text-[15.5px] leading-relaxed text-muted">{children}</div> : null}
    </div>
  );
}
