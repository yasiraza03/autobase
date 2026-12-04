import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { ThemeToggle } from "@/components/shell/theme-toggle";

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#perks", label: "What you get" },
  { href: "#trust", label: "Your data" },
  { href: "#faq", label: "Questions" },
];

export function SiteHeader() {
  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-border/70 bg-bg/80 backdrop-blur-md supports-[backdrop-filter]:bg-bg/65">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-6 px-5 md:px-10">
        <Link href="/" aria-label="Autobase home"><Logo /></Link>
        <nav aria-label="Sections" className="hidden items-center gap-5 lg:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="text-[13px] text-muted transition-colors hover:text-fg">{l.label}</a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden sm:block"><ThemeToggle /></span>
          <ButtonLink href="/login" variant="ghost" size="sm" className="max-sm:px-2">Sign in</ButtonLink>
          <ButtonLink href="/register" variant="primary" size="sm">Set up your shop</ButtonLink>
        </div>
      </div>
    </header>
  );
}
