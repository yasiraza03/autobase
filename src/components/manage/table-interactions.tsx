"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode, type KeyboardEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { useT } from "@/i18n/client";
import { manageResource } from "@/lib/manage-resources";
import { cn } from "@/lib/text";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ReferencePicker } from "./reference-picker";

type Selection = { resource: string; ids: Set<string>; pageIds: Set<string>; toggle: (id: string) => void; register: (id: string) => () => void; toggleAll: () => void };
const SelectionContext = createContext<Selection | null>(null);
const HeaderContext = createContext(false);
export type SelectionCapabilities = { remove: boolean; write: boolean; export: boolean; price: boolean; cost: boolean };

export function TableSelection({ resource, capabilities, children }: { resource: string; capabilities: SelectionCapabilities; children: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const [ids, setIds] = useState(new Set<string>());
  const [pageIds, setPageIds] = useState(new Set<string>());
  const registrations = useRef(new Map<string, number>());
  const [operation, setOperation] = useState("");
  const [reason, setReason] = useState("");
  const [priceField, setPriceField] = useState("retailPrice");
  const [priceMode, setPriceMode] = useState("percent");
  const [priceValue, setPriceValue] = useState("");
  const [updateField, setUpdateField] = useState("");
  const [updateValue, setUpdateValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const metadata = manageResource(resource)!;
  const editableFields = metadata.fields.filter((f) => !f.createOnly && f.type !== "items" && (!f.permission || (f.permission === "products.view_cost" && capabilities.cost)) && (resource !== "products" || !["retailPrice", "wholesalePrice", "costPrice"].includes(f.key) || capabilities.price));
  const field = editableFields.find((f) => f.key === updateField) ?? editableFields[0];
  const toggle = useCallback((id: string) => setIds((previous) => { const next = new Set(previous); if (next.has(id)) next.delete(id); else if (next.size < 100) next.add(id); return next; }), []);
  const register = useCallback((id: string) => {
    registrations.current.set(id, (registrations.current.get(id) ?? 0) + 1);
    setPageIds(new Set(registrations.current.keys()));
    return () => {
      const count = (registrations.current.get(id) ?? 1) - 1;
      if (count > 0) registrations.current.set(id, count); else registrations.current.delete(id);
      setPageIds(new Set(registrations.current.keys()));
      if (!count) setIds((previous) => { const next = new Set(previous); next.delete(id); return next; });
    };
  }, []);
  const toggleAll = useCallback(() => setIds((previous) => [...pageIds].every((id) => previous.has(id)) ? new Set() : new Set([...pageIds].slice(0, 100))), [pageIds]);
  const context = useMemo(() => ({ resource, ids, pageIds, toggle, register, toggleAll }), [resource, ids, pageIds, toggle, register, toggleAll]);
  const labels: Record<string, string> = { archive: t("Archive selected"), restore: t("Restore selected"), delete: t("Delete selected"), cancel: t("Cancel selected"), reverse: t("Undo selected"), reject: t("Reject selected"), disable: t("Disable selected"), price: t("Change prices"), place: t("Place orders"), receive: t("Receive selected"), post: t("Post counts"), enable: t("Enable selected"), update: t("Edit selected") };
  const remove = metadata.removal ?? "delete";
  const needsReason = operation === "reverse" || operation === "reject" || (operation === "cancel" && resource === "sales") || (operation === "update" && ["inventory", "stock-adjustments"].includes(resource));
  const start = (action: string) => { setOperation(action); setReason(""); setError(""); setMessage(""); setUpdateValue(""); };
  async function run(action: string) {
    if (!ids.size || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const values = action === "price" ? { field: priceField, mode: priceMode, value: priceValue } : action === "update" && field ? { [field.key]: field.type === "checkbox" ? updateValue === "true" : updateValue, ...(needsReason ? { notes: reason } : {}) } : undefined;
      const response = await fetch(`/api/v1/${resource}/batch`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ operation: action, ids: [...ids], reason, values }) });
      if (!response.ok) { const failure = await response.json(); throw new Error(failure.error?.message ?? t("The changes could not be saved. Please try again.")); }
      if (action === "export") {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement("a"); link.href = url; link.download = `${resource}.csv`; link.click(); URL.revokeObjectURL(url);
      } else {
        setMessage(t("Updated {n} selected records.", { n: ids.size })); setIds(new Set()); router.refresh();
      }
      setOperation("");
    } catch (failure) { setError(failure instanceof Error ? failure.message : t("The changes could not be saved. Please try again.")); }
    finally { setBusy(false); }
  }
  return <SelectionContext.Provider value={context}>
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-2/40 px-4 py-3 text-sm" aria-label={t("Batch actions")}>
        <label className="flex min-h-11 cursor-pointer items-center gap-2"><input type="checkbox" checked={pageIds.size > 0 && [...pageIds].every((id) => ids.has(id))} onChange={toggleAll} aria-label={t("Select all on this page")} className="h-4 w-4 accent-[var(--accent)]" /><span>{t("{n} selected", { n: ids.size })}</span></label>
        {ids.size ? <>
          <ButtonLink href={`/manage/${resource}/selection?${new URLSearchParams({ ids: [...ids].join(",") })}`}>{t("View selected")}</ButtonLink>
          {capabilities.export ? <Button disabled={busy} onClick={() => void run("export")}>{t("Download selected")}</Button> : null}
          {!metadata.readOnly && capabilities.write && resource !== "team" && editableFields.length ? <Button onClick={() => start("update")}>{t("Edit selected")}</Button> : null}
          {!metadata.readOnly && capabilities.remove ? <Button onClick={() => start(remove)}>{labels[remove]}</Button> : null}
          {!metadata.readOnly && capabilities.write && metadata.removal === "archive" ? <Button onClick={() => start("restore")}>{t("Restore selected")}</Button> : null}
          {capabilities.price && resource === "products" ? <Button onClick={() => start("price")}>{t("Change prices")}</Button> : null}
          {capabilities.write && resource === "purchases" ? <Button onClick={() => start("place")}>{t("Place orders")}</Button> : null}
          {capabilities.write && resource === "transfers" ? <Button onClick={() => start("receive")}>{t("Receive selected")}</Button> : null}
          {capabilities.write && resource === "counts" ? <Button onClick={() => start("post")}>{t("Post counts")}</Button> : null}
          <Button variant="ghost" onClick={() => setIds(new Set())}>{t("Clear selection")}</Button>
        </> : <span className="text-muted">{t("Select records to view, download or change them together.")}</span>}
        <span className="sr-only" role="status">{message}</span>
      </div>
      {message ? <p role="status" className="p-3 text-sm text-success">{message}</p> : null}
      {error && !operation ? <p role="alert" className="p-3 text-sm text-danger">{error}</p> : null}
      {children}
    </div>
    {operation ? <Dialog label={labels[operation] ?? t("Confirm changes")} onClose={() => { if (!busy) setOperation(""); }}>
      <div className="mx-auto mt-[10vh] w-[min(92vw,32rem)] space-y-4 rounded-lg border border-border bg-surface p-5 shadow-xl">
        <h2 className="text-lg font-semibold">{labels[operation]}</h2>
        <p className="text-sm text-muted">{t("Apply this action to {n} selected records? If any record cannot be changed, none of the changes will be saved.", { n: ids.size })}</p>
        {operation === "price" ? <div className="grid gap-3">
          <label className="space-y-1 text-sm"><span>{t("Price")}</span><select className="h-11 w-full rounded-sm border border-border bg-surface px-3" value={priceField} onChange={(e) => setPriceField(e.target.value)}><option value="retailPrice">{t("Retail price")}</option><option value="wholesalePrice">{t("Wholesale price")}</option>{capabilities.cost ? <option value="costPrice">{t("Cost price")}</option> : null}</select></label>
          <label className="space-y-1 text-sm"><span>{t("Change")}</span><select className="h-11 w-full rounded-sm border border-border bg-surface px-3" value={priceMode} onChange={(e) => setPriceMode(e.target.value)}><option value="percent">{t("By percent (±)")}</option><option value="set">{t("Set to exactly")}</option></select></label>
          <label className="space-y-1 text-sm"><span>{t("Value")}</span><input className="h-11 w-full rounded-sm border border-border bg-surface px-3" inputMode="decimal" value={priceValue} onChange={(e) => setPriceValue(e.target.value)} /></label>
        </div> : null}
        {operation === "update" && field ? <div className="grid gap-3"><label className="space-y-1 text-sm"><span>{t("Field to change")}</span><select className="h-11 w-full rounded-sm border border-border bg-surface px-3" value={field.key} onChange={(e) => { setUpdateField(e.target.value); setUpdateValue(""); }}>{editableFields.map((option) => <option key={option.key} value={option.key}>{t(option.label)}</option>)}</select></label>
          {field.relation ? <div><p className="mb-1 text-sm">{t("New value")}</p><ReferencePicker key={field.key} resource={field.relation} name="batchReference" label={t("New value")} required={field.required} onSelect={(record) => setUpdateValue(record?.id ?? "")} /></div>
            : <label className="space-y-1 text-sm"><span>{t("New value")}</span>{field.choices || field.type === "checkbox" ? <select className="h-11 w-full rounded-sm border border-border bg-surface px-3" value={updateValue} onChange={(e) => setUpdateValue(e.target.value)}><option value="">{t("Choose a value")}</option>{field.type === "checkbox" ? <><option value="true">{t("Yes")}</option><option value="false">{t("No")}</option></> : field.choices!.map((option) => <option key={option.value} value={option.value}>{t(option.label)}</option>)}</select> : <input className="h-11 w-full rounded-sm border border-border bg-surface px-3" type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"} inputMode={field.type === "money" ? "decimal" : undefined} value={updateValue} onChange={(e) => setUpdateValue(e.target.value)} />}</label>}
        </div> : null}
        {needsReason ? <label className="block space-y-1 text-sm"><span>{t("Reason")}</span><textarea required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-24 w-full rounded-sm border border-border bg-surface p-3" /></label> : null}
        {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
        <div className="flex flex-wrap gap-3"><Button variant={["price", "restore", "update"].includes(operation) ? "primary" : "danger"} size="lg" disabled={busy || (needsReason && reason.trim().length < 3) || (operation === "price" && !priceValue.trim()) || (operation === "update" && field?.required && !updateValue.trim())} onClick={() => void run(operation)}>{busy ? t("Saving…") : t("Confirm changes")}</Button><Button size="lg" disabled={busy} onClick={() => setOperation("")}>{t("Cancel")}</Button></div>
      </div>
    </Dialog> : null}
  </SelectionContext.Provider>;
}

export function RowSelection({ id, label }: { id: string; label?: string }) {
  const selection = useContext(SelectionContext);
  const t = useT();
  const register = selection?.register;
  useEffect(() => register?.(id), [register, id]);
  if (!selection) return null;
  return <input type="checkbox" data-record-id={id} checked={selection.ids.has(id)} onChange={() => selection.toggle(id)} aria-label={label ? t("Select {name}", { name: label }) : t("Select record")} className="h-4 w-4 cursor-pointer accent-[var(--accent)]" />;
}

export function InteractiveHead({ children }: { children: ReactNode }) {
  return <HeaderContext.Provider value={true}><thead className="border-b border-border bg-surface-2/50 text-start font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-subtle">{children}</thead></HeaderContext.Provider>;
}

export function InteractiveRow({ className, href, recordId, recordLabel, children, ...props }: ComponentProps<"tr"> & { href?: string; recordId?: string; recordLabel?: string }) {
  const ref = useRef<HTMLTableRowElement>(null);
  const selection = useContext(SelectionContext);
  const header = useContext(HeaderContext);
  const t = useT();
  const router = useRouter();
  const [detected, setDetected] = useState<{ href?: string; id?: string; label?: string }>({});
  const [snapshot, setSnapshot] = useState<{ label: string; value: string }[] | null>(null);
  useEffect(() => {
    if (header) return;
    const link = ref.current?.querySelector<HTMLAnchorElement>('a[href^="/"]:not([download])');
    const target = href ?? link?.getAttribute("href") ?? undefined;
    const id = recordId ?? (target ? new URL(target, window.location.origin).searchParams.get("id") ?? target.split("?")[0].split("/").at(-1) : undefined);
    setDetected({ href: target, id, label: link?.textContent?.trim() });
  }, [href, recordId, header, children]);
  const target = href ?? detected.href;
  const id = recordId ?? detected.id;
  const navigate = (event: MouseEvent<HTMLTableRowElement> | KeyboardEvent) => {
    if (header || event.defaultPrevented) return;
    if ((event.target as HTMLElement).closest("a,button,input,select,textarea,label,summary,[role=button]")) return;
    if (window.getSelection()?.toString()) return;
    if (target) {
      if (event.ctrlKey || event.metaKey) window.open(target, "_blank", "noopener,noreferrer"); else router.push(target);
    } else {
      const headings = Array.from(ref.current?.closest("table")?.tHead?.rows[0]?.cells ?? []).map((cell) => cell.textContent?.trim() ?? "");
      setSnapshot(Array.from(ref.current?.cells ?? []).map((cell, index) => ({ label: headings[index] || t("Details"), value: cell.textContent?.trim() || "—" })));
    }
  };
  return <><tr {...props} ref={ref} className={cn("border-b border-border last:border-0 transition-colors hover:bg-surface-2/60", !header && "cursor-pointer focus-visible:outline-2 focus-visible:outline-accent", id && selection?.ids.has(id) && "bg-accent/5", className)} tabIndex={!header ? 0 : undefined} aria-label={!header ? t("Open record details") : undefined} onClick={navigate} onKeyDown={(event) => { if (event.key === "Enter" && event.target === event.currentTarget) { navigate(event); event.preventDefault(); } }}>
    {selection ? header ? <th className="w-12 px-4 py-2"><input type="checkbox" checked={selection.pageIds.size > 0 && [...selection.pageIds].every((value) => selection.ids.has(value))} onChange={selection.toggleAll} aria-label={t("Select all rows")} className="h-4 w-4 accent-[var(--accent)]" /></th> : <td className="w-12 px-4 py-3">{id ? <RowSelection id={id} label={recordLabel ?? detected.label} /> : null}</td> : null}
    {children}
  </tr>{snapshot ? <RowSnapshot fields={snapshot} onClose={() => setSnapshot(null)} /> : null}</>;
}

function RowSnapshot({ fields, onClose }: { fields: { label: string; value: string }[]; onClose: () => void }) {
  const t = useT();
  // Portals keep modal markup outside the table's strict row structure.
  return createPortal(<Dialog label={t("Row details")} onClose={onClose}><div className="mx-auto my-[8vh] w-[min(92vw,40rem)] space-y-5 rounded-lg border border-border bg-surface p-5 shadow-xl"><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{t("Row details")}</h2><Button onClick={onClose}>{t("Close")}</Button></div><dl className="grid gap-4 sm:grid-cols-2">{fields.map((field, index) => <div key={index} className="min-w-0"><dt className="text-sm text-muted">{field.label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-sm">{field.value}</dd></div>)}</dl></div></Dialog>, document.body);
}
