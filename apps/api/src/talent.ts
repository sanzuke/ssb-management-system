import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { schema, withTenant, type Db, type Tx } from "@ssb/db";
import {
  interestStatusInputSchema,
  scoutInterestInputSchema,
  scoutRegisterSchema,
  talentConsentSchema,
  talentPublishSchema,
  type InterestRow,
  type PlayerTalentStatus,
  type ScoutRow,
  type TalentCard,
  type TalentDetail,
  type TalentList,
} from "@ssb/shared";
import { z } from "zod";
import { HttpError } from "./errors";
import { requirePermission, type AppEnv, type Member } from "./auth/middleware";
import { hashPassword } from "./auth/password";
import { isUniqueViolation, ssbIdBySlug } from "./auth/service";
import { views } from "./assessments";
import type { Logger } from "./logger";
import type { Mailer } from "./mail";
import type { Notifier } from "./push";
import { photoExt, photoMime, photoStore, photoVersion } from "./photo";
import { clientIp, createRateLimiter } from "./rate-limit";
import { visibleTo } from "./players";
import { zv } from "./validator";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = (what: string) => new HttpError(404, "not_found", `${what} tidak ditemukan`);
const idOf = (raw: string, what: string) => {
  if (!UUID.test(raw)) throw notFound(what);
  return raw;
};
const P = schema.player;
const T = schema.playerTalent;

const umur = (birthDate: string) => {
  const b = new Date(`${birthDate}T00:00:00Z`);
  const n = new Date();
  let y = n.getUTCFullYear() - b.getUTCFullYear();
  if (n.getUTCMonth() < b.getUTCMonth() || (n.getUTCMonth() === b.getUTCMonth() && n.getUTCDate() < b.getUTCDate())) y--;
  return y;
};

/** Siswa yang tampil ke pemandu bakat: aktif, orang tua sudah setuju, dan admin sudah menerbitkan. */
const tampil = and(isNotNull(T.consentAt), isNotNull(T.publishedAt), eq(P.status, "aktif"), isNull(P.deletedAt));

const statusOf = (t: typeof T.$inferSelect | undefined): PlayerTalentStatus => ({
  consent: !!t?.consentAt,
  consentAt: t?.consentAt?.toISOString() ?? null,
  published: !!t?.publishedAt,
  publishedAt: t?.publishedAt?.toISOString() ?? null,
  headline: t?.headline ?? null,
});

/**
 * Talenta muda dan pemandu bakat (scout). Pemandu mendaftar lewat situs, menunggu persetujuan admin, lalu hanya melihat
 * siswa yang disetujui orang tua dan diterbitkan admin: profil dan statistik, tanpa KK, akta, ibu kandung, kontak orang tua,
 * data medis, sekolah, dan alamat. Pemandu tidak menghubungi orang tua; ketertarikannya diteruskan admin.
 */
