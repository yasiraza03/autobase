import { index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, ts } from "./_shared";
import { tenants, users } from "./identity";

const tenantId = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" });

export const assistantSessions = pgTable(
  "assistant_sessions",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title"),
    createdAt: createdAt(),
  },
  (t) => [index("assistant_sessions_user_idx").on(t.tenantId, t.userId)],
);

export const assistantMessages = pgTable(
  "assistant_messages",
  {
    id: id(),
    tenantId: tenantId(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => assistantSessions.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: text("content").notNull(),
    intent: text("intent"),
    payload: jsonb("payload"),
    createdAt: createdAt(),
  },
  (t) => [index("assistant_messages_session_idx").on(t.sessionId, t.createdAt)],
);

/** Mutations proposed by the assistant. Nothing executes until a user confirms. */
export const assistantActions = pgTable(
  "assistant_actions",
  {
    id: id(),
    tenantId: tenantId(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => assistantSessions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    payload: jsonb("payload").notNull(),
    status: text("status").notNull().default("proposed"),
    result: jsonb("result"),
    createdAt: createdAt(),
    decidedAt: ts("decided_at"),
  },
  (t) => [index("assistant_actions_session_idx").on(t.sessionId)],
);

export const savedSearches = pgTable(
  "saved_searches",
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    scope: text("scope").notNull(),
    query: jsonb("query").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("saved_searches_user_idx").on(t.tenantId, t.userId)],
);
