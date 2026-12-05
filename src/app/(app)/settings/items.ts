import { msg } from "@/i18n/msg";
import type { Permission } from "@/server/permissions";

export const SETTINGS_ITEMS: { href: string; label: string; group: string; permission?: Permission }[] = [
  { href: "/settings/business", label: msg("Business"), group: msg("Business"), permission: "settings.manage" },
  { href: "/settings/team", label: msg("Team & roles"), group: msg("Business"), permission: "team.manage" },
  { href: "/settings/locations", label: msg("Branches & warehouses"), group: msg("Business"), permission: "settings.manage" },
  { href: "/settings/payment-methods", label: msg("Payment methods"), group: msg("Business"), permission: "settings.manage" },
  { href: "/settings/audit", label: msg("Audit log"), group: msg("Business"), permission: "audit.view" },
  { href: "/settings/profile", label: msg("Profile"), group: msg("Your account") },
  { href: "/settings/security", label: msg("Password & sessions"), group: msg("Your account") },
];
