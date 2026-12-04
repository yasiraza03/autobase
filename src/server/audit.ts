import "server-only";
import { auditLogs } from "@/db/schema";
import type { Executor } from "@/db/client";

export type AuditEntry = {
  tenantId: string | null;
  actorUserId: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  summary?: string;
  data?: Record<string, unknown>;
  ip?: string | null;
};

/** Never put passwords, tokens or full card/bank numbers into `data`. */
export async function audit(tx: Executor, entry: AuditEntry): Promise<void> {
  await tx.insert(auditLogs).values({
    tenantId: entry.tenantId,
    actorUserId: entry.actorUserId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    summary: entry.summary,
    data: entry.data,
    ip: entry.ip ?? null,
  });
}
