import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";
import { getT } from "@/i18n/server";

export default async function NotFound() {
  const t = await getT();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <LogoMark className="h-10 w-10" />
      <div>
        <p className="text-sm font-medium text-accent">404</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{t("We couldn't find that page")}</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">{t("It may have been moved, or the record belongs to a different business.")}</p>
      </div>
      <Link href="/dashboard" className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-fg">{t("Go to overview")}</Link>
    </main>
  );
}
