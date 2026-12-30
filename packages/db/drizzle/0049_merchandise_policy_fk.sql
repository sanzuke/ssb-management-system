-- Tabel merchandise dari skrip manual punya RLS tanpa policy (semua akses ssb_app tertolak) dan tanpa foreign key.
-- Aman untuk database baru maupun lama: yang sudah ada dilewati atau dibuat ulang sama persis.
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.merchandise_product'::regclass AND conname = 'merchandise_product_ssb_id_ssb_id_fk') THEN
		ALTER TABLE "merchandise_product" ADD CONSTRAINT "merchandise_product_ssb_id_ssb_id_fk" FOREIGN KEY ("ssb_id") REFERENCES "public"."ssb"("id") ON DELETE cascade;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.merchandise_order'::regclass AND conname = 'merchandise_order_ssb_id_ssb_id_fk') THEN
		ALTER TABLE "merchandise_order" ADD CONSTRAINT "merchandise_order_ssb_id_ssb_id_fk" FOREIGN KEY ("ssb_id") REFERENCES "public"."ssb"("id") ON DELETE cascade;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.merchandise_order_item'::regclass AND conname = 'merchandise_order_item_ssb_id_ssb_id_fk') THEN
		ALTER TABLE "merchandise_order_item" ADD CONSTRAINT "merchandise_order_item_ssb_id_ssb_id_fk" FOREIGN KEY ("ssb_id") REFERENCES "public"."ssb"("id") ON DELETE cascade;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.merchandise_order_item'::regclass AND conname = 'merchandise_order_item_order_fk') THEN
		ALTER TABLE "merchandise_order_item" ADD CONSTRAINT "merchandise_order_item_order_fk" FOREIGN KEY ("ssb_id","order_id") REFERENCES "public"."merchandise_order"("ssb_id","id") ON DELETE cascade;
	END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.merchandise_order_item'::regclass AND conname = 'merchandise_order_item_product_fk') THEN
		ALTER TABLE "merchandise_order_item" ADD CONSTRAINT "merchandise_order_item_product_fk" FOREIGN KEY ("ssb_id","product_id") REFERENCES "public"."merchandise_product"("ssb_id","id") ON DELETE SET NULL ("product_id");
	END IF;
END $$;
--> statement-breakpoint
DROP POLICY IF EXISTS "merchandise_product_tenant" ON "merchandise_product";
--> statement-breakpoint
CREATE POLICY "merchandise_product_tenant" ON "merchandise_product" AS PERMISSIVE FOR ALL TO "ssb_app" USING (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid) WITH CHECK (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid);
--> statement-breakpoint
DROP POLICY IF EXISTS "merchandise_order_tenant" ON "merchandise_order";
--> statement-breakpoint
CREATE POLICY "merchandise_order_tenant" ON "merchandise_order" AS PERMISSIVE FOR ALL TO "ssb_app" USING (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid) WITH CHECK (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid);
--> statement-breakpoint
DROP POLICY IF EXISTS "merchandise_order_item_tenant" ON "merchandise_order_item";
--> statement-breakpoint
CREATE POLICY "merchandise_order_item_tenant" ON "merchandise_order_item" AS PERMISSIVE FOR ALL TO "ssb_app" USING (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid) WITH CHECK (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid);