export function talentRoutes(db: Db, opts: { uploadDir: string; notifier: Notifier; mailer: Mailer | null; webUrl: string; logger?: Logger | undefined }) {
  const store = photoStore(opts.uploadDir);
  const daftarLimit = createRateLimiter({ limit: 5, windowMs: 60 * 60 * 1000 });
  const member = (c: { get: (k: "auth") => any }) => c.get("auth")!.member as Member;

  /** Satu siswa yang tampil ke pemandu; 404 bila tidak ada atau tidak (lagi) diterbitkan. */
  const talentRow = async (tx: Tx, playerId: string) => {
    const [r] = await tx
      .select({ p: P, t: T, ku: schema.ageGroup.name })
      .from(P)
      .innerJoin(T, and(eq(T.ssbId, P.ssbId), eq(T.playerId, P.id)))
      .leftJoin(schema.ageGroup, and(eq(schema.ageGroup.ssbId, P.ssbId), eq(schema.ageGroup.id, P.ageGroupId)))
      .where(and(eq(P.id, playerId), tampil))
      .limit(1);
    if (!r) throw notFound("Talenta");
    return r;
  };

  /** Pemberitahuan ke semua admin SSB aktif: push ke aplikasi dan email (bila SMTP dikonfigurasi). Tidak pernah melempar galat. */
  const beritahuAdmin = async (ssbId: string, nama: string, organisasi: string) => {
    try {
      const admins = await withTenant(db, ssbId, (tx) =>
        tx
          .select({ accountId: schema.account.id, email: schema.account.email })
          .from(schema.appUser)
          .innerJoin(schema.account, eq(schema.account.id, schema.appUser.accountId))
          .where(and(eq(schema.appUser.role, "admin_ssb"), eq(schema.appUser.status, "aktif"))),
      );
      if (admins.length === 0) return;
      opts.notifier.toAccounts("scout baru", admins.map((a) => a.accountId), {
        type: "scout_baru",
        title: "Pemandu bakat baru mendaftar",
        body: `${nama} (${organisasi}) menunggu persetujuan`,
        route: "/scout",
      });
      if (opts.mailer) {
        const text = `Pemandu bakat baru mendaftar dan menunggu persetujuan Anda.\n\nNama: ${nama}\nAsal: ${organisasi}\n\nTinjau dan setujui di: ${opts.webUrl}/scout\n`;
        for (const a of admins) {
          await opts.mailer.send({ to: a.email, subject: "Pemandu bakat baru menunggu persetujuan", text }).catch((e) => opts.logger?.log("warn", "scout_email_gagal", { error: e instanceof Error ? e.message : String(e) }));
        }
      }
    } catch (e) {
      opts.logger?.log("warn", "scout_notifikasi_gagal", { error: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    new Hono<AppEnv>()
      // ---- Pendaftaran pemandu bakat (publik) ----
      .post("/public/scouts/register", zv("json", scoutRegisterSchema), async (c) => {
        if (!daftarLimit.allow(clientIp(c))) throw new HttpError(429, "rate_limited", "Terlalu banyak percobaan. Coba lagi nanti");
        const b = c.req.valid("json");
        const ssbId = await ssbIdBySlug(db, b.ssbSlug);
        if (!ssbId) throw notFound("SSB");
        let accountId: string;
        try {
          const [a] = await db
            .insert(schema.account)
            .values({ email: b.email, name: b.name, passwordHash: await hashPassword(b.password) })
            .returning({ id: schema.account.id });
          accountId = a!.id;
        } catch (e) {
          if (isUniqueViolation(e)) throw new HttpError(409, "email_taken", "Email sudah terdaftar. Hubungi admin SSB bila Anda ingin memakai akun itu sebagai pemandu bakat");
          throw e;
        }
        await withTenant(db, ssbId, async (tx) => {
          const [u] = await tx
            .insert(schema.appUser)
            .values({ ssbId, accountId, name: b.name, whatsapp: b.whatsapp, role: "scout", status: "menunggu" })
            .returning({ id: schema.appUser.id });
          await tx.insert(schema.scoutProfile).values({ ssbId, userId: u!.id, organization: b.organization, licenseNo: b.licenseNo ?? null, reason: b.reason ?? null });
        });
        // Admin diberi tahu lewat push dan email; kegagalannya hanya dicatat dan tidak memengaruhi pendaftaran.
        await beritahuAdmin(ssbId, b.name, b.organization);
        return c.json({ ok: true, status: "menunggu" }, 201);
      })

      // ---- Admin: pemandu bakat dan ketertarikan ----
      .get("/scouts", requirePermission("talent.manage"), async (c) => {
        const m = member(c);
        const rows = await withTenant(db, m.ssbId, (tx) =>
          tx
            .select({ u: schema.appUser, sp: schema.scoutProfile, email: schema.account.email })
            .from(schema.appUser)
            .innerJoin(schema.scoutProfile, and(eq(schema.scoutProfile.ssbId, schema.appUser.ssbId), eq(schema.scoutProfile.userId, schema.appUser.id)))
            .innerJoin(schema.account, eq(schema.account.id, schema.appUser.accountId))
            .where(eq(schema.appUser.role, "scout"))
            .orderBy(desc(schema.appUser.createdAt)),
        );
        const out: ScoutRow[] = rows.map((r) => ({
          userId: r.u.id,
          name: r.u.name,
          email: r.email,
          whatsapp: r.u.whatsapp,
          status: r.u.status as ScoutRow["status"],
          organization: r.sp.organization,
          licenseNo: r.sp.licenseNo,
          reason: r.sp.reason,
          createdAt: r.u.createdAt.toISOString(),
        }));
        return c.json(out);
      })

      .post("/scouts/:userId/status", requirePermission("talent.manage"), zv("json", z.object({ status: z.enum(["aktif", "ditolak"]) })), async (c) => {
        const m = member(c);
        const userId = idOf(c.req.param("userId"), "Pemandu bakat");
        const { status } = c.req.valid("json");
        const rows = await withTenant(db, m.ssbId, (tx) =>
          tx.update(schema.appUser).set({ status }).where(and(eq(schema.appUser.id, userId), eq(schema.appUser.role, "scout"))).returning({ id: schema.appUser.id }),
        );
        if (rows.length === 0) throw notFound("Pemandu bakat");
        return c.json({ ok: true, status });
      })

      .get("/talent/interests", requirePermission("talent.manage"), async (c) => {
        const m = member(c);
        const rows = await withTenant(db, m.ssbId, (tx) =>
          tx
            .select({ i: schema.scoutInterest, scout: schema.appUser, org: schema.scoutProfile.organization, p: { id: P.id, fullName: P.fullName } })
            .from(schema.scoutInterest)
            .innerJoin(schema.appUser, and(eq(schema.appUser.ssbId, schema.scoutInterest.ssbId), eq(schema.appUser.id, schema.scoutInterest.scoutUserId)))
            .innerJoin(schema.scoutProfile, and(eq(schema.scoutProfile.ssbId, schema.appUser.ssbId), eq(schema.scoutProfile.userId, schema.appUser.id)))
            .innerJoin(P, and(eq(P.ssbId, schema.scoutInterest.ssbId), eq(P.id, schema.scoutInterest.playerId), isNull(P.deletedAt)))
            .orderBy(desc(schema.scoutInterest.createdAt))
            .limit(200),
        );
        const out: InterestRow[] = rows.map((r) => ({
          id: r.i.id,
          status: r.i.status as InterestRow["status"],
          note: r.i.note,
          createdAt: r.i.createdAt.toISOString(),
          scout: { userId: r.scout.id, name: r.scout.name, organization: r.org, whatsapp: r.scout.whatsapp },
          player: r.p,
        }));
        return c.json(out);
      })

      .post("/talent/interests/:id/status", requirePermission("talent.manage"), zv("json", interestStatusInputSchema), async (c) => {
        const m = member(c);
        const id = idOf(c.req.param("id"), "Ketertarikan");
        const rows = await withTenant(db, m.ssbId, (tx) =>
          tx.update(schema.scoutInterest).set({ status: c.req.valid("json").status }).where(eq(schema.scoutInterest.id, id)).returning({ id: schema.scoutInterest.id }),
        );
        if (rows.length === 0) throw notFound("Ketertarikan");
        return c.json({ ok: true });
      })

      // ---- Status talenta satu siswa (admin dan orang tua anaknya) ----
      .get("/players/:id/talent", requirePermission("talent.status"), async (c) => {
        const m = member(c);
        const id = idOf(c.req.param("id"), "Siswa");
        const out = await withTenant(db, m.ssbId, async (tx) => {
          const [p] = await tx.select({ id: P.id }).from(P).where(and(eq(P.id, id), visibleTo(m))).limit(1);
          if (!p) throw notFound("Siswa");
          const [t] = await tx.select().from(T).where(eq(T.playerId, id)).limit(1);
          return statusOf(t);
        });
        return c.json(out);
      })

      // Orang tua memberi atau mencabut persetujuan. Mencabut menurunkan penerbitan sekaligus.
      .put("/players/:id/talent/consent", requirePermission("talent.consent"), zv("json", talentConsentSchema), async (c) => {
        const m = member(c);
        const id = idOf(c.req.param("id"), "Siswa");
        const { consent } = c.req.valid("json");
        const out = await withTenant(db, m.ssbId, async (tx) => {
          const [p] = await tx.select({ id: P.id }).from(P).where(and(eq(P.id, id), visibleTo(m))).limit(1);
          if (!p) throw notFound("Siswa");
          const now = new Date();
          const set = consent
            ? { consentAt: now, consentBy: m.userId, updatedAt: now }
            : { consentAt: null, consentBy: null, publishedAt: null, publishedBy: null, updatedAt: now };
          const [t] = await tx
            .insert(T)
            .values({ ssbId: m.ssbId, playerId: id, ...set })
            .onConflictDoUpdate({ target: [T.ssbId, T.playerId], set })
            .returning();
          return statusOf(t);
        });
        return c.json(out);
      })

      // Admin menerbitkan atau menarik siswa dari daftar talenta; hanya bila orang tua sudah setuju.
      .put("/players/:id/talent", requirePermission("talent.manage"), zv("json", talentPublishSchema), async (c) => {
        const m = member(c);
        const id = idOf(c.req.param("id"), "Siswa");
        const b = c.req.valid("json");
        const out = await withTenant(db, m.ssbId, async (tx) => {
          const [p] = await tx.select({ id: P.id }).from(P).where(and(eq(P.id, id), isNull(P.deletedAt))).limit(1);
          if (!p) throw notFound("Siswa");
          const [cur] = await tx.select().from(T).where(eq(T.playerId, id)).limit(1);
          if (b.published && !cur?.consentAt) throw new HttpError(409, "consent_required", "Orang tua belum menyetujui anaknya tampil di daftar talenta");
          const now = new Date();
          const set = {
            publishedAt: b.published ? (cur?.publishedAt ?? now) : null,
            publishedBy: b.published ? (cur?.publishedBy ?? m.userId) : null,
            headline: b.headline ?? null,
            updatedAt: now,
          };
          // Baris yang sudah ada diperbarui; INSERT ... ON CONFLICT tidak dipakai karena CHECK dievaluasi pada baris usulan lebih dulu.
          const [t] = cur
            ? await tx.update(T).set(set).where(eq(T.playerId, id)).returning()
            : await tx.insert(T).values({ ssbId: m.ssbId, playerId: id, headline: set.headline, updatedAt: now }).returning();
          return statusOf(t);
        });
        return c.json(out);
      })

      // ---- Daftar talenta (pemandu bakat dan admin) ----
      .get("/talent", requirePermission("talent.read"), async (c) => {
        const m = member(c);
        const position = c.req.query("position");
        const ku = c.req.query("ageGroupId");
        const q = (c.req.query("q") ?? "").trim().toLowerCase();
        if (ku && !UUID.test(ku)) throw new HttpError(400, "bad_request", "Id KU tidak valid");
        const out = await withTenant(db, m.ssbId, async (tx): Promise<TalentList> => {
          const rows = await tx
            .select({ p: P, t: T, ku: schema.ageGroup.name })
            .from(P)
            .innerJoin(T, and(eq(T.ssbId, P.ssbId), eq(T.playerId, P.id)))
            .leftJoin(schema.ageGroup, and(eq(schema.ageGroup.ssbId, P.ssbId), eq(schema.ageGroup.id, P.ageGroupId)))
            .where(and(tampil, ku ? eq(P.ageGroupId, ku) : undefined, position ? sql`${P.position}::text = ${position}` : undefined))
            .orderBy(asc(P.fullName))
            .limit(500);
          const filtered = rows.filter((r) => !q || r.p.fullName.toLowerCase().includes(q));
          const latest = new Map<string, number | null>();
          for (const r of filtered) {
            const v = await views(tx, eq(schema.assessment.playerId, r.p.id), false);
            latest.set(r.p.id, v.find((a) => a.overall !== null)?.overall ?? null);
          }
          const items: TalentCard[] = filtered.map((r) => ({
            playerId: r.p.id,
            fullName: r.p.fullName,
            age: umur(r.p.birthDate),
            position: r.p.position,
            ageGroup: r.ku,
            overall: latest.get(r.p.id) ?? null,
            headline: r.t.headline,
            photoV: photoVersion(r.p.photoKey),
          }));
          return { items, total: items.length };
        });
        c.header("cache-control", "private, no-store");
        return c.json(out);
      })

      .get("/talent/:id", requirePermission("talent.read"), async (c) => {
        const m = member(c);
        const id = idOf(c.req.param("id"), "Talenta");
        const out = await withTenant(db, m.ssbId, async (tx): Promise<TalentDetail> => {
          const r = await talentRow(tx, id);
          // Catatan dan nama penilai tidak ikut: itu penilaian internal pelatih.
          const list = (await views(tx, eq(schema.assessment.playerId, id), false)).map((a) => ({ ...a, note: null, assessor: null }));
          const att = await tx
            .select({ status: schema.attendance.status, n: sql<number>`count(*)::int` })
            .from(schema.attendance)
            .where(eq(schema.attendance.playerId, id))
            .groupBy(schema.attendance.status);
          const recorded = att.reduce((s, x) => s + x.n, 0);
          const hadir = att.find((x) => x.status === "hadir")?.n ?? 0;
          const [mine] = await tx
            .select({ id: schema.scoutInterest.id })
            .from(schema.scoutInterest)
            .where(and(eq(schema.scoutInterest.playerId, id), eq(schema.scoutInterest.scoutUserId, m.userId)))
            .limit(1);
          return {
            playerId: r.p.id,
            fullName: r.p.fullName,
            age: umur(r.p.birthDate),
            position: r.p.position,
            ageGroup: r.ku,
            overall: list.find((a) => a.overall !== null)?.overall ?? null,
            headline: r.t.headline,
            photoV: photoVersion(r.p.photoKey),
            heightCm: r.p.heightCm,
            weightKg: r.p.weightKg,
            jerseyNo: r.p.jerseyNo,
            attendance: { percent: recorded ? Math.round((hadir / recorded) * 1000) / 10 : null, recorded },
            assessments: list,
            interested: !!mine,
          };
        });
        c.header("cache-control", "private, no-store");
        return c.json(out);
      })

      .get("/talent/:id/photo", requirePermission("talent.read"), async (c) => {
        const m = member(c);
        const id = idOf(c.req.param("id"), "Talenta");
        const key = await withTenant(db, m.ssbId, async (tx) => (await talentRow(tx, id)).p.photoKey);
        const bytes = key ? await store.get(key) : null;
        if (!key || !bytes) throw notFound("Foto");
        return c.body(bytes, 200, {
          "content-type": photoMime(photoExt(key)),
          "cache-control": "private, max-age=3600",
          "x-content-type-options": "nosniff",
        });
      })

      .post("/talent/:id/interest", requirePermission("talent.interest"), zv("json", scoutInterestInputSchema), async (c) => {
        const m = member(c);
        const id = idOf(c.req.param("id"), "Talenta");
        await withTenant(db, m.ssbId, async (tx) => {
          await talentRow(tx, id);
          await tx
            .insert(schema.scoutInterest)
            .values({ ssbId: m.ssbId, scoutUserId: m.userId, playerId: id, note: c.req.valid("json").note ?? null })
            .onConflictDoNothing();
        });
        return c.json({ ok: true }, 201);
      })
  );
}
