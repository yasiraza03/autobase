import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/text";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "ink";
export type ButtonSize = "sm" | "md" | "lg" | "icon";

const base =
  "ab-btn inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm font-medium tracking-[-0.005em] transition-[background-color,border-color,color,transform] duration-150 ease-[var(--ease-precise)] active:translate-y-px disabled:pointer-events-none disabled:opacity-45 select-none";
const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover",
  secondary: "bg-surface text-fg border border-border-strong/70 hover:border-fg/40 hover:bg-surface-2",
  ghost: "text-muted hover:text-fg hover:bg-surface-2",
  danger: "bg-danger text-[var(--bg)] hover:opacity-90",
  ink: "bg-ink text-ink-fg hover:opacity-90",
};
const sizes: Record<ButtonSize, string> = {
  sm: "h-8 px-2.5 text-[13px]",
  md: "h-9 px-3.5 text-sm",
  lg: "h-11 px-5 text-[15px]",
  icon: "h-9 w-9",
};

export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

export function Button({ variant = "secondary", size = "md", className, type = "button", ...props }: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={type} className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({ variant = "secondary", size = "md", className, ...props }: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize; children: ReactNode }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
