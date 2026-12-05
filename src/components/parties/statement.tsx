import { Money } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDateTime } from "@/lib/dates";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";
import type { T } from "@/i18n/translate";
import type { StatementLine } from "@/server/modules/finance/ledger";

const ENTRY: Record<string, string> = {
  opening_balance: msg("Opening balance"),
  sale: msg("Sale"),
  payment: msg("Payment"),
  sale_return: msg("Return"),
  sale_void: msg("Bill cancelled"),
  purchase: msg("Stock received"),
  purchase_return: msg("Return to supplier"),
  adjustment: msg("Correction"),
  refund: msg("Refund"),
};

/**
 * Ledger memos are stored in English with document numbers in them
 * ("Payment PAY-0001 · cheque 42"). Match the known shapes and translate them,
 * keeping numbers and references as they are. Unknown memos are shown as stored.
 */
const MEMOS: [RegExp, string, string[]][] = [
  [/^Opening balance$/, msg("Opening balance"), []],
  [/^Payment (\S+) · (.+)$/, msg("Payment {number} · {reference}"), ["number", "reference"]],
  [/^Payment (\S+)$/, msg("Payment {number}"), ["number"]],
  [/^(\S+) for (\S+) · inv (.+)$/, msg("{receipt} for {order} · bill {invoice}"), ["receipt", "order", "invoice"]],
  [/^(\S+) for (\S+)$/, msg("{receipt} for {order}"), ["receipt", "order"]],
  [/^Return (\S+) \((\S+)\)$/, msg("Return {number} ({sale})"), ["number", "sale"]],
  [/^Return (\S+)$/, msg("Return {number}"), ["number"]],
  [/^Sale (\S+)$/, msg("Bill {number}"), ["number"]],
  [/^Paid at sale (\S+)$/, msg("Paid on bill {number}"), ["number"]],
  [/^Void (\S+)$/, msg("Cancelled bill {number}"), ["number"]],
  [/^Refund on void (\S+)$/, msg("Refund for cancelled bill {number}"), ["number"]],
  [/^Refund (\S+)$/, msg("Refund {number}"), ["number"]],
];

function memoText(memo: string, t: T): string {
  for (const [re, template, names] of MEMOS) {
    const m = re.exec(memo);
    if (m) return t(template, Object.fromEntries(names.map((n, i) => [n, m[i + 1]])));
  }
  return memo;
}

/** Operational subledger statement (not an audited accounting statement). */
export async function Statement({ lines, tz, debitLabel, creditLabel, resource }: { lines: StatementLine[]; tz: string; debitLabel: string; creditLabel: string; resource: "customer-ledger" | "supplier-ledger" }) {
  const t = await getT();
  if (lines.length === 0) return <p className="px-5 py-6 text-sm text-subtle">{t("Nothing here yet.")}</p>;
  return (
    <Table resource={resource}>
      <THead><Tr><Th>{t("Date")}</Th><Th>{t("What happened")}</Th><Th className="text-end">{debitLabel}</Th><Th className="text-end">{creditLabel}</Th><Th className="text-end">{t("Balance")}</Th></Tr></THead>
      <TBody>
        {lines.map((l) => (
          <Tr key={l.id} recordId={l.id} href={`/manage/${resource}?id=${l.id}`}>
            <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(l.occurred_at, tz)}</Td>
            <Td>{ENTRY[l.entry_type] ? t(ENTRY[l.entry_type]) : l.entry_type}{l.memo ? <div className="text-xs text-subtle">{memoText(l.memo, t)}</div> : null}</Td>
            <Td className="text-end">{Number(l.debit) ? <Money value={l.debit} /> : null}</Td>
            <Td className="text-end">{Number(l.credit) ? <Money value={l.credit} /> : null}</Td>
            <Td className="text-end font-medium"><Money value={l.running_balance} /></Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}
