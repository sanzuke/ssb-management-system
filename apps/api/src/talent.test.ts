import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { createDb, schema, withTenant } from "@ssb/db";
import { createApp } from "./app";

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("talenta muda dan pemandu bakat", () => {
  const { db, client } = createDb(url!);
  const app = createApp(db, { NODE_ENV: "test", ALLOWED_ORIGINS: "http://localhost:3001", WEB_URL: "http://web.test", SESSION_SECRET: "x".repeat(40) }, { google: null });
  const uid = randomUUID().slice(0, 8);
  const PASS = "kata-sandi-panjang-1";
  const ssbIds: string[] = [];
  const call = (method: string, path: string, cookie?: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      ...(method !== "GET" && method !== "DELETE" ? { body: JSON.stringify(body ?? {}) } : {}),
    });
  const sessionOf = (res: Response) => res.headers.getSetCookie().find((c) => c.startsWith("ssb_session="))?.split(";")[0] ?? "";
  const json = async (res: Response) => (await res.json()) as any;
  const iso = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);

  async function gabung(admin: string, role: string, extra: object = {}) {
    const inv = await json(await call("POST", "/invitations", admin, { role, ...extra }));
    const acc = await call("POST", `/invitations/${inv.token}/accept`, undefined, { name: `${role} x`, email: `${role}-${randomUUID().slice(0, 6)}-${uid}@uji.test`, password: PASS });
    expect(acc.status).toBe(201);
    return sessionOf(acc);
  }
  const daftarScout = (slug: string, email: string, extra: object = {}) =>
    call("POST", "/public/scouts/register", undefined, { ssbSlug: slug, name: "Budi Scout", email, password: PASS, whatsapp: "081234567890", organization: "Klub Garuda", ...extra });
  const loginScout = (email: string) => call("POST", "/auth/login", undefined, { email, password: PASS });

  afterAll(async () => {
    const bersih = createDb(url!);
    for (const id of ssbIds) await withTenant(bersih.db, id, (tx) => tx.delete(schema.ssb).where(eq(schema.ssb.id, id)));
    await bersih.db.delete(schema.account).where(like(schema.account.email, `%${uid}%`));
    await bersih.client.end();
    await client.end({ timeout: 2 });
  });

  test("pemandu mendaftar, menunggu persetujuan, lalu masuk setelah disetujui admin", async () => {
    const reg = await call("POST", "/auth/register-ssb", undefined, { ssbName: `Talenta ${uid}`, slug: `t-${uid}`, adminName: "Admin", email: `admin-${uid}@uji.test`, password: PASS });
    ssbIds.push((await json(reg)).ssbId);
    const admin = sessionOf(reg);
    const email = `scout-${uid}@uji.test`;

    expect((await daftarScout("tidak-ada-ssb", email)).status).toBe(404);
    expect((await daftarScout(`t-${uid}`, email, { password: "pendek" })).status).toBe(400);
    expect((await daftarScout(`t-${uid}`, email)).status).toBe(201);
    expect((await daftarScout(`t-${uid}`, email)).status).toBe(409); // email sama

    // Menunggu: bisa login tetapi tidak punya SSB aktif, tidak bisa memilihnya, dan tidak bisa membuka daftar talenta.
    const masuk = await loginScout(email);
    expect(masuk.status).toBe(200);
    const body = await json(masuk);
    expect([body.selected, body.memberships[0].status, body.memberships[0].role]).toEqual([false, "menunggu", "scout"]);
    expect(body.memberships[0].ssbSlug).toBe(`t-${uid}`); // kode SSB ikut di keanggotaan
    const cookie = sessionOf(masuk);
    expect((await call("POST", "/auth/select", cookie, { ssbId: body.memberships[0].ssbId })).status).toBe(403);
    expect((await call("GET", "/talent", cookie)).status).toBe(403);

    const daftar = await json(await call("GET", "/scouts", admin));
    expect(daftar).toHaveLength(1);
    expect(daftar[0]).toMatchObject({ email, status: "menunggu", organization: "Klub Garuda" });
    expect((await call("GET", "/scouts", cookie)).status).toBe(403);

    expect((await call("POST", `/scouts/${daftar[0].userId}/status`, admin, { status: "aktif" })).status).toBe(200);
    const aktif = await json(await loginScout(email));
    expect(aktif.selected).toBe(true);

    // Klien mobile (token) tidak menerima keanggotaan scout.
    const tok = await json(await call("POST", "/auth/token", undefined, { email, password: PASS }));
    expect([tok.selected, tok.memberships]).toEqual([false, []]);

    // Ditolak lagi: sesi yang sudah berjalan langsung kehilangan akses.
    const sesi = sessionOf(await loginScout(email));
    expect((await call("GET", "/talent", sesi)).status).toBe(200);
    expect((await call("POST", `/scouts/${daftar[0].userId}/status`, admin, { status: "ditolak" })).status).toBe(200);
    expect((await call("GET", "/talent", sesi)).status).toBe(403);
    expect((await json(await loginScout(email))).selected).toBe(false);
  });

  test("admin diberi tahu lewat push dan email saat pemandu baru mendaftar", async () => {
    const surat: { to: string; subject: string; text: string }[] = [];
    const push: { ids: string[]; title: string; route: string }[] = [];
    const janji: Promise<void>[] = [];
    const appN = createApp(
      db,
      { NODE_ENV: "test", ALLOWED_ORIGINS: "http://localhost:3001", WEB_URL: "http://web.test", SESSION_SECRET: "x".repeat(40) },
      {
        google: null,
        mailer: { send: async (m) => void surat.push(m) },
        pusher: { send: async (ids, msg) => void push.push({ ids, title: msg.title, route: msg.route }) },
        onLatar: (p) => void janji.push(p),
      },
    );
    const reqN = (path: string, body: unknown, cookie?: string) =>
      appN.request(path, { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
    const reg = await reqN("/auth/register-ssb", { ssbName: `Notif ${uid}`, slug: `n-${uid}`, adminName: "Admin", email: `admin3-${uid}@uji.test`, password: PASS });
    ssbIds.push(((await reg.json()) as any).ssbId);
    const me = (await (await appN.request("/auth/me", { headers: { cookie: sessionOf(reg) } })).json()) as any;

    const gagal = await reqN("/public/scouts/register", { ssbSlug: `n-${uid}`, name: "X", email: "bukan-email", password: PASS, whatsapp: "081234567890", organization: "Klub" });
    expect(gagal.status).toBe(400);
    await Promise.all(janji);
    expect([surat.length, push.length]).toEqual([0, 0]); // pendaftaran gagal tidak memberi tahu siapa pun

    const ok = await reqN("/public/scouts/register", { ssbSlug: `n-${uid}`, name: "Budi Scout", email: `scout3-${uid}@uji.test`, password: PASS, whatsapp: "081234567890", organization: "Klub Garuda" });
    expect(ok.status).toBe(201);
    await Promise.all(janji);
    expect(push).toHaveLength(1);
    expect(push[0]).toMatchObject({ ids: [me.accountId], title: "Pemandu bakat baru mendaftar", route: "/scout" });
    expect(surat).toHaveLength(1);
    expect(surat[0]!.to).toBe(`admin3-${uid}@uji.test`);
    expect(surat[0]!.text).toContain("Budi Scout");
    expect(surat[0]!.text).toContain("Klub Garuda");
    expect(surat[0]!.text).toContain("http://web.test/scout");
    expect(surat[0]!.text).not.toContain(PASS); // kata sandi tidak ikut
  });

  test("siswa tampil hanya bila orang tua setuju dan admin menerbitkan; data pribadi keluarga tidak ikut", async () => {
    const reg = await call("POST", "/auth/register-ssb", undefined, { ssbName: `Talenta2 ${uid}`, slug: `u-${uid}`, adminName: "Admin", email: `admin2-${uid}@uji.test`, password: PASS });
    ssbIds.push((await json(reg)).ssbId);
    const admin = sessionOf(reg);
    const ku = (await json(await call("POST", "/age-groups", admin, { name: "KU-12", minAge: 9, maxAge: 14 }))).id;
    const per = (await json(await call("POST", "/periods", admin, { name: "Musim", startDate: iso(-30), endDate: iso(60) }))).id;
    const a = await json(await call("POST", "/players", admin, { fullName: "Ali Talenta", birthDate: "2013-04-05", position: "FW", ageGroupId: ku, birthPlace: "Bandung", motherName: "Siti Rahasia", guardianName: "Pak Ali", guardianWhatsapp: "081200000001", medicalNote: "alergi rahasia", school: "SDN Rahasia", heightCm: 150, weightKg: 40 }));
    const b = await json(await call("POST", "/players", admin, { fullName: "Bima Lain", birthDate: "2013-05-05", position: "DF", ageGroupId: ku }));
    const ortuA = await gabung(admin, "orang_tua", { playerId: a.id });
    const ortuB = await gabung(admin, "orang_tua", { playerId: b.id });
    const pelatih = await gabung(admin, "pelatih");

    const email = `scout2-${uid}@uji.test`;
    expect((await daftarScout(`u-${uid}`, email)).status).toBe(201);
    const scoutId = (await json(await call("GET", "/scouts", admin)))[0].userId;
    expect((await call("POST", `/scouts/${scoutId}/status`, admin, { status: "aktif" })).status).toBe(200);
    const scout = sessionOf(await loginScout(email));

    // Belum ada persetujuan: admin tidak bisa menerbitkan.
    expect((await call("PUT", `/players/${a.id}/talent`, admin, { published: true })).status).toBe(409);
    // Hanya orang tua anaknya yang bisa menyetujui; orang tua lain dan admin tidak.
    expect((await call("PUT", `/players/${a.id}/talent/consent`, ortuB, { consent: true })).status).toBe(404);
    expect((await call("PUT", `/players/${a.id}/talent/consent`, admin, { consent: true })).status).toBe(403);
    expect((await call("PUT", `/players/${a.id}/talent/consent`, scout, { consent: true })).status).toBe(403);
    const setuju = await json(await call("PUT", `/players/${a.id}/talent/consent`, ortuA, { consent: true }));
    expect([setuju.consent, setuju.published]).toEqual([true, false]);
    expect((await json(await call("GET", "/talent", scout))).total).toBe(0); // setuju tetapi belum diterbitkan

    const terbit = await json(await call("PUT", `/players/${a.id}/talent`, admin, { published: true, headline: "Penyerang cepat" }));
    expect([terbit.published, terbit.headline]).toEqual([true, "Penyerang cepat"]);
    expect((await call("PUT", `/players/${a.id}/talent`, ortuA, { published: false })).status).toBe(403);

    const daftar = await json(await call("GET", "/talent", scout));
    expect(daftar.total).toBe(1);
    expect(daftar.items[0]).toMatchObject({ playerId: a.id, fullName: "Ali Talenta", position: "FW", ageGroup: "KU-12", headline: "Penyerang cepat" });
    expect((await json(await call("GET", "/talent?position=DF", scout))).total).toBe(0);
    expect((await json(await call("GET", "/talent?q=ali", scout))).total).toBe(1);

    // Detail: statistik ya, data pribadi keluarga tidak.
    const det = await call("GET", `/talent/${a.id}`, scout);
    expect(det.status).toBe(200);
    const detail = await json(det);
    expect(detail).toMatchObject({ playerId: a.id, heightCm: 150, interested: false });
    const mentah = JSON.stringify(detail);
    for (const rahasia of ["Siti Rahasia", "Pak Ali", "081200000001", "alergi rahasia", "SDN Rahasia", "Bandung"]) expect(mentah).not.toContain(rahasia);
    expect((await call("GET", `/talent/${b.id}`, scout)).status).toBe(404); // tidak diterbitkan

    // Pemandu tidak menembus rute lain; pelatih tidak melihat talenta.
    expect((await call("GET", "/players", scout)).status).toBe(403);
    expect((await call("GET", `/players/${a.id}/documents`, scout)).status).toBe(403);
    expect((await call("GET", "/talent", pelatih)).status).toBe(403);
    expect((await call("GET", "/talent", ortuA)).status).toBe(403);
    expect((await call("GET", "/talent")).status).toBe(401);

    // Ketertarikan: sekali per siswa, diteruskan admin.
    expect((await call("POST", `/talent/${a.id}/interest`, scout, { note: "Ingin trial" })).status).toBe(201);
    expect((await call("POST", `/talent/${a.id}/interest`, scout, { note: "lagi" })).status).toBe(201); // idempoten
    expect((await json(await call("GET", `/talent/${a.id}`, scout))).interested).toBe(true);
    expect((await call("POST", `/talent/${b.id}/interest`, scout, {})).status).toBe(404);
    expect((await call("POST", `/talent/${a.id}/interest`, admin, {})).status).toBe(403);
    const minat = await json(await call("GET", "/talent/interests", admin));
    expect(minat).toHaveLength(1);
    expect(minat[0]).toMatchObject({ status: "baru", note: "Ingin trial", scout: { organization: "Klub Garuda" }, player: { id: a.id } });
    expect((await call("POST", `/talent/interests/${minat[0].id}/status`, admin, { status: "diteruskan" })).status).toBe(200);
    expect((await call("GET", "/talent/interests", scout)).status).toBe(403);

    // Status untuk admin dan orang tua anaknya.
    expect((await json(await call("GET", `/players/${a.id}/talent`, ortuA))).published).toBe(true);
    expect((await call("GET", `/players/${a.id}/talent`, ortuB)).status).toBe(404);
    expect((await call("GET", `/players/${a.id}/talent`, scout)).status).toBe(403);

    // Orang tua mencabut: langsung hilang dan penerbitan ikut turun.
    const cabut = await json(await call("PUT", `/players/${a.id}/talent/consent`, ortuA, { consent: false }));
    expect([cabut.consent, cabut.published]).toEqual([false, false]);
    expect((await json(await call("GET", "/talent", scout))).total).toBe(0);
    expect((await call("GET", `/talent/${a.id}`, scout)).status).toBe(404);
  });
});
