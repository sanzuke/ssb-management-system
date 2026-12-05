import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, like } from "drizzle-orm";
import { createDb, schema, withTenant } from "@ssb/db";
import { createApp } from "./app";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1]);

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("profil sendiri: nama, WhatsApp, dan foto", () => {
  const { db, client } = createDb(url!);
  const dir = mkdtempSync(join(tmpdir(), "ssb-profil-"));
  const app = createApp(
    db,
    { NODE_ENV: "test", ALLOWED_ORIGINS: "http://localhost:3001", WEB_URL: "http://web.test", SESSION_SECRET: "x".repeat(40), UPLOAD_DIR: dir },
    { google: null },
  );
  const uid = randomUUID().slice(0, 8);
  const PASS = "kata-sandi-panjang-1";
  let ssbId = "";

  const call = (method: string, path: string, cookie: string, body?: unknown) =>
    app.request(path, { method, headers: { "content-type": "application/json", cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const upload = (cookie: string, bytes: Uint8Array) => {
    const f = new FormData();
    f.set("file", new File([bytes as BlobPart], "foto.png"));
    return app.request("/auth/me/photo", { method: "PUT", headers: { cookie, origin: "http://localhost:3001" }, body: f });
  };
  type Body = { ssbId: string; photoV: string | null; name: string; whatsapp: string | null };
  const json = async (res: Response) => (await res.json()) as Body;

  afterAll(async () => {
    const bersih = createDb(url!);
    if (ssbId) await withTenant(bersih.db, ssbId, (tx) => tx.delete(schema.ssb).where(eq(schema.ssb.id, ssbId)));
    await bersih.db.delete(schema.account).where(like(schema.account.email, `%${uid}%`));
    await bersih.client.end();
    await client.end({ timeout: 2 });
    rmSync(dir, { recursive: true, force: true });
  });

  test("ubah nama tidak menghapus WhatsApp; isian kosong atau nama pendek ditolak", async () => {
    const reg = await app.request("/auth/register-ssb", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ssbName: `Profil ${uid}`, slug: `p-${uid}`, adminName: "Admin", email: `a-${uid}@uji.test`, password: PASS }),
    });
    ssbId = (await json(reg)).ssbId;
    const cookie = reg.headers
      .getSetCookie()
      .find((c) => c.startsWith("ssb_session="))!
      .split(";")[0]!;

    expect((await call("PATCH", "/auth/me", cookie, { whatsapp: "081234567890" })).status).toBe(200);
    const r = await json(await call("PATCH", "/auth/me", cookie, { name: "  Nama Baru  " }));
    expect(r).toMatchObject({ ok: true, name: "Nama Baru" });
    expect(r.whatsapp).toBeString();
    const me = await json(await call("GET", "/auth/me", cookie));
    expect(me).toMatchObject({ name: "Nama Baru", photoV: null });
    expect(me.whatsapp).not.toBeNull();

    expect((await call("PATCH", "/auth/me", cookie, {})).status).toBe(400);
    expect((await call("PATCH", "/auth/me", cookie, { name: "A" })).status).toBe(400);
    expect((await json(await call("PATCH", "/auth/me", cookie, { whatsapp: "" }))).whatsapp).toBeNull();
    expect((await json(await call("GET", "/auth/me", cookie))).name).toBe("Nama Baru");
  });

  test("foto profil: unggah, ganti, baca, hapus; bukan gambar ditolak", async () => {
    const reg = await app.request("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `a-${uid}@uji.test`, password: PASS }),
    });
    const cookie = reg.headers
      .getSetCookie()
      .find((c) => c.startsWith("ssb_session="))!
      .split(";")[0]!;

    expect((await call("GET", "/auth/me/photo", cookie)).status).toBe(404);
    expect((await upload(cookie, new TextEncoder().encode("<svg onload=alert(1)>"))).status).toBe(415);

    const v1 = (await json(await upload(cookie, PNG))).photoV as string;
    expect(v1).toMatch(/^[0-9a-f]{8}$/);
    expect((await json(await call("GET", "/auth/me", cookie))).photoV).toBe(v1);
    const got = await call("GET", "/auth/me/photo", cookie);
    expect(got.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(PNG);

    const v2 = (await json(await upload(cookie, JPG))).photoV as string;
    expect(v2).not.toBe(v1);
    const files = () => (existsSync(join(dir, ssbId)) ? readdirSync(join(dir, ssbId)) : []);
    expect(files()).toHaveLength(1);

    expect((await call("DELETE", "/auth/me/photo", cookie)).status).toBe(204);
    expect((await json(await call("GET", "/auth/me", cookie))).photoV).toBeNull();
    expect(files()).toHaveLength(0);
    expect((await call("GET", "/auth/me/photo", cookie)).status).toBe(404);
  });

  test("hapus akun ikut menghapus berkas foto profil", async () => {
    const login = await app.request("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: `a-${uid}@uji.test`, password: PASS }),
    });
    const admin = login.headers
      .getSetCookie()
      .find((c) => c.startsWith("ssb_session="))!
      .split(";")[0]!;
    const inv = (await (await call("POST", "/invitations", admin, { role: "orang_tua" })).json()) as { token: string };
    const email = `ortu-${uid}@uji.test`;
    const acc = await app.request(`/invitations/${inv.token}/accept`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Orang Tua Uji", email, password: PASS }),
    });
    expect(acc.status).toBe(201);
    const ortu = acc.headers
      .getSetCookie()
      .find((c) => c.startsWith("ssb_session="))!
      .split(";")[0]!;

    expect((await upload(ortu, PNG)).status).toBe(200);
    const files = () => (existsSync(join(dir, ssbId)) ? readdirSync(join(dir, ssbId)) : []);
    expect(files()).toHaveLength(1);

    expect((await call("POST", "/auth/delete-account", ortu, { confirm: "salah-salah-1" })).status).toBe(400);
    expect(files()).toHaveLength(1);
    expect((await call("POST", "/auth/delete-account", ortu, { confirm: PASS })).status).toBe(200);
    expect(files()).toHaveLength(0);
    expect((await call("GET", "/auth/me", ortu)).status).toBe(401);
  });

  test("tanpa login ditolak", async () => {
    expect((await app.request("/auth/me/photo")).status).toBe(401);
  });
});
