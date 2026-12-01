import { Hono } from "hono";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { schema, withTenant, type Db, type Tx } from "@ssb/db";
import {
  assessmentAspects,
  assessmentInputSchema,
  defaultIndicators,
  hitungTren,
  indicatorDefaultsSchema,
  indicatorInputSchema,
  indicatorPatchSchema,
  type AspectSummary,
  type AssessmentAspect,
  type AssessmentHistoryRow,
  type AssessmentIndicator,
  type AssessmentView,
  developmentPlanInputSchema,
  type DevelopmentPlanItem,
  type SquadRow,
} from "@ssb/shared";
import { HttpError } from "./errors";
import { requirePermission, type AppEnv, type Member } from "./auth/middleware";
import { isUniqueViolation } from "./auth/service";
import { visibleTo as playersVisibleTo } from "./players";
import { activeInjuries } from "./injuries";
import { type Notifier } from "./push";
import { zv } from "./validator";
import { reportHtml, type ReportData } from "./report/html";
import { renderPdf, reportUnavailable } from "./report/pdf";
import { photoMime, photoStore, sniffImage } from "./photo";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = (what: string) => new HttpError(404, "not_found", `${what} tidak ditemukan`);
const idOf = (raw: string, what: string) => {
  if (!UUID.test(raw)) throw notFound(what);
  return raw;
};
const isFk = (e: unknown) => (e as { code?: string })?.code === "23503" || (e as { cause?: { code?: string } })?.cause?.code === "23503";
const round1 = (n: number) => Math.round(n * 10) / 10;
const A = schema.assessment;
const I = schema.assessmentIndicator;
const S = schema.assessmentScore;

/** Menyusun tampilan penilaian: skor per indikator, rata-rata per aspek, dan rata-rata keseluruhan. */
export async function views(tx: Tx, where: ReturnType<typeof and>, publishedOnly: boolean): Promise<AssessmentView[]> {
  const rows = await tx
    .select({
      id: A.id,
      assessedOn: A.assessedOn,
      note: A.note,
      publishedAt: A.publishedAt,
      assessor: schema.appUser.name,
      perId: schema.period.id,
      perName: schema.period.name,
      perStart: schema.period.startDate,
      perEnd: schema.period.endDate,
      kuId: schema.ageGroup.id,
      kuName: schema.ageGroup.name,
    })
    .from(A)
    .innerJoin(schema.period, and(eq(schema.period.ssbId, A.ssbId), eq(schema.period.id, A.periodId)))
    .innerJoin(schema.ageGroup, and(eq(schema.ageGroup.ssbId, A.ssbId), eq(schema.ageGroup.id, A.ageGroupId)))
    .leftJoin(schema.appUser, and(eq(schema.appUser.ssbId, A.ssbId), eq(schema.appUser.id, A.assessorId)))
    .where(and(where, publishedOnly ? isNotNull(A.publishedAt) : undefined))
    .orderBy(desc(schema.period.startDate));
  if (rows.length === 0) return [];
  const scores = await tx
    .select({ assessmentId: S.assessmentId, indicatorId: I.id, aspect: I.aspect, name: I.name, sort: I.sortOrder, score: S.score })
    .from(S)
    .innerJoin(I, and(eq(I.ssbId, S.ssbId), eq(I.id, S.indicatorId)))
    .where(
      inArray(
        S.assessmentId,
        rows.map((r) => r.id),
      ),
    )
    .orderBy(asc(I.sortOrder), asc(I.name));
  return rows.map((r) => {
    const mine = scores.filter((x) => x.assessmentId === r.id);
    const aspects = assessmentAspects
      .map((a) => ({ aspect: a, list: mine.filter((x) => x.aspect === a) }))
      .filter((x) => x.list.length > 0)
      .map((x) => ({ aspect: x.aspect, average: round1(x.list.reduce((t, y) => t + y.score, 0) / x.list.length) }));
    return {
      id: r.id,
      period: { id: r.perId, name: r.perName, startDate: r.perStart, endDate: r.perEnd },
      ageGroup: { id: r.kuId, name: r.kuName },
      assessedOn: r.assessedOn,
      note: r.note,
      assessor: r.assessor,
      publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
      scores: mine.map(({ indicatorId, aspect, name, score }) => ({ indicatorId, aspect: aspect as AssessmentAspect, name, score })),
      aspects,
      overall: mine.length ? round1(mine.reduce((t, y) => t + y.score, 0) / mine.length) : null,
    };
  });
}

