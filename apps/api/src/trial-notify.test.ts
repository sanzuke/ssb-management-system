import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { createDb, schema, withTenant } from "@ssb/db";
import { emptySiteContent } from "@ssb/shared";
import { createApp } from "./app";
import { setFonnteBaseUrl } from "./fonnte";
import { createLogger } from "./logger";

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

type Diterima = { token: string; target: string; message: string };
/** Janji pengiriman pesan yang berjalan di latar belakang; tes menunggunya langsung, tanpa jeda waktu. */
const tertunda: Promise<void>[] = [];

run("pesan WhatsApp untuk pendaftar trial", () => {
  const { db, client } = createDb(url!);
  const app = createApp(
    db,
    { NODE_ENV: "test", ALLOWED_ORIGINS: "http://localhost:3001", WEB_URL: "http://web.test", SESSION_SECRET: "x".repeat(40) },
    { google: null, logger: createLogger({ silent: true }), onPesanTrial: (p) => tertunda.push(p) },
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

  const call = (method: string, path: string, cookie?: string, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
      ...(method !== "GET" ? { body: JSON.stringify(body ?? {}) } : {}),
    });
  const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;
  let ip = 0;
  const trial = (extra: object = {}) => ({
    childName: "Rizky Pratama",
    birthDate: "2015-03-02",
    gender: "Putra",
    parentName: "Bu Sari",
    phone: "081234500001",
    commitmentAccepted: true,
    ...extra,
  });
  const daftarTrial = (slug: string, body: object) => call("POST", `/public/site/${slug}/trial`, undefined, body, { "x-real-ip": `10.9.0.${++ip}` });
  const selesai = async () => {
    await Promise.all(tertunda.splice(0));
    return masuk.length;
  };

  async function siapkan(tag: string) {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `Akademi ${tag}`,
      slug: `tn-${tag}-${uid}`,
      adminName: "Admin",
      email: `admin-${tag}-${uid}@uji.test`,
      password: PASS,
    });
    expect(reg.status).toBe(201);
    ssbIds.push((await json<{ ssbId: string }>(reg)).ssbId);
    const cookie = reg.headers.getSetCookie().find((c) => c.startsWith("ssb_session="))!.split(";")[0]!;
    await call("PUT", "/site", cookie, emptySiteContent(`Akademi ${tag}`));
    await call("POST", "/site/publish", cookie);
    return { cookie, slug: `tn-${tag}-${uid}` };
  }
  const simpanToken = (cookie: string) => call("PUT", "/whatsapp/settings", cookie, { token: "token-rahasia-uji", countryCode: "62", autoReminder: false });

  afterAll(async () => {
    palsu.stop(true);
    setFonnteBaseUrl("https://api.fonnte.com");
    const bersih = createDb(url!);
    for (const id of ssbIds) await withTenant(bersih.db, id, (tx) => tx.delete(schema.ssb).where(eq(schema.ssb.id, id)));
    await bersih.db.delete(schema.account).where(like(schema.account.email, `%${uid}%`));
    await bersih.client.end();
    await client.end({ timeout: 2 });
  });

  test("pengaturan mati atau tanpa token: pendaftaran jalan, tidak ada pesan terkirim", async () => {
    const { slug, cookie } = await siapkan("mati");
    masuk.length = 0;
    expect((await daftarTrial(slug, trial())).status).toBe(201);
    await simpanToken(cookie); // token ada tetapi kedua pengaturan masih mati
    expect((await daftarTrial(slug, trial({ phone: "081234500002" }))).status).toBe(201);
    expect(await selesai()).toBe(0);
  });

  test("konfirmasi ke orang tua dan pemberitahuan ke admin terkirim dengan isi dan token yang benar", async () => {
    const { slug, cookie } = await siapkan("hidup");
    await simpanToken(cookie);
    expect(
      (await call("PUT", "/whatsapp/trial-settings", cookie, { replyEnabled: true, replyTemplate: "Halo {wali}, {anak} terdaftar di {ssb} ({kode}).", notifyEnabled: true, notifyNumber: "081300009999" })).status,
    ).toBe(200);
    masuk.length = 0;

    const res = await daftarTrial(slug, trial({ phone: "081234500010" }));
    expect(res.status).toBe(201);
    const { code } = await json<{ code: string }>(res);
    expect(await selesai()).toBe(2);

    const ortu = masuk.find((m) => m.target === "6281234500010")!;
    expect(ortu.message).toBe(`Halo Bu Sari, Rizky Pratama terdaftar di Akademi hidup (${code}).`);
    expect(ortu.token).toBe("token-rahasia-uji");
    const admin = masuk.find((m) => m.target === "6281300009999")!;
    expect(admin.message).toContain("Rizky Pratama");
    expect(admin.message).toContain(code);
    expect(admin.message).toContain("081234500010");
  });

  test("nomor yang sama mendaftar lagi dalam 24 jam: orang tua tidak dibanjiri, admin tetap diberi tahu", async () => {
    const { slug, cookie } = await siapkan("ulang");
    await simpanToken(cookie);
    await call("PUT", "/whatsapp/trial-settings", cookie, { replyEnabled: true, notifyEnabled: true, notifyNumber: "081300009998" });
    masuk.length = 0;

    expect((await daftarTrial(slug, trial({ phone: "081234500020" }))).status).toBe(201);
    expect(await selesai()).toBe(2);
    expect((await daftarTrial(slug, trial({ phone: "081234500020", childName: "Adik Rizky" }))).status).toBe(201);
    expect(await selesai()).toBe(3);
    expect(masuk.filter((m) => m.target === "6281234500020")).toHaveLength(1);
    expect(masuk.filter((m) => m.target === "6281300009998")).toHaveLength(2);
  });

  test("Fonnte menolak: pendaftaran tetap berhasil", async () => {
    const { slug, cookie } = await siapkan("gagal");
    await simpanToken(cookie);
    await call("PUT", "/whatsapp/trial-settings", cookie, { replyEnabled: true, notifyEnabled: false });
    masuk.length = 0;
    tolak = true;
    try {
      const res = await daftarTrial(slug, trial({ phone: "081234500030" }));
      expect(res.status).toBe(201);
      expect(await selesai()).toBe(1); // dicoba satu kali, tanpa percobaan ulang
      const daftar = await json<{ code: string }[]>(await call("GET", "/trials", cookie));
      expect(daftar).toHaveLength(1);
    } finally {
      tolak = false;
    }
  });

  test("pendaftar bot (kolom jebakan terisi) tidak memicu pesan apa pun", async () => {
    const { slug, cookie } = await siapkan("bot");
    await simpanToken(cookie);
    await call("PUT", "/whatsapp/trial-settings", cookie, { replyEnabled: true, notifyEnabled: false });
    masuk.length = 0;
    expect((await daftarTrial(slug, trial({ website: "http://spam.test", phone: "081234500040" }))).status).toBe(201);
    expect(await selesai()).toBe(0);
  });
});
