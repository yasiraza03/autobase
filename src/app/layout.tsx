import type { Metadata, Viewport } from "next";
import { THEME_SCRIPT } from "@/lib/theme";
import { ServiceWorkerRegister } from "@/components/shell/sw-register";
import { InlineScript } from "@/components/inline-script";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Autobase", template: "%s · Autobase" },
  description: "Parts intelligence, inventory, POS and accounts for car and motorcycle spare-parts businesses.",
  applicationName: "Autobase",
  appleWebApp: { capable: true, title: "Autobase", statusBarStyle: "default" },
  icons: { apple: "/icons/180.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f14" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className="h-full antialiased">
      <head>
        <InlineScript html={THEME_SCRIPT} />
      </head>
      <body className="min-h-full">
        {children}
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
