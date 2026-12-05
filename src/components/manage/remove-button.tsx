"use client";

import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { ActionForm, SubmitButton } from "@/components/ui/form-client";
import { useT } from "@/i18n/client";
import { removeManagedAction } from "@/app/(app)/manage/actions";

export function RemoveButton({ resource, id, name, label, description, requireReason }: { resource: string; id: string; name: string; label: string; description: string; requireReason: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={(e) => { e.currentTarget.focus(); setOpen(true); }} aria-haspopup="dialog" className="inline-flex min-h-11 items-center gap-2 rounded-sm border border-danger/30 px-3 text-sm font-medium text-danger hover:bg-danger-soft"><Trash2 className="h-4 w-4" />{label}</button>
    {open ? <Dialog label={label} onClose={() => setOpen(false)} className="px-4 pt-[12dvh]">
      <div className="mx-auto max-w-md rounded-lg border border-border bg-surface p-5 shadow-pop">
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{t("{action}: {name}", { action: label, name })}</h2><button type="button" onClick={() => setOpen(false)} className="flex h-11 w-11 shrink-0 items-center justify-center" aria-label={t("Close")}><X className="h-5 w-5" /></button></div>
        <p className="mb-4 text-sm text-muted">{description}</p>
        <ActionForm action={removeManagedAction} className="space-y-4">
          <input type="hidden" name="resource" value={resource} /><input type="hidden" name="recordId" value={id} />
          {requireReason ? <label className="block space-y-2 text-sm font-medium"><span>{t("Reason")}</span><textarea name="reason" required minLength={3} maxLength={500} rows={3} className="w-full rounded-sm border border-border bg-surface p-3 text-base" /></label> : null}
          <div className="flex flex-wrap gap-3"><SubmitButton variant="danger" size="lg" pendingLabel={t("Saving…")}>{label}</SubmitButton><button type="button" onClick={() => setOpen(false)} className="min-h-11 rounded-sm border border-border px-4 text-sm font-medium">{t("Keep this record")}</button></div>
        </ActionForm>
      </div>
    </Dialog> : null}
  </>;
}
