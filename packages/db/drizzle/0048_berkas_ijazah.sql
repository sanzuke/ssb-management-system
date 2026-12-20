ALTER TABLE "player_document" DROP CONSTRAINT "player_document_kind";--> statement-breakpoint
ALTER TABLE "player_document" ADD CONSTRAINT "player_document_kind" CHECK ("player_document"."kind" in ('kartu_keluarga', 'akta_kelahiran', 'nisn', 'ijazah', 'raport'));
