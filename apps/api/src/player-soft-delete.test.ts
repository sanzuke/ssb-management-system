import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { createDb, schema, withTenant } from "@ssb/db";
import { createApp } from "./app";

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);

type IdRow = { id: string };
type CreatedSsb = { ssbId: string };
type Invitation = { token: string };
type AuthMe = { active: { userId: string } };
type PlayerRow = { id: string; fullName: string; deletedAt: string | null };
type Roster = { players: { fullName: string }[] };
type SummaryList = { players: { playerId: string }[] };
type SquadRow = { playerId: string };
type OverviewRow = { playerId: string };
type ErrorBody = { error: { code: string } };

run("hapus lunak siswa: tempat sampah, pemulihan, dan penyembunyian lintas fitur", () => {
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
  // Bentuk respons sudah dikenal tiap endpoint; pemanggil memilih tipenya.
  const jsonAs = async <T>(res: Response | Promise<Response>): Promise<T> => (await res).json() as Promise<T>;

  async function newSsb(tag: string) {
    const res = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `Sampah ${tag}`,
      slug: `s-${tag}-${uid}`,
      adminName: "Admin",
      email: `admin-${tag}-${uid}@uji.test`,
      password: PASS,
    });
    expect(res.status).toBe(201);
    const { ssbId } = await jsonAs<CreatedSsb>(res);
    ssbIds.push(ssbId);
    return { ssbId, admin: sessionOf(res) };
  }
  async function join(admin: string, role: string, playerId?: string) {
    const inv = await jsonAs<Invitation>(await call("POST", "/invitations", admin, { role, ...(playerId ? { playerId } : {}) }));
    const email = `${role}-${randomUUID().slice(0, 6)}-${uid}@uji.test`;
    const acc = await call("POST", `/invitations/${inv.token}/accept`, undefined, { name: role, email, password: PASS });
    expect(acc.status).toBe(201);
    const cookie = sessionOf(acc);
    const me = await jsonAs<AuthMe>(await call("GET", "/auth/me", cookie));
    return { cookie, userId: me.active.userId };
  }
  const mkKu = async (admin: string) => (await jsonAs<IdRow>(await call("POST", "/age-groups", admin, { name: "KU-10", minAge: 9, maxAge: 10 }))).id;
  const mkPlayer = async (admin: string, name: string, ageGroupId?: string) => {
    const res = await call("POST", "/players", admin, { fullName: name, birthDate: "2016-04-05", ageGroupId });
    expect(res.status).toBe(201);
    return jsonAs<PlayerRow>(res);
  };
  const daftar = (cookie: string, qs = "") => jsonAs<PlayerRow[]>(call("GET", `/players${qs}`, cookie));

  afterAll(async () => {
    for (const id of ssbIds) await withTenant(db, id, (tx) => tx.delete(schema.ssb).where(eq(schema.ssb.id, id)));
    await db.delete(schema.account).where(like(schema.account.email, `%${uid}%`));
    await client.end();
  });

  test("hapus menyembunyikan dari daftar dan detail, data tetap tersimpan, lalu pulihkan", async () => {
    const { ssbId, admin } = await newSsb("utama");
    const ku = await mkKu(admin);
    const p = await mkPlayer(admin, "Siswa Terhapus", ku);
    const aktif = await mkPlayer(admin, "Siswa Aktif", ku);
    expect(p.deletedAt).toBeNull();

    // Riwayat dibuat sebelum penghapusan untuk memastikan soft delete tidak membuang data terkait.
    await call("PATCH", `/players/${p.id}`, admin, { fullName: "Siswa Terhapus", birthDate: "2016-04-05", ageGroupId: ku, status: "cuti" });
    const hapus = await call("DELETE", `/players/${p.id}`, admin);
    expect(hapus.status).toBe(200);
    const terhapus = await jsonAs<PlayerRow>(hapus);
    expect(terhapus.id).toBe(p.id);
    expect(terhapus.deletedAt).toEqual(expect.any(String));
    expect(new Date(terhapus.deletedAt ?? "").getTime()).toBeGreaterThan(0);

    const names = async (qs = "") => (await daftar(admin, qs)).map((x) => x.fullName);
    expect(await names()).toEqual(["Siswa Aktif"]);
    expect(await names("?includeDeleted=true")).toEqual(["Siswa Aktif", "Siswa Terhapus"]);
    expect(await names("?deleted=true")).toEqual(["Siswa Terhapus"]);
    const semua = await daftar(admin, "?includeDeleted=true");
    expect(semua.find((x) => x.id === p.id)?.deletedAt).toBeTruthy();
    expect(semua.find((x) => x.id === aktif.id)?.deletedAt).toBeNull();

    expect((await call("GET", `/players/${p.id}`, admin)).status).toBe(404);
    expect((await call("GET", `/players/${p.id}/badges`, admin)).status).toBe(404);
    expect((await call("GET", `/players/${p.id}/documents`, admin)).status).toBe(404);
    expect((await call("PATCH", `/players/${p.id}`, admin, { fullName: "Diubah", birthDate: "2016-04-05" })).status).toBe(404);
    expect((await call("DELETE", `/players/${p.id}`, admin)).status).toBe(404);
    expect((await call("POST", `/players/${aktif.id}/restore`, admin)).status).toBe(409);

    const tersimpan = await withTenant(db, ssbId, async (tx) => {
      const [row] = await tx.select().from(schema.player).where(eq(schema.player.id, p.id));
      const history = await tx.select().from(schema.playerHistory).where(eq(schema.playerHistory.playerId, p.id));
      return { row, history };
    });
    expect(tersimpan.row?.fullName).toBe("Siswa Terhapus");
    expect(tersimpan.row?.deletedAt).toBeInstanceOf(Date);
    expect(tersimpan.history.length).toBeGreaterThan(0);

    const pulih = await call("POST", `/players/${p.id}/restore`, admin);
    expect(pulih.status).toBe(200);
    expect((await jsonAs<PlayerRow>(pulih)).deletedAt).toBeNull();
    expect(await names()).toEqual(["Siswa Aktif", "Siswa Terhapus"]);
    expect((await call("GET", `/players/${p.id}`, admin)).status).toBe(200);
    expect((await call("POST", `/players/${p.id}/restore`, admin)).status).toBe(409);
  });

  test("pelatih, korlas, dan orang tua tetap tidak melihat siswa terhapus", async () => {
    const { admin } = await newSsb("peran");
    const ku = await mkKu(admin);
    const period = (await jsonAs<IdRow>(await call("POST", "/periods", admin, { name: "Berjalan", startDate: iso(-30), endDate: iso(30) }))).id;
    const p = await mkPlayer(admin, "Anak Hilang", ku);
    const pelatih = await join(admin, "pelatih");
    const korlas = await join(admin, "korlas");
    const ortu = await join(admin, "orang_tua", p.id);
    for (const u of [pelatih, korlas]) expect((await call("POST", "/assignments", admin, { userId: u.userId, ageGroupId: ku, periodId: period })).status).toBe(201);

    expect((await daftar(pelatih.cookie)).map((x) => x.fullName)).toEqual(["Anak Hilang"]);
    expect((await call("DELETE", `/players/${p.id}`, admin)).status).toBe(200);

    for (const cookie of [pelatih.cookie, korlas.cookie, ortu.cookie]) {
      expect(await daftar(cookie)).toEqual([]);
      expect(await daftar(cookie, "?includeDeleted=true")).toEqual([]);
      expect(await daftar(cookie, "?deleted=true")).toEqual([]);
      expect(await jsonAs<unknown[]>(call("GET", "/players-overview", cookie))).toEqual([]);
      expect((await call("GET", `/players/${p.id}`, cookie)).status).toBe(404);
      expect((await call("DELETE", `/players/${p.id}`, cookie)).status).toBe(403);
      expect((await call("POST", `/players/${p.id}/restore`, cookie)).status).toBe(403);
    }
  });

  test("roster absensi, rekap, dan skuad tidak menampilkan siswa terhapus", async () => {
    const { admin } = await newSsb("turunan");
    const ku = await mkKu(admin);
    const period = (await jsonAs<IdRow>(await call("POST", "/periods", admin, { name: "Berjalan", startDate: iso(-30), endDate: iso(30) }))).id;
    const hilang = await mkPlayer(admin, "Hilang", ku);
    const tetap = await mkPlayer(admin, "Tetap", ku);
    const sesi = (await jsonAs<IdRow[]>(await call("POST", "/sessions", admin, { ageGroupId: ku, sessionDate: iso(1), startTime: "16:00" })))[0]!.id;

    expect((await call("DELETE", `/players/${hilang.id}`, admin)).status).toBe(200);

    const roster = await jsonAs<Roster>(call("GET", `/sessions/${sesi}/attendance`, admin));
    expect(roster.players.map((x) => x.fullName)).toEqual(["Tetap"]);
    const rekap = await jsonAs<SummaryList>(call("GET", `/attendance/summary?periodId=${period}&ageGroupId=${ku}`, admin));
    expect(rekap.players.map((x) => x.playerId)).toEqual([tetap.id]);
    const skuad = await jsonAs<SquadRow[]>(call("GET", "/squad", admin));
    expect(skuad.map((x) => x.playerId)).toEqual([tetap.id]);
    const overview = await jsonAs<OverviewRow[]>(call("GET", "/players-overview", admin));
    expect(overview.map((x) => x.playerId)).toEqual([tetap.id]);
    const absent = await call("PUT", `/sessions/${sesi}/attendance`, admin, { entries: [{ playerId: hilang.id, status: "hadir" }] });
    expect(absent.status).toBe(422);
    expect((await jsonAs<ErrorBody>(absent)).error.code).toBe("player_not_in_group");
  });
});
