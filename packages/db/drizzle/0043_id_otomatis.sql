ALTER TYPE "public"."user_role" ADD VALUE 'official';--> statement-breakpoint
ALTER TYPE "public"."user_role" ADD VALUE 'manager';--> statement-breakpoint
ALTER TYPE "public"."user_role" ADD VALUE 'medis';--> statement-breakpoint
CREATE TABLE "id_counter" (
	"ssb_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"year" integer NOT NULL,
	"seq" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "id_counter_ssb_id_kind_year_pk" PRIMARY KEY("ssb_id","kind","year")
);
--> statement-breakpoint
ALTER TABLE "id_counter" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ssb" ALTER COLUMN "member_prefix" SET DEFAULT 'FU';--> statement-breakpoint
ALTER TABLE "app_user" ADD COLUMN "staff_no" text;--> statement-breakpoint
ALTER TABLE "id_counter" ADD CONSTRAINT "id_counter_ssb_id_ssb_id_fk" FOREIGN KEY ("ssb_id") REFERENCES "public"."ssb"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_ssb_staff_no" UNIQUE("ssb_id","staff_no");--> statement-breakpoint
CREATE POLICY "id_counter_tenant" ON "id_counter" AS PERMISSIVE FOR ALL TO "ssb_app" USING (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid) WITH CHECK (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid);--> statement-breakpoint
UPDATE "ssb" SET "member_prefix" = 'FU';
