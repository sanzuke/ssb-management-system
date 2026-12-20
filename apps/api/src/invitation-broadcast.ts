import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { schema, withTenant, type Db } from "@ssb/db";
import { renderInvitationMessage, type InvitationBroadcastInfo, type InvitationBroadcastResult } from "@ssb/shared";
import { createInvitation } from "./auth/service";
import { HttpError } from "./errors";
import { keFonnte, kirimFonnte } from "./fonnte";
import { bacaWhatsapp, tokenFonnte } from "./whatsapp";

type Admin = { ssbId: string; userId: string };

/** Siswa aktif beserta status undangan orang tuanya, untuk layar pilih penerima broadcast. */
export async function targetBroadcast(db: Db, by: Admin, secret: string): Promise<InvitationBroadcastInfo> {
  const hasToken = (await tokenFonnte(db, by.ssbId, secret)) !== null;
  const targets = await withTenant(db, by.ssbId, async (tx) => {
    const players = await tx
      .select({
        id: schema.player.id,
        name: schema.player.fullName,
        guardianName: schema.player.guardianName,
        guardianWhatsapp: schema.player.guardianWhatsapp,
        ageGroup: schema.ageGroup.name,
      })
      .from(schema.player)
      .leftJoin(schema.ageGroup, and(eq(schema.ageGroup.ssbId, schema.player.ssbId), eq(schema.ageGroup.id, schema.player.ageGroupId)))
      .where(and(eq(schema.player.status, "aktif"), isNull(schema.player.deletedAt)))
      .orderBy(asc(schema.player.fullName));
    const linked = new Set((await tx.select({ id: schema.playerGuardian.playerId }).from(schema.playerGuardian)).map((r) => r.id));
    const pending = new Set(
      (
        await tx
          .select({ id: schema.invitation.playerId })
          .from(schema.invitation)
          .where(and(eq(schema.invitation.role, "orang_tua"), isNull(schema.invitation.acceptedAt)))
      ).flatMap((r) => (r.id ? [r.id] : [])),
    );
    return players.map((p) => ({
      id: p.id,
      name: p.name,
      ageGroup: p.ageGroup,
      guardianName: p.guardianName,
      hasWhatsapp: !!p.guardianWhatsapp,
      linked: linked.has(p.id),
      pending: pending.has(p.id),
    }));
  });
  return { hasToken, targets };
}

const tanggal = (d: Date) => d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });

/**
 * Kirim undangan orang tua lewat WhatsApp (Fonnte) ke nomor kontak tiap siswa, satu per satu.
 * Tiap siswa mendapat tautan sekali pakai sendiri yang langsung menghubungkan akun ke anaknya.
 * Siswa yang sudah punya akun orang tua dan yang tidak punya nomor dilewati. Undangan lama yang belum
 * diterima diganti (tautan lama tidak berlaku lagi); bila pengiriman gagal, undangan barunya dibuang
 * supaya daftar undangan tidak berisi tautan yang tidak pernah sampai.
 */
export async function kirimUndanganOrtu(
  db: Db,
  by: Admin,
  opts: { secret: string; webUrl: string; playerIds: string[]; message: string },
): Promise<InvitationBroadcastResult[]> {
  const token = await tokenFonnte(db, by.ssbId, opts.secret);
  if (!token) throw new HttpError(409, "no_token", "Token API Fonnte belum diisi. Isi di menu WhatsApp dulu.");
  const { countryCode } = await bacaWhatsapp(db, by.ssbId);
  const ids = [...new Set(opts.playerIds)];

  const { ssbName, players, linked } = await withTenant(db, by.ssbId, async (tx) => {
    const rows = await tx
      .select({
        id: schema.player.id,
        name: schema.player.fullName,
        guardianName: schema.player.guardianName,
        guardianWhatsapp: schema.player.guardianWhatsapp,
      })
      .from(schema.player)
      .where(and(inArray(schema.player.id, ids), isNull(schema.player.deletedAt)));
    if (rows.length !== ids.length) throw new HttpError(404, "not_found", "Ada siswa yang tidak ditemukan");
    const [s] = await tx.select({ name: schema.ssb.name }).from(schema.ssb).limit(1);
    const l = await tx.select({ id: schema.playerGuardian.playerId }).from(schema.playerGuardian).where(inArray(schema.playerGuardian.playerId, ids));
    return { ssbName: s?.name ?? "akademi", players: new Map(rows.map((r) => [r.id, r])), linked: new Set(l.map((r) => r.id)) };
  });

  const out: InvitationBroadcastResult[] = [];
  for (const id of ids) {
    const p = players.get(id)!;
    const base = { playerId: id, name: p.name };
    if (linked.has(id)) {
      out.push({ ...base, status: "sudah_terhubung" });
      continue;
    }
    if (!p.guardianWhatsapp) {
      out.push({ ...base, status: "tanpa_nomor" });
      continue;
    }
    // Undangan lama yang belum diterima diganti, supaya satu anak hanya punya satu tautan yang berlaku.
    await withTenant(db, by.ssbId, (tx) =>
      tx
        .delete(schema.invitation)
        .where(and(eq(schema.invitation.playerId, id), eq(schema.invitation.role, "orang_tua"), isNull(schema.invitation.acceptedAt))),
    );
    const inv = await createInvitation(db, by, { role: "orang_tua", label: p.guardianName ?? undefined, playerId: id });
    const pesan = renderInvitationMessage(opts.message, {
      wali: p.guardianName || "Bapak/Ibu",
      anak: p.name,
      ssb: ssbName,
      tautan: `${opts.webUrl}/undangan/${inv.token}`,
      berlaku: tanggal(inv.expiresAt),
    });
    const r = await kirimFonnte({ token, target: keFonnte(p.guardianWhatsapp, countryCode), message: pesan, countryCode });
    if (r.ok) {
      out.push({ ...base, status: "terkirim" });
    } else {
      await withTenant(db, by.ssbId, (tx) => tx.delete(schema.invitation).where(eq(schema.invitation.id, inv.id)));
      out.push({ ...base, status: "gagal", reason: r.reason });
    }
  }
  return out;
}
