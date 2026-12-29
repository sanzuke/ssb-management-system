import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { createDb, schema, withTenant } from "@ssb/db";
import { apiErrorSchema, type AttendanceStatus, type CoachAttendanceRecap, type CoachAttendanceRoster } from "@ssb/shared";
import { createApp } from "./app";

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;
const iso = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

run("absensi pelatih dan staf sesi", () => {
  const { db, client } = createDb(url!);
  const app = createApp(
    db,
    { NODE_ENV: "test", ALLOWED_ORIGINS: "http://localhost:3001", WEB_URL: "http://web.test", SESSION_SECRET: "x".repeat(40) },
    { google: null },
  );
  const uid = randomUUID().slice(0, 8);
  const PASS = "kata-sandi-panjang-1";
  const ssbIds: string[] = [];

  const call = (method: string, path: string, cookie?: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      ...(method !== "GET" && method !== "DELETE" ? { body: JSON.stringify(body ?? {}) } : {}),
    });
  const sessionOf = (res: Response) =>
    res.headers
      .getSetCookie()
      .find((c) => c.startsWith("ssb_session="))!
      .split(";")[0]!;
  const json = async <T = unknown>(res: Response) => (await res.json()) as T;
  const errorCode = async (res: Response) => apiErrorSchema.parse(await res.json()).error.code;

  /** SSB dengan KU-10 dan KU-12, periode berjalan, staf KU-10 (dua pelatih, official, manager, medis) dan satu pelatih KU-12. */
  async function world(tag: string) {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `S ${tag}`,
      slug: `s-${tag}-${uid}`,
      adminName: "Admin",
      email: `admin-${tag}-${uid}@uji.test`,
      password: PASS,
    });
    expect(reg.status).toBe(201);
    const { ssbId } = await json<{ ssbId: string }>(reg);
    ssbIds.push(ssbId);
    const admin = sessionOf(reg);
    const adminId = (await json<{ active: { userId: string } }>(await call("GET", "/auth/me", admin))).active.userId;
    const ku10 = (await json<{ id: string }>(await call("POST", "/age-groups", admin, { name: "KU-10", minAge: 9, maxAge: 10 }))).id;
    const ku12 = (await json<{ id: string }>(await call("POST", "/age-groups", admin, { name: "KU-12", minAge: 11, maxAge: 12 }))).id;
    const period = (
      await json<{ id: string }>(await call("POST", "/periods", admin, { name: "Musim", startDate: iso(-60), endDate: iso(90) }))
    ).id;
    const join = async (role: string, ageGroupId?: string) => {
      const { token } = await json<{ token: string }>(await call("POST", "/invitations", admin, { role }));
      const acc = await call("POST", `/invitations/${token}/accept`, undefined, {
        name: role,
        email: `${role}-${randomUUID().slice(0, 6)}-${uid}@uji.test`,
        password: PASS,
      });
      expect(acc.status).toBe(201);
      const cookie = sessionOf(acc);
      const { active } = await json<{ active: { userId: string } }>(await call("GET", "/auth/me", cookie));
      if (ageGroupId) expect((await call("POST", "/assignments", admin, { userId: active.userId, ageGroupId, periodId: period })).status).toBe(201);
      return { cookie, userId: active.userId };
    };
    const pelatih1 = await join("pelatih", ku10);
    const pelatih2 = await join("pelatih", ku10);
    const official = await join("official", ku10);
    const manager = await join("manager", ku10);
    const medis = await join("medis", ku10);
    const pelatihLain = await join("pelatih", ku12);
    const mk = async (ageGroupId: string, date: string) =>
      (await json<{ id: string }[]>(await call("POST", "/sessions", admin, { ageGroupId, sessionDate: date, startTime: "16:00" })))[0]!.id;
    const s10 = await mk(ku10, iso(-1));
    const s12 = await mk(ku12, iso(-1));
    const future = await mk(ku10, iso(10));
    return { ssbId, admin, adminId, period, mk, ku10, ku12, pelatih1, pelatih2, official, manager, medis, pelatihLain, s10, s12, future };
  }

  afterAll(async () => {
    for (const id of ssbIds) await withTenant(db, id, (tx) => tx.delete(schema.ssb).where(eq(schema.ssb.id, id)));
    await db.delete(schema.account).where(like(schema.account.email, `%${uid}%`));
    await client.end();
  });

  test("roster memuat staf KU pada periode sesi; pelatih mencatat dirinya sendiri", async () => {
    const w = await world("diri");
    const path = `/sessions/${w.s10}/coach-attendance`;
    const empty = await json<CoachAttendanceRoster>(await call("GET", path, w.pelatih1.cookie));
    expect(empty.session).toMatchObject({ id: w.s10, sessionDate: iso(-1), startTime: "16:00", ageGroup: { id: w.ku10, name: "KU-10" } });
    expect(empty.rows.map((r) => r.userId).sort()).toEqual(
      [w.pelatih1.userId, w.pelatih2.userId, w.official.userId, w.manager.userId, w.medis.userId].sort(),
    );
    expect(empty.rows.every((r) => r.status === null && r.note === null && r.recordedBy === null && r.recordedAt === null)).toBe(true);
    expect(empty.rows.some((r) => r.userId === w.pelatihLain.userId)).toBe(false);
    expect(empty.rows.find((r) => r.userId === w.pelatih1.userId)).toMatchObject({
      role: "pelatih",
      name: "pelatih",
      staffNo: expect.stringMatching(/^FU-COA-\d{4}-\d{4}$/),
    });

    const put = await call("PUT", path, w.pelatih1.cookie, {
      entries: [{ userId: w.pelatih1.userId, status: "hadir", note: "  Hadir tepat waktu  " }],
    });
    expect(put.status).toBe(200);
    const roster = await json<CoachAttendanceRoster>(put);
    const mine = roster.rows.find((r) => r.userId === w.pelatih1.userId)!;
    expect(mine).toMatchObject({ status: "hadir", note: "Hadir tepat waktu", recordedBy: w.pelatih1.userId });
    expect(typeof mine.recordedAt).toBe("string");
    expect(roster.rows.filter((r) => r.status !== null)).toHaveLength(1);

    const fix = await json<CoachAttendanceRoster>(
      await call("PUT", path, w.pelatih1.cookie, { entries: [{ userId: w.pelatih1.userId, status: "izin", note: "   " }] }),
    );
    expect(fix.rows.find((r) => r.userId === w.pelatih1.userId)).toMatchObject({ status: "izin", note: null });
  }, 30_000);

  test("pelatih menolak userId orang lain", async () => {
    const w = await world("orang");
    const path = `/sessions/${w.s10}/coach-attendance`;
    const res = await call("PUT", path, w.pelatih1.cookie, {
      entries: [
        { userId: w.pelatih1.userId, status: "hadir" },
        { userId: w.pelatih2.userId, status: "hadir" },
      ],
    });
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("forbidden_entry");
    const after = await json<CoachAttendanceRoster>(await call("GET", path, w.admin));
    expect(after.rows.every((r) => r.status === null)).toBe(true);
  }, 30_000);

  test("admin mengoreksi seluruh status dan catatan tersimpan sesuai kontrak", async () => {
    const w = await world("koreksi");
    const path = `/sessions/${w.s10}/coach-attendance`;
    const entries: { userId: string; status: AttendanceStatus; note?: string | null }[] = [
      { userId: w.pelatih1.userId, status: "hadir" },
      { userId: w.pelatih2.userId, status: "izin", note: "Izin keluarga" },
      { userId: w.official.userId, status: "sakit" },
      { userId: w.manager.userId, status: "alpa", note: "Tanpa keterangan" },
      { userId: w.medis.userId, status: "hadir" },
    ];
    const put = await call("PUT", path, w.admin, { entries });
    expect(put.status).toBe(200);
    const roster = await json<CoachAttendanceRoster>(put);
    const byId = new Map(roster.rows.map((r) => [r.userId, r]));
    expect(entries.map((e) => byId.get(e.userId)!.status)).toEqual(entries.map((e) => e.status));
    expect(byId.get(w.pelatih2.userId)!.note).toBe("Izin keluarga");
    expect(byId.get(w.official.userId)!.note).toBeNull();
    expect(roster.rows.every((r) => r.recordedBy === w.adminId && r.recordedAt !== null)).toBe(true);
    expect(await json(await call("GET", path, w.official.cookie))).toEqual(roster);

    const koreksi = await json<CoachAttendanceRoster>(
      await call("PUT", path, w.admin, { entries: [{ userId: w.pelatih2.userId, status: "hadir", note: null }] }),
    );
    expect(koreksi.rows.find((r) => r.userId === w.pelatih2.userId)).toMatchObject({ status: "hadir", note: null, recordedBy: w.adminId });
    expect(koreksi.rows.find((r) => r.userId === w.pelatih1.userId)!.status).toBe("hadir");
  }, 30_000);

  test("batas KU, tenant, dan sesi masa depan", async () => {
    const w = await world("batas");
    const path = `/sessions/${w.s10}/coach-attendance`;
    expect((await call("GET", `/sessions/${w.s12}/coach-attendance`, w.pelatih1.cookie)).status).toBe(404);
    expect(
      (
        await call("PUT", `/sessions/${w.s12}/coach-attendance`, w.pelatih1.cookie, {
          entries: [{ userId: w.pelatih1.userId, status: "hadir" }],
        })
      ).status,
    ).toBe(404);
    const wrongKu = await call("PUT", `/sessions/${w.s12}/coach-attendance`, w.admin, {
      entries: [{ userId: w.pelatih1.userId, status: "hadir" }],
    });
    expect(wrongKu.status).toBe(422);
    expect(await errorCode(wrongKu)).toBe("user_not_in_group");

    const future = await call("PUT", `/sessions/${w.future}/coach-attendance`, w.admin, {
      entries: [{ userId: w.pelatih1.userId, status: "hadir" }],
    });
    expect(future.status).toBe(422);
    expect(await errorCode(future)).toBe("session_not_started");
    const futureRoster = await json<CoachAttendanceRoster>(await call("GET", `/sessions/${w.future}/coach-attendance`, w.admin));
    expect(futureRoster.rows.every((r) => r.status === null)).toBe(true);

    const other = await world("batasB");
    expect((await call("GET", path, other.admin)).status).toBe(404);
    expect(
      (await call("PUT", path, other.admin, { entries: [{ userId: other.pelatih1.userId, status: "hadir" }] })).status,
    ).toBe(404);
    expect((await call("GET", path)).status).toBe(401);
  }, 30_000);

  test("validasi: duplikat, status, batas jumlah, dan panjang catatan", async () => {
    const w = await world("valid");
    const path = `/sessions/${w.s10}/coach-attendance`;
    const dup = await call("PUT", path, w.admin, {
      entries: [
        { userId: w.pelatih1.userId, status: "hadir" },
        { userId: w.pelatih1.userId, status: "sakit" },
      ],
    });
    expect(dup.status).toBe(422);
    expect(await errorCode(dup)).toBe("duplicate_user");

    const cases: unknown[] = [
      { entries: [] },
      { entries: [{ userId: w.pelatih1.userId, status: "bolos" }] },
      { entries: [{ userId: w.pelatih1.userId, status: "hadir", note: "x".repeat(201) }] },
      { entries: Array.from({ length: 51 }, () => ({ userId: randomUUID(), status: "hadir" })) },
    ];
    for (const body of cases) expect((await call("PUT", path, w.admin, body)).status).toBe(400);
    expect((await json<CoachAttendanceRoster>(await call("GET", path, w.admin))).rows.every((r) => r.status === null)).toBe(true);
  }, 30_000);

  test("rekap: hitungan per staf, sesi belum diisi, saringan, dan batas tenant", async () => {
    const w = await world("rekap");
    const lama = await w.mk(w.ku10, iso(-8));
    await w.mk(w.ku10, iso(-70)); // di luar periode penugasan
    const isi = async (sesi: string, userId: string, status: AttendanceStatus) =>
      expect((await call("PUT", `/sessions/${sesi}/coach-attendance`, w.admin, { entries: [{ userId, status }] })).status).toBe(200);
    await isi(w.s10, w.pelatih1.userId, "hadir");
    await isi(lama, w.pelatih1.userId, "izin");
    await isi(lama, w.pelatih2.userId, "alpa");
    const rekap = async (q = "", cookie = w.admin) => json<CoachAttendanceRecap>(await call("GET", `/coach-attendance/summary${q}`, cookie));
    const baris = (r: CoachAttendanceRecap, userId: string) => r.rows.find((x) => x.userId === userId);

    const semua = await rekap();
    expect(semua.sessionsHeld).toBe(2);
    expect(semua.rows).toHaveLength(6);
    expect(baris(semua, w.pelatih1.userId)).toMatchObject({
      ageGroups: [{ id: w.ku10, name: "KU-10" }],
      hadir: 1,
      izin: 1,
      sakit: 0,
      alpa: 0,
      recorded: 2,
      unrecorded: 0,
      percent: 50,
    });
    // Sesi mendatang dan sesi di luar periode penugasan tidak dihitung sebagai belum diisi.
    expect(baris(semua, w.pelatih2.userId)).toMatchObject({ alpa: 1, recorded: 1, unrecorded: 1, percent: 0 });
    expect(baris(semua, w.official.userId)).toMatchObject({ recorded: 0, unrecorded: 2, percent: null });

    const ku12 = await rekap(`?ageGroupId=${w.ku12}&periodId=${w.period}`);
    expect(ku12).toMatchObject({ period: { name: "Musim" }, ageGroup: { name: "KU-12" }, sessionsHeld: 0 });
    expect(ku12.rows.map((r) => r.userId)).toEqual([w.pelatihLain.userId]);

    // Penugasan dihapus: catatan yang sudah ada tetap masuk rekap.
    expect((await call("DELETE", `/assignments/${w.pelatih2.userId}/${w.ku10}/${w.period}`, w.admin)).status).toBe(204);
    expect(baris(await rekap(), w.pelatih2.userId)).toMatchObject({ ageGroups: [], alpa: 1, recorded: 1, unrecorded: 0 });

    const lain = await world("rekapB");
    expect((await rekap("", lain.admin)).rows.some((r) => r.userId === w.pelatih1.userId)).toBe(false);
    expect((await call("GET", `/coach-attendance/summary?periodId=${w.period}`, lain.admin)).status).toBe(404);
    expect((await call("GET", "/coach-attendance/summary?periodId=ngawur", w.admin)).status).toBe(400);
    for (const s of [w.pelatih1, w.official, w.manager, w.medis]) {
      expect((await call("GET", "/coach-attendance/summary", s.cookie)).status).toBe(403);
      expect((await call("GET", "/coach-attendance/summary/export?format=pdf", s.cookie)).status).toBe(403);
    }
  }, 30_000);

  test("ekspor rekap: Excel berupa berkas zip xlsx, format lain ditolak", async () => {
    const w = await world("ekspor");
    const res = await call("GET", `/coach-attendance/summary/export?format=xlsx&ageGroupId=${w.ku10}`, w.admin);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("spreadsheetml.sheet");
    expect(res.headers.get("content-disposition")).toMatch(/rekap-kehadiran-pelatih-\d{4}-\d{2}-\d{2}\.xlsx/);
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 2).toString()).toBe("PK");
    expect((await call("GET", "/coach-attendance/summary/export?format=csv", w.admin)).status).toBe(400);
    expect((await call("GET", "/coach-attendance/summary/export", w.admin)).status).toBe(400);
  }, 30_000);

  test("izin baca dan tulis: official, manager, dan medis hanya membaca", async () => {
    const w = await world("izin");
    const path = `/sessions/${w.s10}/coach-attendance`;
    expect((await call("GET", path, w.official.cookie)).status).toBe(200);
    expect((await call("GET", path, w.manager.cookie)).status).toBe(200);
    expect((await call("GET", path, w.medis.cookie)).status).toBe(200);
    expect(
      (await call("PUT", path, w.official.cookie, { entries: [{ userId: w.pelatih1.userId, status: "hadir" }] })).status,
    ).toBe(403);
  }, 30_000);
});
