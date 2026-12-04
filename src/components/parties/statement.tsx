import { Money } from "@/components/ui/misc";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDateTime } from "@/lib/dates";
import type { StatementLine } from "@/server/modules/finance/ledger";

const ENTRY: Record<string, string> = {
  opening_balance: "Opening balance", sale: "Sale", payment: "Payment", sale_return: "Return", sale_void: "Void", purchase: "Goods received", purchase_return: "Return to supplier", adjustment: "Adjustment", refund: "Refund",
};

/** Operational subledger statement (not an audited accounting statement). */
export function Statement({ lines, tz, debitLabel, creditLabel }: { lines: StatementLine[]; tz: string; debitLabel: string; creditLabel: string }) {
  if (lines.length === 0) return <p className="px-5 py-6 text-sm text-subtle">No transactions yet.</p>;
  return (
    <Table>
      <THead><tr><Th>Date</Th><Th>Entry</Th><Th className="text-right">{debitLabel}</Th><Th className="text-right">{creditLabel}</Th><Th className="text-right">Balance</Th></tr></THead>
      <TBody>
        {lines.map((l) => (
          <Tr key={l.id}>
            <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(l.occurred_at, tz)}</Td>
            <Td>{ENTRY[l.entry_type] ?? l.entry_type}{l.memo ? <div className="text-xs text-subtle">{l.memo}</div> : null}</Td>
            <Td className="text-right">{Number(l.debit) ? <Money value={l.debit} /> : null}</Td>
            <Td className="text-right">{Number(l.credit) ? <Money value={l.credit} /> : null}</Td>
            <Td className="text-right font-medium"><Money value={l.running_balance} /></Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}