const D = schema.developmentPlanItem;
async function planItems(tx: Tx, playerId: string, periodId: string): Promise<DevelopmentPlanItem[]> {
  const rows = await tx
    .select({ id: D.id, aspect: D.aspect, area: D.area, target: D.target, note: D.note })
    .from(D)
    .where(and(eq(D.playerId, playerId), eq(D.periodId, periodId)))
    .orderBy(asc(D.sortOrder), asc(D.createdAt));
  return rows.map((r) => ({ ...r, aspect: r.aspect as AssessmentAspect | null }));
}

export function assessmentRoutes(db: Db, opts: { notifier: Notifier; uploadDir: string }) {
  const member = (c: { get: (k: "auth") => any }) => c.get("auth")!.member as Member;

  /** Siswa yang boleh dilihat peran ini (sama dengan daftar siswa); di luar batas dijawab 404. */
  const visiblePlayer = async (tx: Tx, m: Member, id: string) => {
    const [p] = await tx
      .select({ id: schema.player.id, ageGroupId: schema.player.ageGroupId, fullName: schema.player.fullName })
      .from(schema.player)
      .where(and(eq(schema.player.id, id), playersVisibleTo(m)))
      .limit(1);
    if (!p) throw notFound("Siswa");
    return p;
  };
  const indicatorRow = (r: typeof I.$inferSelect): AssessmentIndicator => ({
    id: r.id,
    ageGroupId: r.ageGroupId,
    aspect: r.aspect as AssessmentAspect,
    name: r.name,
    sortOrder: r.sortOrder,
    active: r.active,
  });

  const photos = photoStore(opts.uploadDir);
  /** Gambar tersimpan sebagai data URI agar rapor berdiri sendiri; null bila tidak ada atau bukan gambar. */
  const dataUri = async (key: string | null | undefined) => {
    const bytes = key ? await photos.get(key) : null;
    const ext = bytes ? sniffImage(bytes) : null;
    return bytes && ext ? `data:${photoMime(ext)};base64,${Buffer.from(bytes).toString("base64")}` : null;
  };
  /** Semua data rapor satu periode. Akses sama dengan membaca penilaian: orang tua hanya yang sudah terbit dan hanya anaknya. */
  const loadReport = (m: Member, playerId: string, periodId: string): Promise<ReportData> =>
    withTenant(db, m.ssbId, async (tx) => {
      await visiblePlayer(tx, m, playerId);
      const all = await views(tx, eq(A.playerId, playerId), m.role === "orang_tua");
      const i = all.findIndex((x) => x.period.id === periodId);
      if (i < 0) throw notFound("Penilaian");
      const [pl] = await tx
        .select({ fullName: schema.player.fullName, photoKey: schema.player.photoKey })
        .from(schema.player)
        .where(and(eq(schema.player.id, playerId), isNull(schema.player.deletedAt)))
        .limit(1);
      const [s] = await tx
        .select({ name: schema.ssb.name, city: schema.ssb.city, province: schema.ssb.province, logoKey: schema.ssb.logoKey })
        .from(schema.ssb)
        .limit(1);
      const rows = await tx
        .select({ status: schema.attendance.status, n: sql<number>`count(*)::int` })
        .from(schema.attendance)
        .innerJoin(
          schema.trainingSession,
          and(eq(schema.trainingSession.ssbId, schema.attendance.ssbId), eq(schema.trainingSession.id, schema.attendance.sessionId)),
        )
        .where(and(eq(schema.attendance.playerId, playerId), eq(schema.trainingSession.periodId, periodId)))
        .groupBy(schema.attendance.status);
      const n = (st: string) => rows.find((r) => r.status === st)?.n ?? 0;
      const attendance = { hadir: n("hadir"), izin: n("izin"), sakit: n("sakit"), alpa: n("alpa"), percent: null as number | null };
      const total = attendance.hadir + attendance.izin + attendance.sakit + attendance.alpa;
      if (total > 0) attendance.percent = Math.round((attendance.hadir / total) * 1000) / 10;
      const plan = await planItems(tx, playerId, periodId);
      const [photoDataUri, ssbLogoDataUri] = await Promise.all([dataUri(pl?.photoKey), dataUri(s?.logoKey)]);
      return {
        ssbName: s?.name ?? "",
        ssbLogoDataUri,
        ssbAddress: [s?.city, s?.province].filter(Boolean).join(", ") || null,
        player: { fullName: pl!.fullName, photoDataUri },
        assessment: all[i]!,
        previous: all[i + 1],
        attendance,
        plan,
        generatedAt: new Date(),
      };
    });

  return (
    new Hono<AppEnv>()
      // ---- Template indikator per KU ----
      .get("/assessment-indicators", requirePermission("master.read"), async (c) => {
        const m = member(c);
        const ku = c.req.query("ageGroupId");
        if (ku && !UUID.test(ku)) return c.json([]);
        const rows = await withTenant(db, m.ssbId, (tx) =>
          tx
            .select()
            .from(I)
            .where(ku ? eq(I.ageGroupId, ku) : undefined)
            .orderBy(asc(I.ageGroupId), asc(I.sortOrder), asc(I.name)),
        );
        return c.json(rows.map(indicatorRow));
      })

      .post("/assessment-indicators", requirePermission("master.write"), zv("json", indicatorInputSchema), async (c) => {
        const m = member(c);
        const b = c.req.valid("json");
        try {
          const row = await withTenant(db, m.ssbId, async (tx) => {
            const [mx] = await tx
              .select({ n: sql<number>`coalesce(max(${I.sortOrder}), 0)::int` })
              .from(I)
              .where(eq(I.ageGroupId, b.ageGroupId));
            const [r] = await tx
              .insert(I)
              .values({ ssbId: m.ssbId, ageGroupId: b.ageGroupId, aspect: b.aspect, name: b.name, sortOrder: (mx?.n ?? 0) + 1 })
              .returning();
            return r!;
          });
          return c.json(indicatorRow(row), 201);
        } catch (e) {
          if (isUniqueViolation(e)) throw new HttpError(409, "duplicate", "Indikator dengan nama ini sudah ada di KU ini");
          if (isFk(e)) throw new HttpError(422, "reference_invalid", "KU tidak ditemukan di SSB ini");
          throw e;
        }
      })

      // Memasang usulan awal (belum divalidasi pelatih berlisensi). Yang sudah ada dilewati, jadi aman diulang.
      .post("/assessment-indicators/defaults", requirePermission("master.write"), zv("json", indicatorDefaultsSchema), async (c) => {
        const m = member(c);
        const { ageGroupId } = c.req.valid("json");
        try {
          const rows = await withTenant(db, m.ssbId, async (tx) => {
            const [mx] = await tx
              .select({ n: sql<number>`coalesce(max(${I.sortOrder}), 0)::int` })
              .from(I)
              .where(eq(I.ageGroupId, ageGroupId));
            let order = mx?.n ?? 0;
            const values = assessmentAspects.flatMap((aspect) =>
              defaultIndicators[aspect].map((name) => ({ ssbId: m.ssbId, ageGroupId, aspect, name, sortOrder: ++order })),
            );
            await tx
              .insert(I)
              .values(values)
              .onConflictDoNothing({ target: [I.ssbId, I.ageGroupId, I.name] });
            return tx.select().from(I).where(eq(I.ageGroupId, ageGroupId)).orderBy(asc(I.sortOrder), asc(I.name));
          });
          return c.json(rows.map(indicatorRow), 201);
        } catch (e) {
          if (isFk(e)) throw new HttpError(422, "reference_invalid", "KU tidak ditemukan di SSB ini");
          throw e;
        }
      })

      .patch("/assessment-indicators/:id", requirePermission("master.write"), zv("json", indicatorPatchSchema), async (c) => {
        const m = member(c);
        const id = idOf(c.req.param("id"), "Indikator");
        const b = c.req.valid("json");
        try {
          const row = await withTenant(db, m.ssbId, async (tx) => {
            const [r] = await tx
              .update(I)
              .set({ name: b.name, active: b.active, ...(b.sortOrder !== undefined ? { sortOrder: b.sortOrder } : {}) })
              .where(eq(I.id, id))
              .returning();
            return r;
          });
          if (!row) throw notFound("Indikator");
          return c.json(indicatorRow(row));
        } catch (e) {
          if (isUniqueViolation(e)) throw new HttpError(409, "duplicate", "Indikator dengan nama ini sudah ada di KU ini");
          throw e;
        }
      })

      .delete("/assessment-indicators/:id", requirePermission("master.write"), async (c) => {
        const m = member(c);
        const id = idOf(c.req.param("id"), "Indikator");
        try {
          const rows = await withTenant(db, m.ssbId, (tx) => tx.delete(I).where(eq(I.id, id)).returning({ id: I.id }));
          if (rows.length === 0) throw notFound("Indikator");
          return c.body(null, 204);
        } catch (e) {
          if (isFk(e)) throw new HttpError(409, "in_use", "Indikator sudah dipakai penilaian. Nonaktifkan saja agar riwayat tetap utuh.");
          throw e;
        }
      })

      // Tabel skuad untuk staf: penilaian terbaru yang punya skor (termasuk draf) dan tren tiap siswa yang boleh dilihat
      // peran ini. Pelatih dan korlas hanya mendapat siswa di KU yang ditugaskan (aturan yang sama dengan daftar siswa).
      .get("/squad", requirePermission("squad.read"), async (c) => {
        const m = member(c);
        const out = await withTenant(db, m.ssbId, async (tx): Promise<SquadRow[]> => {
          const ids = (await tx.select({ id: schema.player.id }).from(schema.player).where(playersVisibleTo(m)).limit(500)).map((r) => r.id);
          if (ids.length === 0) return [];
          const cedera = await activeInjuries(tx, ids);
          const penilaian = await tx
            .select({ id: A.id, playerId: A.playerId, publishedAt: A.publishedAt, periodName: schema.period.name })
            .from(A)
            .innerJoin(schema.period, and(eq(schema.period.ssbId, A.ssbId), eq(schema.period.id, A.periodId)))
            .where(inArray(A.playerId, ids))
            .orderBy(asc(schema.period.startDate), asc(A.assessedOn));
          const skor =
            penilaian.length === 0
              ? []
              : await tx
                  .select({ assessmentId: S.assessmentId, aspect: I.aspect, score: S.score })
                  .from(S)
                  .innerJoin(I, and(eq(I.ssbId, S.ssbId), eq(I.id, S.indicatorId)))
                  .where(
                    inArray(
                      S.assessmentId,
                      penilaian.map((r) => r.id),
                    ),
                  );
          const perPenilaian = new Map<string, { aspect: string; score: number }[]>();
          for (const r of skor) perPenilaian.set(r.assessmentId, [...(perPenilaian.get(r.assessmentId) ?? []), r]);
          // Per pemain, dari periode tertua: hanya penilaian yang punya skor.
          const perPemain = new Map<string, { periodName: string; published: boolean; overall: number; aspects: SquadRow["aspects"] }[]>();
          for (const p of penilaian) {
            const s = perPenilaian.get(p.id);
            if (!s?.length) continue;
            const aspects = assessmentAspects
              .map((a) => ({ aspect: a, list: s.filter((x) => x.aspect === a) }))
              .filter((x) => x.list.length > 0)
              .map((x) => ({ aspect: x.aspect, average: round1(x.list.reduce((t, y) => t + y.score, 0) / x.list.length) }));
            const ada = perPemain.get(p.playerId) ?? [];
            ada.push({ periodName: p.periodName, published: p.publishedAt !== null, overall: round1(s.reduce((t, y) => t + y.score, 0) / s.length), aspects });
            perPemain.set(p.playerId, ada);
          }
          return ids.map((playerId) => {
            const list = perPemain.get(playerId) ?? [];
            const terbaru = list[list.length - 1];
            return {
              playerId,
              periodName: terbaru?.periodName ?? null,
              overall: terbaru?.overall ?? null,
              aspects: terbaru?.aspects ?? [],
              published: terbaru?.published ?? false,
              tren: hitungTren(list.map((x) => x.overall)),
              injury: cedera.get(playerId) ?? null,
            };
          });
        });
        return c.json(out);
      })

      // Rata-rata skor per aspek untuk dua periode terbaru yang punya penilaian (radar di dasbor).
      // Dihitung dari siswa yang boleh dilihat peran pemanggil; orang tua hanya penilaian yang sudah terbit.
      .get("/assessment-aspects", requirePermission("assessment.read"), async (c) => {
        const m = member(c);
        const out = await withTenant(db, m.ssbId, async (tx): Promise<AspectSummary[]> => {
          const ids = (await tx.select({ id: schema.player.id }).from(schema.player).where(playersVisibleTo(m)).limit(500)).map((r) => r.id);
          if (ids.length === 0) return [];
          const rows = await tx
            .select({
              periodId: schema.period.id,
              periodName: schema.period.name,
              start: schema.period.startDate,
              aspect: I.aspect,
              rata: sql<string>`avg(${S.score})`,
              jumlah: sql<number>`count(distinct ${A.id})::int`,
            })
            .from(S)
            .innerJoin(A, and(eq(A.ssbId, S.ssbId), eq(A.id, S.assessmentId)))
            .innerJoin(I, and(eq(I.ssbId, S.ssbId), eq(I.id, S.indicatorId)))
            .innerJoin(schema.period, and(eq(schema.period.ssbId, A.ssbId), eq(schema.period.id, A.periodId)))
            .where(and(inArray(A.playerId, ids), m.role === "orang_tua" ? isNotNull(A.publishedAt) : undefined))
            .groupBy(schema.period.id, schema.period.name, schema.period.startDate, I.aspect);
          const perPeriode = new Map<string, AspectSummary>();
          for (const r of rows) {
            const p = perPeriode.get(r.periodId) ?? { period: { id: r.periodId, name: r.periodName, startDate: r.start }, assessments: 0, aspects: [] };
            p.assessments = Math.max(p.assessments, r.jumlah);
            p.aspects.push({ aspect: r.aspect as AssessmentAspect, average: round1(Number(r.rata)) });
            perPeriode.set(r.periodId, p);
          }
          const urutAspek = (a: AssessmentAspect) => assessmentAspects.indexOf(a);
          return [...perPeriode.values()]
            .sort((a, b) => b.period.startDate.localeCompare(a.period.startDate))
            .slice(0, 2)
            .map((p) => ({ ...p, aspects: p.aspects.sort((x, y) => urutAspek(x.aspect) - urutAspek(y.aspect)) }));
        });
        return c.json(out);
      })

      // ---- Penilaian per siswa per periode ----
      .get("/players/:playerId/assessments", requirePermission("assessment.read"), async (c) => {
        const m = member(c);
        const playerId = idOf(c.req.param("playerId"), "Siswa");
        const out = await withTenant(db, m.ssbId, async (tx) => {
          await visiblePlayer(tx, m, playerId);
          // Orang tua hanya melihat penilaian yang sudah diterbitkan.
          return views(tx, eq(A.playerId, playerId), m.role === "orang_tua");
        });
        return c.json(out);
      })

      // Pratinjau rapor: HTML yang sama dengan sumber PDF. CSP menutup skrip dan sumber luar; hanya gambar data: (foto) yang boleh.
      .get("/players/:playerId/assessments/:periodId/report/preview", requirePermission("assessment.read"), async (c) => {
        const data = await loadReport(member(c), idOf(c.req.param("playerId"), "Siswa"), idOf(c.req.param("periodId"), "Periode"));
        return c.html(reportHtml(data), 200, {
          "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'self'",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        });
      })

      // Rapor PDF satu periode.
      .get("/players/:playerId/assessments/:periodId/report", requirePermission("assessment.read"), async (c) => {
        const data = await loadReport(member(c), idOf(c.req.param("playerId"), "Siswa"), idOf(c.req.param("periodId"), "Periode"));
        let pdf: Uint8Array;
        try {
          pdf = await renderPdf(reportHtml(data));
        } catch (e) {
          c.get("logger")?.log("error", "report_failed", { reqId: c.get("reqId"), err: e instanceof Error ? e.message : String(e) });
          throw reportUnavailable();
        }
        const file = `rapor-${data.player.fullName}-${data.assessment.period.name}`.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
        return c.body(pdf as unknown as ArrayBuffer, 200, {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="rapor.pdf"; filename*=UTF-8''${encodeURIComponent(file)}.pdf`,
          "Cache-Control": "private, no-store",
        });
      })

      // ---- Rencana pengembangan per siswa per periode ----
      // Orang tua hanya melihatnya bila penilaian periode itu sudah terbit (rencana ikut dalam rapor periode itu).
      .get("/players/:playerId/development-plan/:periodId", requirePermission("assessment.read"), async (c) => {
        const m = member(c);
        const playerId = idOf(c.req.param("playerId"), "Siswa");
        const periodId = idOf(c.req.param("periodId"), "Periode");
        const items = await withTenant(db, m.ssbId, async (tx) => {
          await visiblePlayer(tx, m, playerId);
          if (m.role === "orang_tua") {
            const [pub] = await tx
              .select({ id: A.id })
              .from(A)
              .where(and(eq(A.playerId, playerId), eq(A.periodId, periodId), isNotNull(A.publishedAt)))
              .limit(1);
            if (!pub) throw notFound("Rencana pengembangan");
          }
          return planItems(tx, playerId, periodId);
        });
        return c.json({ items });
      })
      .put("/players/:playerId/development-plan/:periodId", requirePermission("assessment.write"), zv("json", developmentPlanInputSchema), async (c) => {
        const m = member(c);
        const playerId = idOf(c.req.param("playerId"), "Siswa");
        const periodId = idOf(c.req.param("periodId"), "Periode");
        const b = c.req.valid("json");
        const items = await withTenant(db, m.ssbId, async (tx) => {
          await visiblePlayer(tx, m, playerId);
          const [per] = await tx.select({ id: schema.period.id }).from(schema.period).where(eq(schema.period.id, periodId)).limit(1);
          if (!per) throw notFound("Periode");
          await tx.delete(D).where(and(eq(D.playerId, playerId), eq(D.periodId, periodId)));
          if (b.items.length > 0)
            await tx.insert(D).values(
              b.items.map((x, n) => ({
                ssbId: m.ssbId,
                playerId,
                periodId,
                aspect: x.aspect ?? null,
                area: x.area,
                target: x.target || null,
                note: x.note || null,
                sortOrder: n,
                createdBy: m.userId,
              })),
            );
          return planItems(tx, playerId, periodId);
        });
        return c.json({ items });
      })

      .put("/players/:playerId/assessments/:periodId", requirePermission("assessment.write"), zv("json", assessmentInputSchema), async (c) => {
        const m = member(c);
        const playerId = idOf(c.req.param("playerId"), "Siswa");
        const periodId = idOf(c.req.param("periodId"), "Periode");
        const b = c.req.valid("json");
        const ids = b.scores.map((x) => x.indicatorId);
        if (new Set(ids).size !== ids.length) throw new HttpError(422, "duplicate_indicator", "Satu indikator hanya boleh muncul sekali");
        const out = await withTenant(db, m.ssbId, async (tx) => {
          const player = await visiblePlayer(tx, m, playerId);
          if (!player.ageGroupId) throw new HttpError(422, "no_age_group", "Siswa belum punya KU, jadi belum bisa dinilai");
          const [period] = await tx.select({ id: schema.period.id }).from(schema.period).where(eq(schema.period.id, periodId)).limit(1);
          if (!period) throw notFound("Periode");
          const valid = await tx
            .select({ id: I.id })
            .from(I)
            .where(and(eq(I.ageGroupId, player.ageGroupId), eq(I.active, true), inArray(I.id, ids)));
          if (valid.length !== ids.length)
            throw new HttpError(422, "indicator_invalid", "Ada indikator yang bukan milik KU siswa ini atau sudah dinonaktifkan");

          const [a] = await tx
            .insert(A)
            .values({
              ssbId: m.ssbId,
              playerId,
              periodId,
              ageGroupId: player.ageGroupId,
              assessedOn: b.assessedOn ?? new Date().toISOString().slice(0, 10),
              note: b.note || null,
              assessorId: m.userId,
            })
            .onConflictDoUpdate({
              target: [A.ssbId, A.playerId, A.periodId],
              set: {
                ageGroupId: player.ageGroupId,
                ...(b.assessedOn ? { assessedOn: b.assessedOn } : {}),
                note: b.note || null,
                assessorId: m.userId,
                updatedAt: sql`now()`,
              },
            })
            .returning({ id: A.id });
          const assessmentId = a!.id;
          const before = await tx.select({ indicatorId: S.indicatorId, score: S.score }).from(S).where(eq(S.assessmentId, assessmentId));
          const old = new Map(before.map((x) => [x.indicatorId, x.score]));
          for (const x of b.scores) {
            if (old.get(x.indicatorId) === x.score) continue;
            await tx
              .insert(S)
              .values({ ssbId: m.ssbId, assessmentId, indicatorId: x.indicatorId, score: x.score })
              .onConflictDoUpdate({ target: [S.assessmentId, S.indicatorId], set: { score: x.score } });
            await tx.insert(schema.assessmentScoreLog).values({
              ssbId: m.ssbId,
              assessmentId,
              indicatorId: x.indicatorId,
              oldScore: old.get(x.indicatorId) ?? null,
              newScore: x.score,
              changedBy: m.userId,
            });
          }
          return (await views(tx, eq(A.id, assessmentId), false))[0]!;
        });
        return c.json(out);
      })

      .post("/players/:playerId/assessments/:periodId/publish", requirePermission("report.publish"), async (c) => publish(c, true))
      .delete("/players/:playerId/assessments/:periodId/publish", requirePermission("report.publish"), async (c) => publish(c, false))

      .get("/players/:playerId/assessments/:periodId/history", requirePermission("assessment.read"), async (c) => {
        const m = member(c);
        if (m.role === "orang_tua") throw new HttpError(403, "forbidden", "Anda tidak punya izin untuk tindakan ini");
        const playerId = idOf(c.req.param("playerId"), "Siswa");
        const periodId = idOf(c.req.param("periodId"), "Periode");
        const out = await withTenant(db, m.ssbId, async (tx): Promise<AssessmentHistoryRow[]> => {
          await visiblePlayer(tx, m, playerId);
          const [a] = await tx
            .select({ id: A.id })
            .from(A)
            .where(and(eq(A.playerId, playerId), eq(A.periodId, periodId)))
            .limit(1);
          if (!a) throw notFound("Penilaian");
          const rows = await tx
            .select({
              indicator: I.name,
              aspect: I.aspect,
              from: schema.assessmentScoreLog.oldScore,
              to: schema.assessmentScoreLog.newScore,
              by: schema.appUser.name,
              at: schema.assessmentScoreLog.changedAt,
            })
            .from(schema.assessmentScoreLog)
            .innerJoin(I, and(eq(I.ssbId, schema.assessmentScoreLog.ssbId), eq(I.id, schema.assessmentScoreLog.indicatorId)))
            .leftJoin(
              schema.appUser,
              and(eq(schema.appUser.ssbId, schema.assessmentScoreLog.ssbId), eq(schema.appUser.id, schema.assessmentScoreLog.changedBy)),
            )
            .where(eq(schema.assessmentScoreLog.assessmentId, a.id))
            .orderBy(desc(schema.assessmentScoreLog.changedAt), asc(I.name));
          return rows.map((r) => ({ indicator: r.indicator, aspect: r.aspect as AssessmentAspect, from: r.from, to: r.to, by: r.by, at: r.at.toISOString() }));
        });
        return c.json(out);
      })
  );

  async function publish(c: any, on: boolean) {
    const m = member(c);
    const playerId = idOf(c.req.param("playerId"), "Siswa");
    const periodId = idOf(c.req.param("periodId"), "Periode");
    const { view, firstTime, playerName, periodName } = await withTenant(db, m.ssbId, async (tx) => {
      const p = await visiblePlayer(tx, m, playerId);
      const [a] = await tx
        .select({ id: A.id, publishedAt: A.publishedAt, periodName: schema.period.name })
        .from(A)
        .innerJoin(schema.period, and(eq(schema.period.ssbId, A.ssbId), eq(schema.period.id, A.periodId)))
        .where(and(eq(A.playerId, playerId), eq(A.periodId, periodId)))
        .limit(1);
      if (!a) throw notFound("Penilaian");
      await tx
        .update(A)
        .set({ publishedAt: on ? (a.publishedAt ?? sql`now()`) : null })
        .where(eq(A.id, a.id));
      return { view: (await views(tx, eq(A.id, a.id), false))[0]!, firstTime: on && !a.publishedAt, playerName: p.fullName, periodName: a.periodName };
    });
    // Hanya penerbitan pertama yang memberi tahu orang tua; menerbitkan ulang yang sudah terbit tidak mengirim lagi.
    if (firstTime) {
      opts.notifier.toGuardiansOfPlayers(m.ssbId, [playerId], () => ({
        type: "report_published",
        title: "Rapor baru tersedia",
        body: `Rapor ${playerName} periode ${periodName} sudah terbit`,
        route: `/siswa/${playerId}/rapor`,
      }));
    }
    return c.json(view);
  }
}
