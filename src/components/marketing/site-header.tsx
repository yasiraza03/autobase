import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { LanguageMenu } from "@/components/shell/language-menu";
import { getT } from "@/i18n/server";
import { msg } from "@/i18n/msg";

const LINKS = [
  { href: "#how", label: msg("How it works") },
  { href: "#perks", label: msg("What you get") },
  { href: "#trust", label: msg("Your data") },
  { href: "#faq", label: msg("Questions") },
];

export async function SiteHeader() {
  const t = await getT();
  return (
    <header className="fixed inset-x-0 top-0 z-40 border-b border-border/70 bg-bg/80 backdrop-blur-md supports-[backdrop-filter]:bg-bg/65">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-6 px-5 md:px-10">
        <Link href="/" aria-label={t("Autobase home")}><Logo /></Link>
        <nav aria-label={t("Sections")} className="hidden items-center gap-5 lg:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="text-[13px] text-muted transition-colors hover:text-fg">{t(l.label)}</a>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-2">
          <span className="hidden sm:block"><ThemeToggle /></span>
          <LanguageMenu compact className="sm:hidden" />
          <LanguageMenu className="max-sm:hidden" />
          <ButtonLink href="/login" variant="ghost" size="sm" className="max-sm:px-2">{t("Sign in")}</ButtonLink>
          <ButtonLink href="/register" variant="primary" size="sm">{t("Set up your shop")}</ButtonLink>
        </div>
      </div>
    </header>
  );
}
