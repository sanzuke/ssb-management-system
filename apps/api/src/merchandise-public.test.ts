import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { createDb, schema, withTenant } from "@ssb/db";
import { createApp } from "./app";

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("merchandise publik: tidak membocorkan data internal", () => {
  const { db, client } = createDb(url!);
  const app = createApp(
    db,
    { NODE_ENV: "test", ALLOWED_ORIGINS: "http://localhost:3001", WEB_URL: "http://web.test", SESSION_SECRET: "x".repeat(40) },
    { google: null },
  );
  const uid = randomUUID().slice(0, 8);
  const ssbIds: string[] = [];
  const call = (method: string, path: string, cookie?: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      ...(method !== "GET" ? { body: JSON.stringify(body ?? {}) } : {}),
    });

  afterAll(async () => {
    for (const id of ssbIds) await withTenant(db, id, (tx) => tx.delete(schema.ssb).where(eq(schema.ssb.id, id)));
    await db.delete(schema.account).where(like(schema.account.email, `%${uid}%`));
    await client.end();
  });

  test("daftar produk publik hanya memuat produk aktif dan tanpa harga modal", async () => {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `M ${uid}`,
      slug: `m-${uid}`,
      adminName: "Admin",
      email: `admin-${uid}@uji.test`,
      password: "kata-sandi-panjang-1",
    });
    expect(reg.status).toBe(201);
    const { ssbId } = (await reg.json()) as { ssbId: string };
    ssbIds.push(ssbId);
    const cookie = reg.headers.getSetCookie().find((c) => c.startsWith("ssb_session="))!.split(";")[0]!;

    expect((await call("POST", "/merchandise", cookie, { name: "Jersey Uji", description: "d", price: 150000, hpp: 90000, stock: 5, category: "jersey", active: true })).status).toBeLessThan(300);
    expect((await call("POST", "/merchandise", cookie, { name: "Produk Tersembunyi", price: 1000, hpp: 500, stock: 1, active: false })).status).toBeLessThan(300);

    const res = await app.request(`/public/merchandise/products?ssb=m-${uid}`);
    expect(res.status).toBe(200);
    const list = (await res.json()) as Record<string, unknown>[];
    expect(list.map((p) => p.name)).toEqual(["Jersey Uji"]);
    // Bentuk persis yang boleh keluar: harga modal, status, dan waktu ubah tidak ikut.
    expect(Object.keys(list[0]!).sort()).toEqual(["category", "description", "id", "imageFileKey", "name", "price", "stock"]);
    expect(list[0]!.category).toBe("jersey");
    expect(JSON.stringify(list)).not.toContain("90000");
  });

  test("kategori: bawaan lainnya, kode tidak dikenal ditolak, dan perubahan tersimpan", async () => {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `K ${uid}`,
      slug: `k-${uid}`,
      adminName: "Admin",
      email: `admin-k-${uid}@uji.test`,
      password: "kata-sandi-panjang-1",
    });
    expect(reg.status).toBe(201);
    ssbIds.push(((await reg.json()) as { ssbId: string }).ssbId);
    const cookie = reg.headers.getSetCookie().find((c) => c.startsWith("ssb_session="))!.split(";")[0]!;

    const tanpa = await call("POST", "/merchandise", cookie, { name: "Tanpa Kategori", price: 1000, hpp: 500, stock: 1 });
    expect(tanpa.status).toBe(201);
    const baris = (await tanpa.json()) as { id: string; category: string };
    expect(baris.category).toBe("lainnya");

    const salah = await call("POST", "/merchandise", cookie, { name: "Salah", price: 1000, hpp: 500, stock: 1, category: "senjata" });
    expect(salah.status).toBe(400);

    const ubah = await call("PUT", `/merchandise/${baris.id}`, cookie, { name: "Tanpa Kategori", price: 1000, hpp: 500, stock: 1, category: "aksesori" });
    expect(ubah.status).toBe(200);
    expect(((await ubah.json()) as { category: string }).category).toBe("aksesori");
    const daftar = (await (await call("GET", "/merchandise", cookie)).json()) as { category: string }[];
    expect(daftar.map((p) => p.category)).toEqual(["aksesori"]);
  });

  test("jebakan bot: pesanan dengan kolom website terisi dijawab seolah berhasil tanpa membuat pesanan", async () => {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `H ${uid}`,
      slug: `h-${uid}`,
      adminName: "Admin",
      email: `admin-h-${uid}@uji.test`,
      password: "kata-sandi-panjang-1",
    });
    expect(reg.status).toBe(201);
    const { ssbId } = (await reg.json()) as { ssbId: string };
    ssbIds.push(ssbId);
    const cookie = reg.headers.getSetCookie().find((c) => c.startsWith("ssb_session="))!.split(";")[0]!;
    const buat = await call("POST", "/merchandise", cookie, { name: "Bola Uji", price: 50000, hpp: 30000, stock: 5, active: true });
    expect(buat.status).toBe(201);
    const produk = (await buat.json()) as { id: string };

    const sebelum = (await (await call("GET", "/merchandise", cookie)).json()) as { name: string; stock: number }[];

    const bot = await app.request(`/public/merchandise/orders?ssb=h-${uid}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        items: [{ productId: produk.id, quantity: 2 }],
        buyerName: "Bot Spammer",
        buyerWhatsapp: "08123456789",
        shippingAddress: "Alamat bot 123",
        website: "http://spam.example",
      }),
    });
    expect(bot.status).toBe(201);
    // Tidak ada pesanan dan stok tidak berubah.
    const sesudah = (await (await call("GET", "/merchandise", cookie)).json()) as { name: string; stock: number }[];
    expect(sesudah.find((p) => p.name === "Bola Uji")!.stock).toBe(sebelum.find((p) => p.name === "Bola Uji")!.stock);
    const orders = (await (await call("GET", "/merchandise/orders", cookie)).json()) as unknown[];
    expect(orders).toHaveLength(0);
  });

  test("stok aman terhadap pesanan serentak: hanya satu yang lolos", async () => {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `S ${uid}`,
      slug: `s-${uid}`,
      adminName: "Admin",
      email: `admin-s-${uid}@uji.test`,
      password: "kata-sandi-panjang-1",
    });
    expect(reg.status).toBe(201);
    const { ssbId } = (await reg.json()) as { ssbId: string };
    ssbIds.push(ssbId);
    const cookie = reg.headers.getSetCookie().find((c) => c.startsWith("ssb_session="))!.split(";")[0]!;
    const buat = await call("POST", "/merchandise", cookie, { name: "Jersey Laris", price: 100000, hpp: 60000, stock: 2, active: true });
    expect(buat.status).toBe(201);
    const produk = (await buat.json()) as { id: string };
    const isi = { items: [{ productId: produk.id, quantity: 2 }], buyerName: "Pembeli", buyerWhatsapp: "08123456789", shippingAddress: "Alamat pembeli 456" };

    // Dua pesanan serentak memperebutkan stok yang tinggal 2.
    const [a, b] = await Promise.all([
      app.request(`/public/merchandise/orders?ssb=s-${uid}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(isi) }),
      app.request(`/public/merchandise/orders?ssb=s-${uid}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(isi) }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 400]);

    // Stok benar-benar habis, tidak minus, dan hanya satu pesanan tercatat.
    const daftar = (await (await call("GET", "/merchandise", cookie)).json()) as { name: string; stock: number }[];
    expect(daftar.find((p) => p.name === "Jersey Laris")!.stock).toBe(0);
    const orders = (await (await call("GET", "/merchandise/orders", cookie)).json()) as unknown[];
    expect(orders).toHaveLength(1);
  });

  test("produk yang pernah dipesan bisa dihapus dan riwayat pesanannya tetap utuh", async () => {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `D ${uid}`,
      slug: `d-${uid}`,
      adminName: "Admin",
      email: `admin-d-${uid}@uji.test`,
      password: "kata-sandi-panjang-1",
    });
    expect(reg.status).toBe(201);
    const { ssbId } = (await reg.json()) as { ssbId: string };
    ssbIds.push(ssbId);
    const cookie = reg.headers.getSetCookie().find((c) => c.startsWith("ssb_session="))!.split(";")[0]!;
    const buat = await call("POST", "/merchandise", cookie, { name: "Tas Lama", price: 75000, hpp: 40000, stock: 3, active: true });
    expect(buat.status).toBe(201);
    const produk = (await buat.json()) as { id: string };
    const pesan = await call("POST", `/public/merchandise/orders?ssb=d-${uid}`, undefined, {
      items: [{ productId: produk.id, quantity: 2 }],
      buyerName: "Pembeli",
      buyerWhatsapp: "08123456789",
      shippingAddress: "Alamat pembeli 321",
    });
    expect(pesan.status).toBe(201);

    expect((await call("DELETE", `/merchandise/${produk.id}`, cookie)).status).toBe(200);
    expect(await (await call("GET", "/merchandise", cookie)).json()).toEqual([]);

    const orders = (await (await call("GET", "/merchandise/orders", cookie)).json()) as { total: number; items: Record<string, unknown>[] }[];
    expect(orders).toHaveLength(1);
    expect(orders[0]!.total).toBe(150000);
    expect(orders[0]!.items).toHaveLength(1);
    expect(orders[0]!.items[0]).toMatchObject({ productId: null, productName: "Tas Lama", unitPrice: 75000, quantity: 2 });
  });

  test("batas laju: pesanan publik kelebihan kuota dijawab 429", async () => {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `R ${uid}`,
      slug: `r-${uid}`,
      adminName: "Admin",
      email: `admin-r-${uid}@uji.test`,
      password: "kata-sandi-panjang-1",
    });
    expect(reg.status).toBe(201);
    const { ssbId } = (await reg.json()) as { ssbId: string };
    ssbIds.push(ssbId);
    const isi = { items: [{ productId: randomUUID(), quantity: 1 }], buyerName: "Pembeli", buyerWhatsapp: "08123456789", shippingAddress: "Alamat pembeli 789" };
    for (let i = 0; i < 10; i++) {
      // Produk tidak ada: 404 tetap dihitung kuota, tapi tidak pernah 429 sampai kuota habis.
      const res = await app.request(`/public/merchandise/orders?ssb=r-${uid}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(isi),
      });
      expect(res.status).toBe(404);
    }
    const res11 = await app.request(`/public/merchandise/orders?ssb=r-${uid}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(isi),
    });
    expect(res11.status).toBe(429);
    // Slug berbeda tetap punya kuotanya sendiri.
    expect((await call("GET", "/public/merchandise/products?ssb=h-" + uid)).status).toBe(200);
  });
});
