ALTER TABLE "merchandise_order_item" ALTER COLUMN "product_id" DROP NOT NULL;--> statement-breakpoint
-- Hanya product_id yang dikosongkan, bukan ssb_id. Dibuat ulang untuk database yang foreign key-nya dari skrip manual.
ALTER TABLE "merchandise_order_item" DROP CONSTRAINT IF EXISTS "merchandise_order_item_product_fk";--> statement-breakpoint
-- FORCE RLS juga menyembunyikan baris dari pemilik tabel, sehingga foreign key bisa tercatat valid walau produknya sudah tidak ada
-- (baru gagal saat backup dipulihkan). FORCE dilepas sebentar agar item yatim bisa dikosongkan dan foreign key benar-benar diperiksa.
ALTER TABLE "merchandise_product" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "merchandise_order_item" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE "merchandise_order_item" AS i SET "product_id" = NULL
WHERE i."product_id" IS NOT NULL
	AND NOT EXISTS (SELECT 1 FROM "merchandise_product" AS p WHERE p."ssb_id" = i."ssb_id" AND p."id" = i."product_id");--> statement-breakpoint
ALTER TABLE "merchandise_order_item" ADD CONSTRAINT "merchandise_order_item_product_fk" FOREIGN KEY ("ssb_id","product_id") REFERENCES "public"."merchandise_product"("ssb_id","id") ON DELETE SET NULL ("product_id");--> statement-breakpoint
ALTER TABLE "merchandise_product" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "merchandise_order_item" FORCE ROW LEVEL SECURITY;
