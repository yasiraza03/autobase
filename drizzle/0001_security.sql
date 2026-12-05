-- Autobase security & integrity layer.
--
-- 1. Extensions used for search.
-- 2. A restricted application role (autobase_app). Every tenant-scoped request
--    runs `SET LOCAL ROLE autobase_app` inside a transaction after setting
--    app.tenant_id, so Row-Level Security applies even if application code
--    forgets a WHERE clause.
-- 3. RLS policies for tenant-owned and shared-catalog tables.
-- 4. Append-only enforcement for ledgers and audit history.
-- 5. Integrity CHECK constraints.
-- 6. Trigram / full-text indexes for parts search.

CREATE EXTENSION IF NOT EXISTS pg_trgm;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'autobase_app') THEN
    CREATE ROLE autobase_app NOLOGIN;
  END IF;
END $$;
--> statement-breakpoint
GRANT autobase_app TO CURRENT_USER;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO autobase_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO autobase_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_current_tenant() TO autobase_app;
--> statement-breakpoint
-- System tables are never reachable from tenant context.
REVOKE ALL ON users, user_sessions, auth_tokens, rate_limits, mail_outbox FROM autobase_app;
--> statement-breakpoint
-- Tenant code may read display fields of users (never password hashes).
GRANT SELECT (id, full_name, email) ON users TO autobase_app;
--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON vehicle_categories FROM autobase_app;
--> statement-breakpoint
REVOKE INSERT, DELETE ON tenants FROM autobase_app;
--> statement-breakpoint
-- Append-only history: the application role can only insert and read.
REVOKE UPDATE, DELETE ON stock_movements, customer_ledger_entries, supplier_ledger_entries, audit_logs, fitment_reviews FROM autobase_app;
--> statement-breakpoint
DO $$
DECLARE
  t text;
