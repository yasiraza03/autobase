import type { Metadata, Viewport } from "next";
import { THEME_SCRIPT } from "@/lib/theme";
import { ServiceWorkerRegister } from "@/components/shell/sw-register";
import { InlineScript } from "@/components/inline-script";
import { archivo, naskh, nastaliq, plexMono } from "@/lib/fonts";
import { I18nProvider } from "@/i18n/client";
import { LOCALE_META } from "@/i18n/config";
import { getLocale, getT } from "@/i18n/server";
import { UR } from "@/i18n/ur";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: { default: "Autobase", template: "%s · Autobase" },
    description: t("Parts intelligence, inventory, POS and accounts for car and motorcycle spare-parts businesses."),
    applicationName: "Autobase",
    appleWebApp: { capable: true, title: "Autobase", statusBarStyle: "default" },
    icons: { apple: "/icons/180.png" },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F2F0EB" },
    { media: "(prefers-color-scheme: dark)", color: "#0E1012" },
  ],
};

const EMPTY: Record<string, string> = {};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      dir={LOCALE_META[locale].dir}
      data-theme="light"
      suppressHydrationWarning
      className={`${archivo.variable} ${plexMono.variable} ${naskh.variable} ${nastaliq.variable} h-full antialiased`}
    >
      <head>
        <InlineScript html={THEME_SCRIPT} />
      </head>
      <body className="min-h-full">
        <I18nProvider locale={locale} messages={locale === "ur" ? UR : EMPTY}>
          {children}
        </I18nProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
