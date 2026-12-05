import { Badge, type Tone } from "@/components/ui/badge";
import { msg } from "@/i18n/msg";
import { getT } from "@/i18n/server";

const PO: Record<string, { label: string; tone: Tone }> = {
  draft: { label: msg("Draft"), tone: "neutral" },
  ordered: { label: msg("Ordered"), tone: "info" },
  partially_received: { label: msg("Partially received"), tone: "warning" },
  received: { label: msg("Received"), tone: "success" },
  cancelled: { label: msg("Cancelled"), tone: "neutral" },
};

export async function PoStatus({ status }: { status: string }) {
  const t = await getT();
  const s = PO[status] ?? { label: status, tone: "neutral" as Tone };
  return <Badge tone={s.tone}>{t(s.label)}</Badge>;
}
