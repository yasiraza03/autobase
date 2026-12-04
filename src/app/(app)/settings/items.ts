import type { Permission } from "@/server/permissions";

export const SETTINGS_ITEMS: { href: string; label: string; group: string; permission?: Permission }[] = [
  { href: "/settings/business", label: "Business", group: "Business", permission: "settings.manage" },
  { href: "/settings/team", label: "Team & roles", group: "Business", permission: "team.manage" },
  { href: "/settings/locations", label: "Branches & warehouses", group: "Business", permission: "settings.manage" },
  { href: "/settings/payment-methods", label: "Payment methods", group: "Business", permission: "settings.manage" },
  { href: "/settings/audit", label: "Audit log", group: "Business", permission: "audit.view" },
  { href: "/settings/profile", label: "Profile", group: "Your account" },
  { href: "/settings/security", label: "Password & sessions", group: "Your account" },
];
