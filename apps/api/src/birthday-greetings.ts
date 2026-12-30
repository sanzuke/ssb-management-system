import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { schema, withTenant, type Db } from "@ssb/db";
import type { Logger } from "./logger";
import { coachAccounts, guardianLinks, type Pusher } from "./push";

const WIB_MS = 7 * 3600 * 1000;
/** Ucapan dikirim mulai jam ini WIB, supaya tidak membangunkan orang tua tengah malam. */
const SEND_FROM_HOUR = 7;

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

const urutNama = (a: string, b: string) => a.localeCompare(b, "id");
/** "Cakra", "Cakra dan Raka", "Cakra, Dimas, dan Raka". */
const daftarNama = (n: string[]) => (n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")}${n.length > 2 ? "," : ""} dan ${n[n.length - 1]}`);

/**
 * Ucapan ulang tahun siswa: push ke wali ("Selamat ulang tahun, Cakra!") dan ke pelatih KU-nya, satu kali per siswa per tahun.
 * Tahun pengiriman dicatat lebih dulu lewat update bersyarat, jadi dua proses atau dua putaran tidak mengirim ganda (bila pengiriman gagal,
 * ucapan hari itu tidak diulang). Siswa kelahiran 29 Februari dirayakan 28 Februari di tahun bukan kabisat. Siswa yang keluar atau di tempat sampah dilewati.
 * Dipanggil berkala dari index.ts; hanya bertindak setelah jam 07.00 WIB.
 */
export async function sendBirthdayGreetings(opts: { db: Db; pusher: Pusher; logger: Logger; now?: () => number }): Promise<number> {
  const { db, pusher, logger } = opts;
  const wib = new Date((opts.now ?? Date.now)() + WIB_MS);
  if (wib.getUTCHours() < SEND_FROM_HOUR) return 0;
  const year = wib.getUTCFullYear();
  const today = wib.toISOString().slice(0, 10);
  const md = today.slice(5);
  const hari = md === "02-28" && !isLeap(year) ? ["02-28", "02-29"] : [md];
  const p = schema.player;
  let sent = 0;

  const ssbs = await db.select({ ssbId: schema.ssbDirectory.ssbId }).from(schema.ssbDirectory);
  for (const { ssbId } of ssbs) {
    try {
      const due = await withTenant(db, ssbId, async (tx) => {
        const claimed = await tx
          .update(p)
          .set({ birthdayGreetedYear: year })
          .where(
            and(
              isNull(p.deletedAt),
              ne(p.status, "keluar"),
              inArray(sql<string>`to_char(${p.birthDate}, 'MM-DD')`, hari),
              or(isNull(p.birthdayGreetedYear), sql`${p.birthdayGreetedYear} < ${year}`),
            ),
          )
          .returning({ id: p.id, name: p.fullName, birthDate: p.birthDate, ageGroupId: p.ageGroupId });
        if (claimed.length === 0) return null;
        claimed.sort((a, b) => urutNama(a.name, b.name)); // RETURNING tidak menjamin urutan
        const ids = claimed.map((c) => c.id);
        const guardians = await guardianLinks(tx).where(inArray(schema.playerGuardian.playerId, ids));
        guardians.sort((a, b) => urutNama(a.playerName, b.playerName));
        const coaches = new Map<string, string[]>();
        for (const c of claimed) {
          if (!c.ageGroupId) continue;
          const [ku] = await tx.select({ name: schema.ageGroup.name }).from(schema.ageGroup).where(eq(schema.ageGroup.id, c.ageGroupId)).limit(1);
          for (const acc of await coachAccounts(tx, c.ageGroupId, today)) {
            coaches.set(acc, [...(coaches.get(acc) ?? []), `${c.name}${ku ? ` (${ku.name})` : ""}`]);
          }
        }
        return { claimed, guardians, coaches };
      });
      if (!due) continue;

      const umur = new Map(due.claimed.map((c) => [c.name, year - Number(c.birthDate.slice(0, 4))]));
      const perWali = new Map<string, string[]>();
      for (const g of due.guardians) perWali.set(g.accountId, [...(perWali.get(g.accountId) ?? []), g.playerName]);
      for (const [accountId, anak] of perWali) {
        try {
          await pusher.send([accountId], {
            type: "birthday",
            title: `Selamat ulang tahun, ${daftarNama(anak)}! 🎂`,
            body:
              anak.length === 1
                ? `Hari ini ${anak[0]} genap ${umur.get(anak[0]!)} tahun. Semoga sehat, semangat berlatih, dan terus berkembang bersama kami.`
                : "Semoga sehat, semangat berlatih, dan terus berkembang bersama kami.",
            route: "/",
          });
          sent++;
        } catch (e) {
          logger.log("error", "gagal mengirim ucapan ulang tahun ke wali", { error: e instanceof Error ? e.message : String(e) });
        }
      }
      for (const [accountId, nama] of due.coaches) {
        try {
          await pusher.send([accountId], { type: "birthday_coach", title: "Ada yang berulang tahun hari ini 🎂", body: daftarNama(nama), route: "/" });
          sent++;
        } catch (e) {
          logger.log("error", "gagal mengirim info ulang tahun ke pelatih", { error: e instanceof Error ? e.message : String(e) });
        }
      }
    } catch (e) {
      logger.log("error", "gagal memproses ucapan ulang tahun satu SSB", { ssbId, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return sent;
}
