import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { desc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { withTenant } from "@/db/tenant";
import { authTokens, fitmentReviews, mailOutbox, users } from "@/db/schema";
import { createModel, createManufacturer, createPart, listGenerations, listVariants } from "@/server/modules/catalog/service";
import { addEvidence, createFitment, disputeFitment, resolveDispute, reviewFitment } from "@/server/modules/catalog/fitment";
import { compatibilityForVehicle, intelligenceSearch } from "@/server/modules/catalog/search";
import { codeFromMail } from "../support/mail";
import { createTestTenant, errorOf, makeProduct, setupTestDb, type TestTenant } from "../support/db";
import { login, registerUser, requestPasswordReset, resendVerification, resetPassword, verifyEmailCode } from "@/server/auth/service";
import { validateSessionToken } from "@/server/auth/sessions";

let db: Db;
let close: () => Promise<void>;
let t: TestTenant;

beforeAll(async () => {
  ({ db, close } = await setupTestDb());
  t = await createTestTenant(db);
});
afterAll(() => close());

describe("fitment workflow (Journeys B & G)", () => {
  it("creates, verifies with evidence, disputes and resolves with full history", async () => {
    const ctx = t.owner;
    const mf = await withTenant(ctx, (tx) => createManufacturer(tx, ctx, { name: "Testmoto" }));
    const model = await withTenant(ctx, (tx) => createModel(tx, ctx, { manufacturerId: mf.id, categoryCode: "motorcycle", name: "TM125" }));
    const [gen] = await withTenant(ctx, (tx) => listGenerations(tx, model.id));
    const [variant] = await withTenant(ctx, (tx) => listVariants(tx, gen.id));
    const part = await withTenant(ctx, (tx) => createPart(tx, ctx, { name: "Clutch friction plate", aliasesEn: "clutch plate", aliasesRomanUr: "clutch plate set" }));
    const product = await makeProduct(ctx, { partId: part.id, name: "Brand X clutch plate" }, { warehouseId: t.warehouseId, qty: 4, unitCost: "800" });

    const f = await withTenant(ctx, (tx) => createFitment(tx, ctx, { partId: part.id, variantId: variant.id, fitmentType: "direct", yearFrom: 2018, yearTo: 2024 }));
    expect(f.status).toBe("unverified");

    let compat = await withTenant(ctx, (tx) => compatibilityForVehicle(tx, ctx, { modelId: model.id, year: 2020 }));
    expect(compat).toHaveLength(1);
    expect(compat[0].products[0].tier).toBe("unverified");
    expect(compat[0].products[0].id).toBe(product.id);
    expect(await withTenant(ctx, (tx) => compatibilityForVehicle(tx, ctx, { modelId: model.id, year: 2010 }))).toHaveLength(0);

    expect(await errorOf(withTenant(ctx, (tx) => reviewFitment(tx, ctx, f.id, "verified", "Looks right")))).toMatch(/evidence/);
    await withTenant(ctx, (tx) => addEvidence(tx, ctx, f.id, { kind: "physical_verification", description: "Fitted on customer bike, engaged correctly" }));
    await withTenant(ctx, (tx) => reviewFitment(tx, ctx, f.id, "verified", "Physically checked"));
    compat = await withTenant(ctx, (tx) => compatibilityForVehicle(tx, ctx, { modelId: model.id }));
    expect(compat[0].products[0].tier).toBe("verified_fit");

    const cashier = await t.as("salesperson");
    const dispute = await withTenant(cashier, (tx) => disputeFitment(tx, cashier, f.id, { reason: "does_not_fit", details: "Customer says plate is too thick" }));
    compat = await withTenant(ctx, (tx) => compatibilityForVehicle(tx, ctx, { modelId: model.id }));
    expect(compat[0].status).toBe("disputed");
    expect(compat[0].products[0].tier).toBe("disputed");
    expect(await errorOf(withTenant(cashier, (tx) => resolveDispute(tx, cashier, dispute.id, "dismissed", "fine")))).toMatch(/permission/);
    await withTenant(ctx, (tx) => resolveDispute(tx, ctx, dispute.id, "upheld", "Confirmed wrong thickness"));
    expect(await withTenant(ctx, (tx) => compatibilityForVehicle(tx, ctx, { modelId: model.id }))).toHaveLength(0);

    const hist = await db.select().from(fitmentReviews).where(eq(fitmentReviews.fitmentId, f.id)).orderBy(desc(fitmentReviews.createdAt));
    expect(hist.map((h) => h.action).reverse()).toEqual(["created", "evidence_added", "verified", "disputed", "dispute_resolved"]);
    expect(hist[0].toStatus).toBe("rejected");

    const search = await withTenant(ctx, (tx) => intelligenceSearch(tx, ctx, "testmoto tm125 clutch plate"));
    expect(search.interpretation.vehicle?.modelId).toBe(model.id);
    expect(search.parts[0].id).toBe(part.id);
  });
});

describe("authentication", () => {
  const meta = { ip: "203.0.113.5", userAgent: "vitest" };

  it("registers, confirms the email with a code, logs in and blocks unverified login", async () => {
    await registerUser({ fullName: "Asad Khan", email: "Asad@Example.test", password: "correct horse battery", confirmPassword: "correct horse battery", acceptTerms: true }, meta);
    const [u] = await db.select().from(users).where(sql`lower(email) = 'asad@example.test'`);
    expect(u.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await errorOf(login({ email: "asad@example.test", password: "correct horse battery" }, meta))).toMatch(/verify/);
    const code = await codeFromMail(db, "asad@example.test", /verification code/);
    const wrong = code === "000000" ? "111111" : "000000";
    expect(await verifyEmailCode({ email: "asad@example.test", code: wrong }, meta)).toBeNull();
    expect(await verifyEmailCode({ email: "asad@example.test", code }, meta)).toBe(u.id);
    expect(await verifyEmailCode({ email: "asad@example.test", code }, meta)).toBeNull(); // single use
    const s = await login({ email: "ASAD@example.test", password: "correct horse battery", remember: true }, meta);
    const v = await validateSessionToken(s.token);
    expect(v?.user.email).toBe("asad@example.test");
  });

  it("kills a code after 5 wrong guesses and cancels old codes when a new one is sent", async () => {
    await registerUser({ fullName: "Bina", email: "bina@example.test", password: "correct horse battery", confirmPassword: "correct horse battery", acceptTerms: true }, { ...meta, ip: "203.0.113.20" });
    const first = await codeFromMail(db, "bina@example.test", /verification code/);
    const wrong = first === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) expect(await verifyEmailCode({ email: "bina@example.test", code: wrong }, { ...meta, ip: `203.0.113.${30 + i}` })).toBeNull();
    expect(await verifyEmailCode({ email: "bina@example.test", code: first }, meta)).toBeNull(); // locked out
    await resendVerification("bina@example.test", meta);
    const second = await codeFromMail(db, "bina@example.test", /verification code/);
    if (second !== first) expect(await verifyEmailCode({ email: "bina@example.test", code: first }, meta)).toBeNull();
    expect(await verifyEmailCode({ email: "bina@example.test", code: second }, meta)).not.toBeNull();
  });

  it("does not reveal whether an email is registered", async () => {
    const before = (await db.select().from(mailOutbox)).length;
    await registerUser({ fullName: "Dup", email: "asad@example.test", password: "another long password", confirmPassword: "another long password", acceptTerms: true }, { ...meta, ip: "203.0.113.9" });
    await requestPasswordReset("nobody@example.test", meta);
    const after = await db.select().from(mailOutbox);
    expect(after.length).toBe(before + 1); // notice to the real owner only
    expect(after.some((m) => /already exists/.test(m.body))).toBe(true);
    expect(await errorOf(login({ email: "nobody@example.test", password: "whatever-123" }, { ...meta, ip: "203.0.113.10" }))).toMatch(/Incorrect email or password/);
  });

  it("password reset codes are single-use and revoke existing sessions", async () => {
    const s = await login({ email: "asad@example.test", password: "correct horse battery" }, { ...meta, ip: "203.0.113.11" });
    await requestPasswordReset("asad@example.test", meta);
    const code = await codeFromMail(db, "asad@example.test", /password reset code/);
    expect(await resetPassword({ email: "asad@example.test", code, password: "a brand new password", confirmPassword: "a brand new password" }, meta)).toBe(true);
    expect(await resetPassword({ email: "asad@example.test", code, password: "another new password", confirmPassword: "another new password" }, meta)).toBe(false);
    expect(await validateSessionToken(s.token)).toBeNull();
    const tokens = await db.select().from(authTokens).where(eq(authTokens.purpose, "reset_password"));
    expect(tokens.every((x) => x.usedAt !== null)).toBe(true);
    const s2 = await login({ email: "asad@example.test", password: "a brand new password" }, { ...meta, ip: "203.0.113.12" });
    expect(await validateSessionToken(s2.token)).not.toBeNull();
  });

  it("sends codes in the user's language", async () => {
    await registerUser({ fullName: "Urdu User", email: "ur@example.test", password: "correct horse battery", confirmPassword: "correct horse battery", acceptTerms: true }, { ...meta, ip: "203.0.113.40", locale: "ur" });
    const [m] = await db.select().from(mailOutbox).where(eq(mailOutbox.toAddress, "ur@example.test"));
    expect(m.subject).toMatch(/[\u0600-\u06FF]/);
    expect(m.body).toMatch(/\b\d{6}\b/);
  });

  it("locks the account after repeated failures and rate limits by email", async () => {
    let last = "";
    for (let i = 0; i < 11; i++) last = await errorOf(login({ email: "asad@example.test", password: "wrong-password" }, { ...meta, ip: `198.51.100.${i}` }));
    expect(last).toMatch(/Too many attempts|Incorrect email or password/);
    const [u] = await db.select().from(users).where(sql`lower(email) = 'asad@example.test'`);
    expect(u.lockedUntil).not.toBeNull();
  });
});
