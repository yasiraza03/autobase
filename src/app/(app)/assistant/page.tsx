import type { Metadata } from "next";
import Link from "next/link";
import { Bot, MessageSquarePlus, Send } from "lucide-react";
import { pageData } from "@/server/page-data";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { PageHeader } from "@/components/ui/misc";
import { getT } from "@/i18n/server";
import { requireTenant } from "@/server/context";
import { history, type AssistantBlock, type AssistantReply } from "@/server/modules/assistant/service";
import { ASSISTANT_EXAMPLES } from "@/server/modules/assistant/intents";
import { msg } from "@/i18n/msg";
import { askAction, askSuggestionAction, decideAssistantAction, newConversationAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Parts assistant") };
}

const ACTION_STATUS: Record<string, string> = { proposed: msg("Proposed"), confirmed: msg("Confirmed"), rejected: msg("Dismissed") };

async function Blocks({ blocks }: { blocks: AssistantBlock[] }) {
  const t = await getT();
  return (
    <>
      {blocks.map((b, i) => {
        if (b.type === "table") {
          return (
            <div key={i} className="mt-2 overflow-x-auto rounded-md border border-border bg-surface">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-border bg-surface-2 text-start text-xs text-muted">{b.columns.map((c) => <th key={c} className="px-3 py-1.5 font-medium">{c}</th>)}</tr></thead>
                <tbody>
                  {b.rows.map((r, ri) => (
                    <tr key={ri} className="border-b border-border last:border-0">
                      {r.map((cell, ci) => <td key={ci} className="px-3 py-1.5 tabular">{ci === 0 && b.links?.[ri] ? <Link href={b.links[ri]!} className="font-medium text-accent hover:underline">{cell}</Link> : cell ?? "—"}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (b.type === "list") {
          return (
            <ul key={i} className="mt-2 space-y-1">
              {b.items.map((it, ii) => (
                <li key={ii} className="flex flex-wrap items-center gap-2 text-sm">
                  {it.href ? <Link href={it.href} className="font-medium text-accent hover:underline">{it.label}</Link> : <span className="font-medium">{it.label}</span>}
                  {it.badge ? <Badge tone={it.tone ?? "neutral"}>{it.badge}</Badge> : null}
                  {it.meta ? <span className="text-xs text-muted">{it.meta}</span> : null}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <div key={i} className="mt-2 flex flex-wrap gap-1.5">
            {b.items.map((s) => (
              <form key={s} action={askSuggestionAction}>
                <input type="hidden" name="question" value={s} />
                <button className="rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted hover:border-accent hover:text-accent">{t(s)}</button>
              </form>
            ))}
          </div>
        );
      })}
    </>
  );
}

async function ActionCard({ action }: { action: NonNullable<AssistantReply["action"]> }) {
  const t = await getT();
  return (
    <div className="mt-3 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">
      <div className="font-medium">{t("Proposed: {summary}", { summary: action.summary })}</div>
      {action.status === "proposed" ? (
        <form action={decideAssistantAction} className="mt-2 flex gap-2">
          <input type="hidden" name="actionId" value={action.id} />
          <Button type="submit" name="decision" value="confirm" size="sm" variant="primary">{t("Create drafts")}</Button>
          <Button type="submit" name="decision" value="reject" size="sm" variant="secondary">{t("Dismiss")}</Button>
        </form>
      ) : <div className="mt-1 text-xs text-muted">{t("Status: {status}", { status: ACTION_STATUS[action.status] ? t(ACTION_STATUS[action.status]) : action.status })}</div>}
      <p className="mt-2 text-xs text-muted">{t("Nothing is created until you confirm. Drafts can be edited before ordering.")}</p>
    </div>
  );
}

export default async function AssistantPage() {
  const ctx = await requireTenant("assistant.use");
  const t = await getT();
  const msgs = await pageData(ctx, (tx) => history(tx, ctx));
  return (
    <div className="flex h-[calc(100dvh-8rem)] flex-col">
      <PageHeader
        title={t("Parts assistant")}
        description={t("Ask about compatibility, stock, prices, slow movers and sales. Answers come only from your recorded data — it never guesses fitment and can't change anything without your confirmation.")}
        actions={msgs.length ? <form action={newConversationAction}><Button type="submit" size="sm"><MessageSquarePlus className="h-4 w-4" /> {t("New conversation")}</Button></form> : null}
      />
      <Card className="flex min-h-0 flex-1 flex-col">
        <div className="scrollbar-thin flex min-h-0 flex-1 flex-col-reverse overflow-y-auto p-4">
          <div className="space-y-4">
            {msgs.length === 0 ? (
              <div className="py-10 text-center">
                <Bot className="mx-auto h-10 w-10 text-subtle" />
                <p className="mt-3 text-sm text-muted">{t("Try one of these:")}</p>
                <Blocks blocks={[{ type: "suggestions", items: ASSISTANT_EXAMPLES }]} />
              </div>
            ) : null}
            {msgs.map((m) =>
              m.role === "user" ? (
                <div key={m.id} className="flex justify-end"><div className="max-w-[80%] rounded-2xl rounded-ee-sm bg-ink px-4 py-2 text-sm text-ink-fg">{m.content}</div></div>
              ) : (
                <div key={m.id} className="flex gap-3">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent"><Bot className="h-4 w-4" /></div>
                  <div className="min-w-0 max-w-[90%] flex-1">
                    <p className="text-sm">{m.content}</p>
                    {m.payload?.blocks?.length ? <Blocks blocks={m.payload.blocks} /> : null}
                    {m.payload?.action ? <ActionCard action={m.payload.action} /> : null}
                  </div>
                </div>
              ),
            )}
          </div>
        </div>
        <ActionForm action={askAction} resetOnSuccess className="border-t border-border p-3">
          <div className="flex gap-2">
            <Input name="question" required minLength={2} maxLength={500} autoFocus autoComplete="off" placeholder={t("e.g. Which brake pads fit Suzuki Mehran 2015?")} aria-label={t("Ask the assistant")} />
            <SubmitButton pendingLabel={t("Thinking…")}><Send className="h-4 w-4 rtl:-scale-x-100" /> {t("Ask")}</SubmitButton>
          </div>
        </ActionForm>
      </Card>
    </div>
  );
}
