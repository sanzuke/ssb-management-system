-- SET NULL (kolom) butuh PostgreSQL 15 ke atas; hanya recorded_by yang dikosongkan, ssb_id tetap (kolom wajib).
-- Drizzle belum bisa menyatakan ini di schema.ts, jadi jangan menerima hasil `db:generate` yang mengembalikannya ke SET NULL seluruh kolom.
ALTER TABLE "coach_attendance" ADD CONSTRAINT "coach_attendance_recorded_by_fk" FOREIGN KEY ("ssb_id","recorded_by") REFERENCES "public"."app_user"("ssb_id","id") ON DELETE SET NULL ("recorded_by") ON UPDATE no action;--> statement-breakpoint
--> statement-breakpoint
ALTER TABLE "coach_attendance" FORCE ROW LEVEL SECURITY;