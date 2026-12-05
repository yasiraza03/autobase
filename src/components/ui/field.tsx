import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/text";
import { FieldError } from "./form-client";

const control =
  "ab-control w-full rounded-sm border border-border-strong/70 bg-surface px-3 text-sm text-fg placeholder:text-subtle transition-colors hover:border-fg/35 focus:border-fg focus:outline-none focus:ring-2 focus:ring-signal/25 disabled:opacity-60 aria-[invalid=true]:border-danger";

const LTR_TYPES = new Set(["email", "password", "tel", "number", "url"]);

export function Input({ className, ...props }: ComponentProps<"input">) {
  // Emails, passwords, phone numbers and amounts read left-to-right even in Urdu.
  const dir = props.dir ?? (LTR_TYPES.has(props.type ?? "") || props.inputMode === "numeric" || props.inputMode === "decimal" ? "ltr" : undefined);
  return <input className={cn(control, "h-9", className)} {...props} dir={dir} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(control, "min-h-20 py-2", className)} {...props} />;
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <select className={cn(control, "h-9 appearance-none bg-[length:16px] bg-[right_0.6rem_center] bg-no-repeat pe-8", className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' stroke='%23767b81' stroke-width='2' viewBox='0 0 24 24'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...props}>
      {children}
    </select>
  );
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("text-[12.5px] font-medium text-fg", className)} {...props} />;
}

/** Label + control + hint + server-side error for `name`. */
export function Field({ label, name, hint, children, className, required, htmlFor }: { label: ReactNode; name?: string; hint?: ReactNode; children: ReactNode; className?: string; required?: boolean; htmlFor?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor ?? name}>
        {label}
        {required ? <span className="ms-0.5 text-danger" aria-hidden>*</span> : null}
      </Label>
      {children}
      {hint ? <p className="text-xs text-subtle">{hint}</p> : null}
      {name ? <FieldError name={name} /> : null}
    </div>
  );
}

export function Checkbox({ label, hint, className, ...props }: ComponentProps<"input"> & { label: ReactNode; hint?: ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-2.5 text-sm", className)}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 rounded-sm border-border-strong accent-[var(--accent)]" {...props} />
      <span>
        <span className="text-fg">{label}</span>
        {hint ? <span className="block text-xs text-subtle">{hint}</span> : null}
      </span>
    </label>
  );
}
