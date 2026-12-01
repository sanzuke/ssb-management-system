-- SET NULL (kolom) butuh PostgreSQL 15 ke atas; hanya recorded_by yang dikosongkan, ssb_id tetap (kolom wajib).
-- Drizzle belum bisa menyatakan ini di schema.ts, jadi jangan menerima hasil `db:generate` yang mengembalikannya ke SET NULL seluruh kolom.
CREATE TABLE "coach_attendance" (
	"ssb_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" "attendance_status" NOT NULL,
	"note" text,
	"recorded_by" uuid,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coach_attendance_session_id_user_id_pk" PRIMARY KEY("session_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "coach_attendance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "coach_attendance" ADD CONSTRAINT "coach_attendance_session_fk" FOREIGN KEY ("ssb_id","session_id") REFERENCES "public"."training_session"("ssb_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_attendance" ADD CONSTRAINT "coach_attendance_user_fk" FOREIGN KEY ("ssb_id","user_id") REFERENCES "public"."app_user"("ssb_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_attendance" ADD CONSTRAINT "coach_attendance_recorded_by_fk" FOREIGN KEY ("ssb_id","recorded_by") REFERENCES "public"."app_user"("ssb_id","id") ON DELETE SET NULL ("recorded_by") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "coach_attendance_user_idx" ON "coach_attendance" USING btree ("ssb_id","user_id");--> statement-breakpoint
CREATE POLICY "coach_attendance_tenant" ON "coach_attendance" AS PERMISSIVE FOR ALL TO "ssb_app" USING (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid) WITH CHECK (ssb_id = nullif(current_setting('app.ssb_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "coach_attendance" FORCE ROW LEVEL SECURITY;