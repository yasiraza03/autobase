import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { LanguageMenu } from "@/components/shell/language-menu";
import { AuthVisual } from "@/components/auth/auth-visual";
import { getT } from "@/i18n/server";

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  const t = await getT();
  return (
    <div className="grid min-h-svh bg-bg lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-5 py-5 sm:px-10">
        <header className="flex items-center justify-between gap-3">
          <Link href="/" aria-label={t("Autobase home")}><Logo /></Link>
          <div className="flex items-center gap-2">
            <LanguageMenu />
            <ThemeToggle className="hidden sm:inline-flex" />
          </div>
        </header>
        {/* Auth forms use taller, larger controls than the dense app screens. */}
        <main className="my-auto w-full max-w-[420px] self-center py-12 [&_input:not([type=checkbox]):not([type=radio]):not([type=hidden])]:h-11 [&_input]:text-[15px]">
          {children}
        </main>
        <footer className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-subtle">
          <span>{t("For car and bike parts shops in Pakistan")}</span>
          <Link href="/" className="hover:text-fg">{t("Back to home")}</Link>
        </footer>
      </div>
      <AuthVisual className="hidden lg:flex" />
    </div>
  );
}
