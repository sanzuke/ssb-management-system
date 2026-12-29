import { Hono } from "hono";
import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { schema, withTenant, type Db, type Tx } from "@ssb/db";
import type { CoachAttendanceRecap } from "@ssb/shared";
import { HttpError } from "./errors";
import { requirePermission, type AppEnv } from "./auth/middleware";
import { coachRecapHtml, coachRecapXlsx } from "./report/coach-recap";
import { renderPdf } from "./report/pdf";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ts = schema.trainingSession;
const att = schema.coachAttendance;
const ca = schema.coachAssignment;

type Scope = { periodId: string | undefined; ageGroupId: string | undefined };
const scopeOf = (q: (k: string) => string | undefined): Scope => {
  const s = { periodId: q("periodId") || undefined, ageGroupId: q("ageGroupId") || undefined };
  for (const v of [s.periodId, s.ageGroupId]) if (v && !UUID.test(v)) throw new HttpError(400, "bad_request", "Id periode atau KU tidak valid");
  return s;
};

/** Tanggal hari ini di lapangan (WIB), YYYY-MM-DD. */
const todayWib = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

/**
 * Rekap seluruh SSB: siapa pun yang memegang izin `coach_attendance.recap` melihat semua staf, tanpa batas KU penugasan.
 * Staf yang tampil: yang ditugaskan pada rentang ini, ditambah yang punya catatan walau penugasannya sudah dihapus.
 */
async function recapOf(tx: Tx, { periodId, ageGroupId }: Scope): Promise<CoachAttendanceRecap> {
  const [period] = periodId
    ? await tx.select({ id: schema.period.id, name: schema.period.name }).from(schema.period).where(eq(schema.period.id, periodId)).limit(1)
    : [];
  const [group] = ageGroupId
    ? await tx.select({ id: schema.ageGroup.id, name: schema.ageGroup.name }).from(schema.ageGroup).where(eq(schema.ageGroup.id, ageGroupId)).limit(1)
    : [];
  if ((periodId && !period) || (ageGroupId && !group)) throw new HttpError(404, "not_found", "Periode atau KU tidak ditemukan");

  const inScope = and(periodId ? eq(ts.periodId, periodId) : undefined, ageGroupId ? eq(ts.ageGroupId, ageGroupId) : undefined);
  const counts = await tx
    .select({ userId: att.userId, status: att.status, n: sql<number>`count(*)::int` })
    .from(att)
    .innerJoin(ts, and(eq(ts.ssbId, att.ssbId), eq(ts.id, att.sessionId)))
    .where(inScope)
    .groupBy(att.userId, att.status);
  const [held] = await tx
    .select({ n: sql<number>`count(distinct ${att.sessionId})::int` })
    .from(att)
    .innerJoin(ts, and(eq(ts.ssbId, att.ssbId), eq(ts.id, att.sessionId)))
    .where(inScope);
  const assigned = await tx
    .selectDistinct({ userId: ca.userId, kuId: schema.ageGroup.id, kuName: schema.ageGroup.name, minAge: schema.ageGroup.minAge })
    .from(ca)
    .innerJoin(schema.ageGroup, and(eq(schema.ageGroup.ssbId, ca.ssbId), eq(schema.ageGroup.id, ca.ageGroupId)))
    .where(and(periodId ? eq(ca.periodId, periodId) : undefined, ageGroupId ? eq(ca.ageGroupId, ageGroupId) : undefined))
    .orderBy(asc(schema.ageGroup.minAge), asc(schema.ageGroup.name));
  // Sesi yang sudah lewat, stafnya bertugas, tetapi absensinya tidak pernah diisi. Distinct: periode yang tumpang tindih tidak dihitung dua kali.
  const missing = await tx
    .select({ userId: ca.userId, n: sql<number>`count(distinct ${ts.id})::int` })
    .from(ca)
    .innerJoin(schema.period, and(eq(schema.period.ssbId, ca.ssbId), eq(schema.period.id, ca.periodId)))
    .innerJoin(
      ts,
      and(eq(ts.ssbId, ca.ssbId), eq(ts.ageGroupId, ca.ageGroupId), sql`${ts.sessionDate} between ${schema.period.startDate} and ${schema.period.endDate}`),
    )
    .where(
      and(
        inScope,
        lt(ts.sessionDate, todayWib()),
        sql`not exists (select 1 from coach_attendance a where a.session_id = ${ts.id} and a.user_id = ${ca.userId})`,
      ),
    )
    .groupBy(ca.userId);

  const ids = [...new Set([...assigned, ...counts, ...missing].map((r) => r.userId))];
  const users = ids.length
    ? await tx
        .select({ userId: schema.appUser.id, name: schema.appUser.name, role: schema.appUser.role, staffNo: schema.appUser.staffNo })
        .from(schema.appUser)
        .where(inArray(schema.appUser.id, ids))
        .orderBy(asc(schema.appUser.name), asc(schema.appUser.id))
    : [];
  return {
    period: period ?? null,
    ageGroup: group ?? null,
    sessionsHeld: held?.n ?? 0,
    rows: users.map((u) => {
      const t = { hadir: 0, izin: 0, sakit: 0, alpa: 0 };
      for (const x of counts) if (x.userId === u.userId) t[x.status] = x.n;
      const recorded = t.hadir + t.izin + t.sakit + t.alpa;
      return {
        ...u,
        ageGroups: assigned.filter((a) => a.userId === u.userId).map((a) => ({ id: a.kuId, name: a.kuName })),
        ...t,
        recorded,
        unrecorded: missing.find((x) => x.userId === u.userId)?.n ?? 0,
        percent: recorded ? Math.round((t.hadir / recorded) * 1000) / 10 : null,
      };
    }),
  };
}

export function coachRecapRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get("/coach-attendance/summary", requirePermission("coach_attendance.recap"), async (c) => {
      const scope = scopeOf((k) => c.req.query(k));
      return c.json(await withTenant(db, c.get("auth")!.member!.ssbId, (tx) => recapOf(tx, scope)));
    })

    .get("/coach-attendance/summary/export", requirePermission("coach_attendance.recap"), async (c) => {
      const scope = scopeOf((k) => c.req.query(k));
      const format = c.req.query("format");
      if (format !== "xlsx" && format !== "pdf") throw new HttpError(400, "bad_request", "Format harus xlsx atau pdf");
      const { ssbName, recap } = await withTenant(db, c.get("auth")!.member!.ssbId, async (tx) => {
        const recap = await recapOf(tx, scope);
        const [s] = await tx.select({ name: schema.ssb.name }).from(schema.ssb).limit(1);
        return { ssbName: s?.name ?? "", recap };
      });
      const now = new Date();
      let bytes: Uint8Array;
      if (format === "xlsx") bytes = await coachRecapXlsx(recap, ssbName, now);
      else
        try {
          bytes = await renderPdf(coachRecapHtml(recap, ssbName, now));
        } catch (e) {
          c.get("logger")?.log("error", "coach_recap_pdf_failed", { reqId: c.get("reqId"), err: e instanceof Error ? e.message : String(e) });
          throw new HttpError(503, "report_unavailable", "PDF belum bisa dibuat sekarang. Coba lagi, atau unduh versi Excel.");
        }
      return c.body(bytes as unknown as ArrayBuffer, 200, {
        "Content-Type": format === "xlsx" ? XLSX : "application/pdf",
        "Content-Disposition": `attachment; filename="rekap-kehadiran-pelatih-${todayWib()}.${format}"`,
        "Cache-Control": "private, no-store",
      });
    });
}
