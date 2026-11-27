ALTER TYPE "public"."user_role" ADD VALUE 'scout';--> statement-breakpoint
CREATE TABLE "player_talent" (
	"ssb_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"consent_at" timestamp with time zone,
	"consent_by" uuid,
	"published_at" timestamp with time zone,
	"published_by" uuid,
	"headline" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "player_talent_ssb_id_player_id_pk" PRIMARY KEY("ssb_id","player_id"),
	CONSTRAINT "player_talent_published_needs_consent" CHECK ("player_talent"."published_at" is null or "player_talent"."consent_at" is not null),
	CONSTRAINT "player_talent_headline" CHECK ("player_talent"."headline" is null or char_length("player_talent"."headline") <= 200)
);
--> statement-breakpoint
ALTER TABLE "player_talent" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "scout_interest" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ssb_id" uuid NOT NULL,
	"scout_user_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"note" text,
	"status" text DEFAULT 'baru' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scout_interest_once" UNIQUE("ssb_id","scout_user_id","player_id"),
	CONSTRAINT "scout_interest_status" CHECK ("scout_interest"."status" in ('baru', 'diteruskan', 'ditutup')),
	CONSTRAINT "scout_interest_note" CHECK ("scout_interest"."note" is null or char_length("scout_interest"."note") <= 300)
);
--> statement-breakpoint
ALTER TABLE "scout_interest" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "scout_profile" (
	"ssb_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"organization" text NOT NULL,
	"license_no" text,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scout_profile_ssb_id_user_id_pk" PRIMARY KEY("ssb_id","user_id"),
	CONSTRAINT "scout_profile_org" CHECK (char_length("scout_profile"."organization") between 2 and 120)
);
--> statement-breakpoint
ALTER TABLE "scout_profile" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "app_user" ADD COLUMN "status" text DEFAULT 'aktif' NOT NULL;--> statement-breakpoint
ALTER TABLE "player_talent" ADD CONSTRAINT "player_talent_player_fk" FOREIGN KEY ("ssb_id","player_id") REFERENCES "public"."player"("ssb_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_talent" ADD CONSTRAINT "player_talent_consent_by_fk" FOREIGN KEY ("ssb_id","consent_by") REFERENCES "public"."app_user"("ssb_id","id") ON DELETE SET NULL ("consent_by") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_talent" ADD CONSTRAINT "player_talent_published_by_fk" FOREIGN KEY ("ssb_id","published_by") REFERENCES "public"."app_user"("ssb_id","id") ON DELETE SET NULL ("published_by") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scout_interest" ADD CONSTRAINT "scout_interest_scout_fk" FOREIGN KEY ("ssb_id","scout_user_id") REFERENCES "public"."app_user"("ssb_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scout_interest" ADD CONSTRAINT "scout_interest_player_fk" FOREIGN KEY ("ssb_id","player_id") REFERENCES "public"."player"("ssb_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scout_profile" ADD CONSTRAINT "scout_profile_user_fk" FOREIGN KEY ("ssb_id","user_id") REFERENCES "public"."app_user"("ssb_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_status" CHECK ("app_user"."status" in ('menunggu', 'aktif', 'ditolak'));--> statement-breakpoint
CREATE POLICY "player_talent_tenant" ON "player_talent" AS PERMISSIVE FOR ALL TO "ssb_app" USING (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid) WITH CHECK (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "scout_interest_tenant" ON "scout_interest" AS PERMISSIVE FOR ALL TO "ssb_app" USING (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid) WITH CHECK (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "scout_profile_tenant" ON "scout_profile" AS PERMISSIVE FOR ALL TO "ssb_app" USING (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid) WITH CHECK (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid);--> statement-breakpoint
ALTER TABLE "player_talent" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scout_interest" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scout_profile" FORCE ROW LEVEL SECURITY;
