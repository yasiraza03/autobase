import Link from "next/link";
import { ShieldOff } from "lucide-react";
import { getT } from "@/i18n/server";

export async function generateMetadata() {
  return { title: (await getT())("No access") };
}

export default async function ForbiddenPage() {
  const t = await getT();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <ShieldOff className="h-10 w-10 text-subtle" />
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("Your role doesn't include this page")}</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">{t("Ask the business owner or an admin to change your role in Settings → Team if you need access.")}</p>
      </div>
      <Link href="/dashboard" className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-ink-fg">{t("Back")}</Link>
    </main>
  );
}
