import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, like } from "drizzle-orm";
import { createDb, schema, withTenant } from "@ssb/db";
import { emptySiteContent } from "@ssb/shared";
import { createApp } from "./app";
import { newPhotoKey, photoStore, photoVersion } from "./photo";
import { ageInYears, maskName } from "./player-verify";

describe("penyamaran nama dan umur", () => {
  test("tiap kata menyisakan huruf depan, sisanya bintang", () => {
    expect(maskName("Raffaza Haris")).toBe("Raf**** Ha***");
    expect(maskName("  Muhammad   Al  A ")).toBe("Muh***** A* A");
    expect(maskName("Ali")).toBe("A**");
  });

  test("umur berganti tepat di hari ulang tahun menurut WIB", () => {
    expect(ageInYears("2012-06-10", new Date("2026-06-09T16:59:00Z"))).toBe(13);
    expect(ageInYears("2012-06-10", new Date("2026-06-09T17:00:00Z"))).toBe(14);
  });
});

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("verifikasi kartu siswa dari landing", () => {
  const { db, client } = createDb(url!);
  const uid = randomUUID().slice(0, 8);
  const ssbIds: string[] = [];
  const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(20).fill(1)]);
  let dir = "";
  let app: ReturnType<typeof createApp>;

  async function akademi(tag: string, terbit: boolean) {
    const slug = `vf-${tag}-${uid}`;
    const reg = await app.request("/auth/register-ssb", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ssbName: `V ${tag} ${uid}`, slug, adminName: "Admin", email: `vf-${tag}-${uid}@uji.test`, password: "kata-sandi-panjang-1" }),
    });
    expect(reg.status).toBe(201);
    const { ssbId } = (await reg.json()) as { ssbId: string };
    ssbIds.push(ssbId);
    const konten = emptySiteContent("V");
    await withTenant(db, ssbId, (tx) =>
      tx.insert(schema.siteContent).values({ ssbId, draft: konten, ...(terbit ? { published: konten, publishedAt: new Date() } : {}) }),
    );
    const cookie = reg.headers
      .getSetCookie()
      .find((c) => c.startsWith("ssb_session="))!
      .split(";")[0]!;
    return { ssbId, slug, cookie };
  }
  const siswa = async (ssbId: string, extra: Partial<typeof schema.player.$inferInsert> = {}) => {
    const [p] = await withTenant(db, ssbId, (tx) =>
      tx
        .insert(schema.player)
        .values({ ssbId, fullName: "Raffaza Haris", birthDate: "2012-01-01", ...extra })
        .returning({ id: schema.player.id }),
    );
    return p!.id;
  };
  const get = (slug: string, id: string, akhir = "") =>
    app.request(`/public/site/${slug}/players/${id}${akhir}`, { headers: { origin: "https://landing.test" } });

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "ssb-verif-"));
    app = createApp(
      db,
      {
        NODE_ENV: "test",
        ALLOWED_ORIGINS: "http://localhost:3001",
        WEB_URL: "http://web.test",
        SESSION_SECRET: "x".repeat(40),
        UPLOAD_DIR: dir,
        LANDING_ORIGINS: "https://landing.test",
        LANDING_URL: "https://landing.test/",
      },
      { google: null },
    );
  });

  afterAll(async () => {
    for (const id of ssbIds) await withTenant(db, id, (tx) => tx.delete(schema.ssb).where(eq(schema.ssb.id, id)));
    await db.delete(schema.account).where(like(schema.account.email, `%${uid}%`));
    await client.end();
    await rm(dir, { recursive: true, force: true });
  });

  test("hanya nama tersamar, umur, KU, dan foto yang keluar", async () => {
    const a = await akademi("a", true);
    const [ku] = await withTenant(db, a.ssbId, (tx) =>
      tx.insert(schema.ageGroup).values({ ssbId: a.ssbId, name: "K-14", minAge: 13, maxAge: 14 }).returning({ id: schema.ageGroup.id }),
    );
    const id = await siswa(a.ssbId, { ageGroupId: ku!.id, nisn: "0123456789", guardianName: "Wali Rahasia", medicalNote: "asma" });
    const key = newPhotoKey(a.ssbId, id, "jpg");
    await photoStore(dir).put(key, JPG);
    await withTenant(db, a.ssbId, (tx) => tx.update(schema.player).set({ photoKey: key }).where(eq(schema.player.id, id)));

    const res = await get(a.slug, id);
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("https://landing.test");
    expect(res.headers.get("cache-control")).toBe("no-store");
    // Bentuk persis: kolom baru di tabel siswa tidak boleh ikut keluar tanpa sengaja.
    expect(await res.json()).toEqual({ name: "Raf**** Ha***", age: ageInYears("2012-01-01"), ageGroup: "K-14", photoV: photoVersion(key) });

    const foto = await get(a.slug, id, "/photo");
    expect([foto.status, foto.headers.get("content-type"), foto.headers.get("cross-origin-resource-policy")]).toEqual([200, "image/jpeg", "cross-origin"]);
    expect(new Uint8Array(await foto.arrayBuffer())).toEqual(JPG);
  });

  test("siswa tidak aktif, dihapus, milik SSB lain, atau id salah dijawab 404 yang sama", async () => {
    const b = await akademi("b", true);
    const c = await akademi("c", true);
    const draf = await akademi("d", false);
    const aktif = await siswa(b.ssbId);
    expect((await get(b.slug, aktif)).status).toBe(200);
    expect((await get(b.slug, aktif, "/photo")).status).toBe(404); // belum punya foto
    const kasus: [string, string][] = [
      [b.slug, await siswa(b.ssbId, { status: "keluar" })],
      [b.slug, await siswa(b.ssbId, { status: "cuti" })],
      [b.slug, await siswa(b.ssbId, { deletedAt: new Date() })],
      [c.slug, aktif],
      [draf.slug, await siswa(draf.ssbId)],
      [`tidak-ada-${uid}`, aktif],
      [b.slug, randomUUID()],
      [b.slug, "bukan-uuid"],
    ];
    const pesan = new Set<string>();
    for (const [slug, id] of kasus) {
      for (const akhir of ["", "/photo"]) {
        const res = await get(slug, id, akhir);
        expect(res.status).toBe(404);
        pesan.add(await res.text());
      }
    }
    expect(pesan.size).toBe(1);
  });

  test("alamat QR kartu mengarah ke landing hanya bila situs SSB terbit", async () => {
    const verifyUrl = async (cookie: string) =>
      ((await (await app.request("/ssb/profile", { headers: { cookie } })).json()) as { verifyUrl: string | null }).verifyUrl;
    expect(await verifyUrl((await akademi("e", true)).cookie)).toBe("https://landing.test/siswa");
    expect(await verifyUrl((await akademi("f", false)).cookie)).toBeNull();
  });

  test("dibatasi per alamat IP", async () => {
    const app2 = createApp(
      db,
      { NODE_ENV: "test", ALLOWED_ORIGINS: "", WEB_URL: "http://web.test", SESSION_SECRET: "x".repeat(40), UPLOAD_DIR: dir },
      { google: null },
    );
    const status: number[] = [];
    for (let i = 0; i < 61; i++) status.push((await app2.request("/public/site/x/players/bukan-uuid", { headers: { "x-real-ip": "2.2.2.2" } })).status);
    expect(status.slice(0, 60).every((s) => s === 404)).toBe(true);
    expect(status[60]).toBe(429);
    expect((await app2.request("/public/site/x/players/bukan-uuid", { headers: { "x-real-ip": "3.3.3.3" } })).status).toBe(404);
  });
});