BEGIN
  -- Strictly tenant-owned tables.
  FOREACH t IN ARRAY ARRAY[
    'branches','tenant_users','member_branches','invitations','tenant_counters','notifications',
    'payment_methods','import_jobs','warehouses','suppliers','products','product_price_history',
    'inventory_balances','stock_movements','stock_transfers','stock_transfer_items','stock_counts',
    'stock_count_items','customers','customer_vehicles','sales','sale_items','sale_payments',
    'sale_returns','sale_return_items','customer_payments','purchase_orders','purchase_order_items',
    'goods_receipts','goods_receipt_items','supplier_payments','purchase_returns','purchase_return_items',
    'customer_ledger_entries','supplier_ledger_entries','expenses','assistant_sessions','assistant_messages',
    'assistant_actions','saved_searches','network_memberships','supplier_catalogs','published_products',
    'supplier_stock_feeds','sourcing_requests','audit_logs'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I TO autobase_app USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant())',
      t
    );
  END LOOP;

  -- Shared catalog: tenant_id NULL rows are the global catalog (read-only for tenants).
  FOREACH t IN ARRAY ARRAY[
    'vehicle_manufacturers','vehicle_models','vehicle_generations','vehicle_variants','vehicle_aliases',
    'part_categories','parts','part_aliases','part_brands','part_identifiers','part_equivalences',
    'part_fitments','fitment_evidence','fitment_reviews','fitment_disputes'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY catalog_read ON %I FOR SELECT TO autobase_app USING (tenant_id IS NULL OR tenant_id = app_current_tenant())', t);
    EXECUTE format('CREATE POLICY catalog_insert ON %I FOR INSERT TO autobase_app WITH CHECK (tenant_id = app_current_tenant())', t);
    EXECUTE format('CREATE POLICY catalog_update ON %I FOR UPDATE TO autobase_app USING (tenant_id = app_current_tenant()) WITH CHECK (tenant_id = app_current_tenant())', t);
    EXECUTE format('CREATE POLICY catalog_delete ON %I FOR DELETE TO autobase_app USING (tenant_id = app_current_tenant())', t);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_self ON tenants TO autobase_app USING (id = app_current_tenant()) WITH CHECK (id = app_current_tenant());
--> statement-breakpoint
-- Users are visible in tenant context only if they belong to the current tenant.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY users_same_tenant ON users FOR SELECT TO autobase_app USING (
  EXISTS (SELECT 1 FROM tenant_users tu WHERE tu.user_id = users.id AND tu.tenant_id = app_current_tenant())
);
--> statement-breakpoint
ALTER TABLE sourcing_responses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY responder_isolation ON sourcing_responses TO autobase_app USING (responder_tenant_id = app_current_tenant()) WITH CHECK (responder_tenant_id = app_current_tenant());
--> statement-breakpoint
-- Future tables get table privileges automatically; RLS must still be added
-- explicitly (tests/security/rls-coverage.test.ts fails if it is missing).
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO autobase_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION prevent_history_mutation() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.allow_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION '% on % is not allowed: history is append-only. Record a reversal instead.', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END $$;
--> statement-breakpoint
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['stock_movements','customer_ledger_entries','supplier_ledger_entries','audit_logs','fitment_reviews'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION prevent_history_mutation()', t || '_append_only', t);
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_qty_nonzero CHECK (qty <> 0);
--> statement-breakpoint
ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_cost_nonneg CHECK (unit_cost >= 0);
--> statement-breakpoint
ALTER TABLE inventory_balances ADD CONSTRAINT inventory_balances_reserved_nonneg CHECK (qty_reserved >= 0);
--> statement-breakpoint
ALTER TABLE sale_items ADD CONSTRAINT sale_items_qty_pos CHECK (qty > 0 AND returned_qty >= 0 AND returned_qty <= qty);
--> statement-breakpoint
ALTER TABLE sale_payments ADD CONSTRAINT sale_payments_amount_pos CHECK (amount > 0);
--> statement-breakpoint
ALTER TABLE customer_payments ADD CONSTRAINT customer_payments_amount_pos CHECK (amount > 0);
--> statement-breakpoint
ALTER TABLE supplier_payments ADD CONSTRAINT supplier_payments_amount_pos CHECK (amount > 0);
--> statement-breakpoint
ALTER TABLE sales ADD CONSTRAINT sales_amounts_valid CHECK (total >= 0 AND paid_total >= 0 AND paid_total <= total);
--> statement-breakpoint
ALTER TABLE purchase_order_items ADD CONSTRAINT po_items_qty_valid CHECK (qty_ordered > 0 AND qty_received >= 0 AND qty_received <= qty_ordered);
--> statement-breakpoint
ALTER TABLE goods_receipt_items ADD CONSTRAINT gr_items_qty_pos CHECK (qty > 0);
--> statement-breakpoint
ALTER TABLE stock_transfer_items ADD CONSTRAINT transfer_items_qty_pos CHECK (qty > 0);
--> statement-breakpoint
ALTER TABLE stock_transfers ADD CONSTRAINT transfers_distinct_wh CHECK (from_warehouse_id <> to_warehouse_id);
--> statement-breakpoint
ALTER TABLE customer_ledger_entries ADD CONSTRAINT customer_ledger_nonneg CHECK (debit >= 0 AND credit >= 0);
--> statement-breakpoint
ALTER TABLE supplier_ledger_entries ADD CONSTRAINT supplier_ledger_nonneg CHECK (debit >= 0 AND credit >= 0);
--> statement-breakpoint
ALTER TABLE products ADD CONSTRAINT products_prices_nonneg CHECK (cost_price >= 0 AND retail_price >= 0 AND (wholesale_price IS NULL OR wholesale_price >= 0));
--> statement-breakpoint
ALTER TABLE part_fitments ADD CONSTRAINT part_fitments_years_valid CHECK (year_from IS NULL OR year_to IS NULL OR year_from <= year_to);
--> statement-breakpoint
CREATE INDEX parts_name_trgm ON parts USING gin (lower(name) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX part_aliases_alias_trgm ON part_aliases USING gin (lower(alias) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX part_identifiers_number_trgm ON part_identifiers USING gin (normalized_number gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX products_name_trgm ON products USING gin (lower(name) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX products_sku_trgm ON products USING gin (lower(sku) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX vehicle_models_name_trgm ON vehicle_models USING gin (lower(name) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX vehicle_aliases_alias_trgm ON vehicle_aliases USING gin (lower(alias) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX customers_name_trgm ON customers USING gin (lower(name) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX suppliers_name_trgm ON suppliers USING gin (lower(name) gin_trgm_ops);
--> statement-breakpoint
CREATE INDEX parts_fts ON parts USING gin (to_tsvector('simple', coalesce(name, '') || ' ' || coalesce(description, '')));
