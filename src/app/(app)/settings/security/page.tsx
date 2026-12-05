import type { Metadata } from "next";
import { Monitor } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { Notice } from "@/components/ui/misc";
import { formatDateTime } from "@/lib/dates";
import { getT } from "@/i18n/server";
import type { T } from "@/i18n/translate";
import { requireTenant } from "@/server/context";
import { listUserSessions } from "@/server/auth/sessions";
import { logoutEverywhereAction } from "@/app/(auth)/actions";
import { changePasswordAction, revokeSessionAction, signOutOtherSessionsAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Password & sessions") };
}

function device(t: T, ua: string | null) {
  if (!ua) return t("Unknown device");
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : t("Browser");
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? t("{browser} on {os}", { browser, os }) : browser;
}

export default async function SecurityPage({ searchParams }: PageProps<"/settings/security">) {
  const ctx = await requireTenant();
  const t = await getT();
  const sp = await searchParams;
  const sessions = (await listUserSessions(ctx.userId)).sort((a, b) => +new Date(b.lastSeenAt ?? b.createdAt) - +new Date(a.lastSeenAt ?? a.createdAt));
  const tz = ctx.settings.timezone;
  return (
    <div className="space-y-6">
      {sp.others ? <Notice tone="success">{t("Signed out of all other sessions.")}</Notice> : null}
      <Card>
        <CardHeader title={t("Change password")} description={t("Changing your password signs out every other session.")} />
        <CardBody>
          <ActionForm action={changePasswordAction} resetOnSuccess className="grid max-w-md gap-3">
            <Field label={t("Current password")} name="currentPassword"><Input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" required /></Field>
            <Field label={t("New password")} name="newPassword" hint={t("At least 10 characters. A few unrelated words works well.")}><Input id="newPassword" name="newPassword" type="password" autoComplete="new-password" required minLength={10} /></Field>
            <Field label={t("Confirm new password")} name="confirmPassword"><Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" required /></Field>
            <div><SubmitButton pendingLabel={t("Changing…")}>{t("Change password")}</SubmitButton></div>
          </ActionForm>
        </CardBody>
      </Card>
      <Card>
        <CardHeader
          title={t("Where you're signed in")}
          actions={sessions.length > 1 ? <form action={signOutOtherSessionsAction}><Button type="submit" size="sm">{t("Sign out other sessions")}</Button></form> : null}
        />
        <ul className="divide-y divide-border">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="flex items-center gap-3">
                <Monitor className="h-4 w-4 text-subtle" />
                <span>
                  <span className="font-medium">{device(t, s.userAgent)}</span>{s.id === ctx.sessionId ? <Badge tone="success" className="ms-2">{t("This device")}</Badge> : null}
                  <span className="block text-xs text-subtle">{t("{ip} · last active {time}", { ip: s.ip ?? t("Unknown IP"), time: formatDateTime(s.lastSeenAt ?? s.createdAt, tz) })}</span>
                </span>
              </span>
              {s.id !== ctx.sessionId ? <form action={revokeSessionAction}><input type="hidden" name="sessionId" value={s.id} /><Button type="submit" size="sm" variant="ghost">{t("Sign out")}</Button></form> : null}
            </li>
          ))}
        </ul>
        <CardBody className="border-t border-border">
          <form action={logoutEverywhereAction}><Button type="submit" variant="danger" size="sm">{t("Sign out everywhere, including here")}</Button></form>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("Two-step verification")} />
        <CardBody><p className="text-sm text-muted">{t("Not available yet. Your account is ready for it (the data model supports MFA), and it will appear here when released.")}</p></CardBody>
      </Card>
    </div>
  );
}
