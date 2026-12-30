-- Tabel ini dulu dibuat dengan skrip manual, jadi dilewati bila sudah ada. Foreign key dan policy ada di migrasi 0049.
CREATE TABLE IF NOT EXISTS "merchandise_product" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ssb_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"price" integer NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"image_file_key" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchandise_product_ssb_id" UNIQUE("ssb_id","id"),
	CONSTRAINT "merchandise_product_price_non_negative" CHECK ("merchandise_product"."price" >= 0),
	CONSTRAINT "merchandise_product_stock_non_negative" CHECK ("merchandise_product"."stock" >= 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "merchandise_order" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ssb_id" uuid NOT NULL,
	"buyer_name" text NOT NULL,
	"buyer_whatsapp" text NOT NULL,
	"shipping_address" text NOT NULL,
	"total" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"admin_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchandise_order_ssb_id" UNIQUE("ssb_id","id"),
	CONSTRAINT "merchandise_order_total_non_negative" CHECK ("merchandise_order"."total" >= 0),
	CONSTRAINT "merchandise_order_status" CHECK ("merchandise_order"."status" in ('pending', 'processing', 'shipped', 'completed', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "merchandise_order_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ssb_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"product_name" text NOT NULL,
	"unit_price" integer NOT NULL,
	"quantity" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "merchandise_order_item_ssb_id" UNIQUE("ssb_id","id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "merchandise_product_active_idx" ON "merchandise_product" USING btree ("ssb_id","active");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "merchandise_order_status_idx" ON "merchandise_order" USING btree ("ssb_id","status");
--> statement-breakpoint
ALTER TABLE "merchandise_product" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "merchandise_product" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "merchandise_order" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "merchandise_order" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "merchandise_order_item" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "merchandise_order_item" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "merchandise_product" ADD COLUMN "hpp" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "merchandise_product" ADD CONSTRAINT "merchandise_product_hpp_non_negative" CHECK ("merchandise_product"."hpp" >= 0);