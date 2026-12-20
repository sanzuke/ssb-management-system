import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { createDb, schema, withTenant } from "@ssb/db";
import { createApp } from "./app";
import { setFonnteBaseUrl } from "./fonnte";
import { createLogger } from "./logger";

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

type Diterima = { token: string; target: string; message: string };
type Hasil = { playerId: string; name: string; status: string; reason?: string };
type Target = { id: string; hasWhatsapp: boolean; linked: boolean; pending: boolean };

run("broadcast undangan orang tua lewat WhatsApp", () => {
  const { db, client } = createDb(url!);
  const app = createApp(
    db,
    { NODE_ENV: "test", ALLOWED_ORIGINS: "http://localhost:3001", WEB_URL: "http://web.test", SESSION_SECRET: "x".repeat(40) },
    { google: null, logger: createLogger({ silent: true }) },
  );
  const uid = randomUUID().slice(0, 8);
  const PASS = "kata-sandi-panjang-1";
  const ssbIds: string[] = [];

  // Fonnte palsu: mencatat tiap permintaan kirim dan bisa disuruh menolak.
  const masuk: Diterima[] = [];
  let tolak = false;
  const palsu = Bun.serve({
    port: 0,
    async fetch(req) {
      const f = new URLSearchParams(await req.text());
      masuk.push({ token: req.headers.get("authorization") ?? "", target: f.get("target") ?? "", message: f.get("message") ?? "" });
      return Response.json(tolak ? { status: false, reason: "device disconnected" } : { status: true, id: ["1"], process: "pending", detail: "ok" });
    },
  });
  beforeAll(() => setFonnteBaseUrl(`http://127.0.0.1:${palsu.port}`));

  const call = (method: string, path: string, cookie?: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json", origin: "http://localhost:3001", ...(cookie ? { cookie } : {}) },
      ...(method !== "GET" ? { body: JSON.stringify(body ?? {}) } : {}),
    });
  const json = async <T = any>(res: Response): Promise<T> => (await res.json()) as T;
  const sessionOf = (res: Response) =>
    res.headers
      .getSetCookie()
      .find((c) => c.startsWith("ssb_session="))!
      .split(";")[0]!;

  async function siapkan(tag: string) {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `Akademi ${tag}`,
      slug: `bc-${tag}-${uid}`,
      adminName: "Admin",
      email: `admin-${tag}-${uid}@uji.test`,
      password: PASS,
    });
    expect(reg.status).toBe(201);
    ssbIds.push((await json(reg)).ssbId);
    return sessionOf(reg);
  }
  const anak = async (admin: string, fullName: string, extra: object = {}) =>
    (await json(await call("POST", "/players", admin, { fullName, birthDate: "2016-04-05", ...extra }))).id as string;
  const simpanToken = (admin: string) => call("PUT", "/whatsapp/settings", admin, { token: "token-rahasia-uji", countryCode: "62", autoReminder: false });
  const siarkan = (admin: string, playerIds: string[], message = "Halo {wali}, undangan {anak} di {ssb}: {tautan} (sampai {berlaku})") =>
    call("POST", "/invitations/broadcast", admin, { playerIds, message });
  const tautanDari = (m: Diterima) => /http:\/\/web\.test\/undangan\/(\S+)/.exec(m.message)![1]!;

  afterAll(async () => {
    palsu.stop(true);
    setFonnteBaseUrl("https://api.fonnte.com");
    const bersih = createDb(url!);
    for (const id of ssbIds) await withTenant(bersih.db, id, (tx) => tx.delete(schema.ssb).where(eq(schema.ssb.id, id)));
    await bersih.db.delete(schema.account).where(like(schema.account.email, `%${uid}%`));
    await bersih.client.end();
    await client.end({ timeout: 2 });
  });

  test("tanpa token Fonnte: ditolak 409 dan tidak ada undangan dibuat; selain admin 403; pesan tanpa {tautan} 400", async () => {
    const admin = await siapkan("notoken");
    const a = await anak(admin, "Anak Satu", { guardianWhatsapp: "081234500001" });
    expect((await json<{ hasToken: boolean }>(await call("GET", "/invitations/broadcast", admin))).hasToken).toBe(false);
    masuk.length = 0;
    const res = await siarkan(admin, [a]);
    expect(res.status).toBe(409);
    expect((await json(res)).error.code).toBe("no_token");
    expect(masuk).toHaveLength(0);
    expect(await json(await call("GET", "/invitations", admin))).toHaveLength(0);

    await simpanToken(admin);
    expect((await siarkan(admin, [a], "Halo tanpa tautan")).status).toBe(400);
    expect((await siarkan(admin, [])).status).toBe(400);
    expect((await siarkan(admin, [randomUUID()])).status).toBe(404);

    const inv = await json(await call("POST", "/invitations", admin, { role: "pelatih" }));
    const reg = await call("POST", `/invitations/${inv.token}/accept`, undefined, { name: "Pelatih", email: `pel-${uid}@uji.test`, password: PASS });
    expect(reg.status).toBe(201);
    expect((await siarkan(sessionOf(reg), [a])).status).toBe(403);
    expect((await call("GET", "/invitations/broadcast", sessionOf(reg))).status).toBe(403);
    expect(masuk).toHaveLength(0);
  });

  test("kirim ke nomor kontak tiap siswa; tanpa nomor dan yang sudah terhubung dilewati; tautan baru mengganti yang lama", async () => {
    const admin = await siapkan("kirim");
    await simpanToken(admin);
    const a = await anak(admin, "Anak A", { guardianName: "Bu Sari", guardianWhatsapp: "081234500010" });
    const b = await anak(admin, "Anak B"); // tanpa nomor
    const c = await anak(admin, "Anak C", { guardianWhatsapp: "081234500011" }); // sudah punya akun orang tua
    const inv = await json(await call("POST", "/invitations", admin, { role: "orang_tua", playerId: c }));
    expect(
      (await call("POST", `/invitations/${inv.token}/accept`, undefined, { name: "Ortu C", email: `ortu-c-${uid}@uji.test`, password: PASS })).status,
    ).toBe(201);

    const info = await json<{ hasToken: boolean; targets: (Target & { name: string })[] }>(await call("GET", "/invitations/broadcast", admin));
    expect(info.hasToken).toBe(true);
    const per = new Map(info.targets.map((t) => [t.id, t]));
    expect([per.get(a)!.hasWhatsapp, per.get(a)!.linked, per.get(b)!.hasWhatsapp, per.get(c)!.linked]).toEqual([true, false, false, true]);

    masuk.length = 0;
    const hasil = await json<Hasil[]>(await siarkan(admin, [a, b, c]));
    expect(hasil.map((h) => [h.name, h.status])).toEqual([
      ["Anak A", "terkirim"],
      ["Anak B", "tanpa_nomor"],
      ["Anak C", "sudah_terhubung"],
    ]);
    expect(masuk).toHaveLength(1);
    expect(masuk[0]).toMatchObject({ token: "token-rahasia-uji", target: "6281234500010" });
    expect(masuk[0]!.message).toMatch(/^Halo Bu Sari, undangan Anak A di Akademi kirim: http:\/\/web\.test\/undangan\/\S+ \(sampai \d+ \w+ \d{4}\)$/);

    // Tautan di pesan berlaku dan terhubung ke anak itu; status "menunggu" tampil di daftar penerima.
    const pertama = tautanDari(masuk[0]!);
    expect((await call("GET", `/invitations/${pertama}`)).status).toBe(200);
    expect((await json<{ targets: Target[] }>(await call("GET", "/invitations/broadcast", admin))).targets.find((t) => t.id === a)!.pending).toBe(true);

    // Kirim ulang: tautan lama tidak berlaku lagi dan hanya satu undangan menunggu untuk anak itu.
    masuk.length = 0;
    expect((await json<Hasil[]>(await siarkan(admin, [a])))[0]!.status).toBe("terkirim");
    expect((await call("GET", `/invitations/${pertama}`)).status).toBe(404);
    const kedua = tautanDari(masuk[0]!);
    expect(
      (await json<{ status: string; player: { id: string } | null }[]>(await call("GET", "/invitations", admin))).filter(
        (r) => r.status === "menunggu" && r.player?.id === a,
      ),
    ).toHaveLength(1);

    // Orang tua menerima tautan: akun langsung terhubung ke anaknya, dan anak itu tidak bisa dipilih lagi.
    expect((await call("POST", `/invitations/${kedua}/accept`, undefined, { name: "Bu Sari", email: `ortu-a-${uid}@uji.test`, password: PASS })).status).toBe(
      201,
    );
    expect((await json<{ targets: Target[] }>(await call("GET", "/invitations/broadcast", admin))).targets.find((t) => t.id === a)).toMatchObject({
      linked: true,
      pending: false,
    });
  });

  test("Fonnte menolak: dilaporkan gagal dengan alasannya dan tidak ada undangan yang tertinggal", async () => {
    const admin = await siapkan("tolak");
    await simpanToken(admin);
    const a = await anak(admin, "Anak Ditolak", { guardianWhatsapp: "081234500020" });
    tolak = true;
    try {
      const hasil = await json<Hasil[]>(await siarkan(admin, [a]));
      expect(hasil[0]).toMatchObject({ status: "gagal", reason: "device disconnected" });
    } finally {
      tolak = false;
    }
    expect(await json(await call("GET", "/invitations", admin))).toHaveLength(0);
  });
});
