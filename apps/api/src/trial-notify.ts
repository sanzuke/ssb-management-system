import { and, eq, gt, sql } from "drizzle-orm";
import { schema, withTenant, type Db } from "@ssb/db";
import { DEFAULT_TRIAL_REPLY_TEMPLATE, renderTrialMessage } from "@ssb/shared";
import { dekripsi } from "./crypto";
import { keFonnte, kirimFonnte } from "./fonnte";
import type { Logger } from "./logger";

export type TrialBaru = { code: string; childName: string; parentName: string; phone: string };

/**
 * Pesan WhatsApp (Fonnte) setelah pendaftaran trial tersimpan, sesuai pengaturan di menu WhatsApp:
 * konfirmasi ke orang tua dan pemberitahuan ke nomor admin. Tidak pernah melempar galat dan tidak ikut
 * menentukan hasil pendaftaran; hasil tiap pengiriman hanya dicatat di log (tanpa token dan tanpa isi pesan).
 *
 * Pagar penyalahgunaan: formulir ini publik, jadi konfirmasi ke orang tua dilewati bila nomor yang sama sudah
 * mendaftar dalam 24 jam terakhir (mencegah formulir dipakai membanjiri satu nomor). Pemberitahuan admin tetap terkirim.
 */
export async function kirimPesanTrial(db: Db, opts: { secret: string; logger?: Logger }, ssbId: string, t: TrialBaru): Promise<void> {
  const log = (level: "info" | "warn", msg: string, f: Record<string, unknown> = {}) => opts.logger?.log(level, msg, { ssbId, trial: t.code, ...f });
  try {
    const data = await withTenant(db, ssbId, async (tx) => {
      const [s] = await tx.select().from(schema.whatsappSetting).where(eq(schema.whatsappSetting.ssbId, ssbId)).limit(1);
      if (!s?.tokenEncrypted || (!s.trialReplyEnabled && !s.trialNotifyEnabled)) return null;
      const [ssb] = await tx.select({ name: schema.ssb.name }).from(schema.ssb).where(eq(schema.ssb.id, ssbId)).limit(1);
      const [sama] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.trialRegistration)
        .where(and(eq(schema.trialRegistration.phone, t.phone), gt(schema.trialRegistration.createdAt, sql`now() - interval '24 hours'`)));
      return { s, ssbName: ssb?.name ?? "akademi", nomorSama: sama?.n ?? 1 };
    });
    if (!data) return;
    const token = dekripsi(opts.secret, data.s.tokenEncrypted!);
    if (!token) return log("warn", "trial_wa_token_tidak_terbaca");
    const cc = data.s.countryCode;

    if (data.s.trialReplyEnabled) {
      if (data.nomorSama > 1) log("info", "trial_wa_konfirmasi_dilewati", { alasan: "nomor_sama_dalam_24_jam" });
      else {
        const pesan = renderTrialMessage(data.s.trialReplyTemplate ?? DEFAULT_TRIAL_REPLY_TEMPLATE, {
          wali: t.parentName,
          anak: t.childName,
          kode: t.code,
          ssb: data.ssbName,
        });
        const r = await kirimFonnte({ token, target: keFonnte(t.phone, cc), message: pesan, countryCode: cc });
        log(r.ok ? "info" : "warn", r.ok ? "trial_wa_konfirmasi_terkirim" : "trial_wa_konfirmasi_gagal", r.ok ? {} : { alasan: r.reason });
      }
    }
    if (data.s.trialNotifyEnabled && data.s.trialNotifyNumber) {
      const pesan = `Pendaftar trial baru di ${data.ssbName}: ${t.childName} (kode ${t.code}). Orang tua: ${t.parentName}, ${t.phone}. Lihat di menu Pendaftar.`;
      const r = await kirimFonnte({ token, target: keFonnte(data.s.trialNotifyNumber, cc), message: pesan, countryCode: cc });
      log(r.ok ? "info" : "warn", r.ok ? "trial_wa_admin_terkirim" : "trial_wa_admin_gagal", r.ok ? {} : { alasan: r.reason });
    }
  } catch (e) {
    log("warn", "trial_wa_galat", { alasan: e instanceof Error ? e.message : String(e) });
  }
}
