import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { schema, withTenant, type Db } from "@ssb/db";
import type { PublicPlayerCard } from "@ssb/shared";
import type { AppEnv } from "./auth/middleware";
import { ssbIdBySlug } from "./auth/service";
import { HttpError } from "./errors";
import { photoExt, photoMime, photoStore, photoVersion } from "./photo";
import { clientIp, createRateLimiter } from "./rate-limit";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Satu pesan untuk semua sebab (id salah, SSB lain, tidak aktif, dihapus), supaya jawabannya tidak membocorkan status siswa. */
const notFound = () => new HttpError(404, "not_found", "Siswa tidak ditemukan atau tidak aktif");

/**
 * Menyamarkan nama: tiap kata menyisakan separuh huruf depannya (minimal 1, maksimal 3), sisanya bintang.
 * "Raffaza Haris" menjadi "Raf**** Ha***".
 */
export const maskName = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((kata) => {
      const huruf = [...kata];
      const tampak = Math.min(3, Math.max(1, Math.floor(huruf.length / 2)));
      return huruf.slice(0, tampak).join("") + "*".repeat(huruf.length - tampak);
    })
    .join(" ");

/** Umur dalam tahun penuh menurut tanggal hari ini di WIB. */
export function ageInYears(birthDate: string, now = new Date()) {
  const hariIni = new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const tahun = Number(hariIni.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return hariIni.slice(5) < birthDate.slice(5) ? tahun - 1 : tahun;
}

const LIMIT = { limit: 60, windowMs: 10 * 60 * 1000 };

/**
 * Verifikasi kartu siswa dari landing page, tanpa sesi. Kuncinya id siswa (UUID acak) dari kode QR kartu.
 * Yang keluar hanya nama tersamar, umur, KU, dan foto; hanya siswa aktif milik SSB yang situsnya sudah terbit.
 */
export function playerVerifyRoutes(db: Db, opts: { uploadDir: string }) {
  const store = photoStore(opts.uploadDir);
  // Foto dihitung terpisah: satu pindaian memanggil keduanya.
  const cardLimit = createRateLimiter(LIMIT);
  const photoLimit = createRateLimiter(LIMIT);

  async function load(c: Context<AppEnv, "/public/site/:slug/players/:id">, limiter: typeof cardLimit) {
    if (!limiter.allow(clientIp(c))) throw new HttpError(429, "rate_limited", "Terlalu banyak pemindaian. Coba lagi beberapa menit lagi");
    const id = c.req.param("id").toLowerCase();
    if (!UUID.test(id)) throw notFound();
    const ssbId = await ssbIdBySlug(db, c.req.param("slug").toLowerCase());
    if (!ssbId) throw notFound();
    const P = schema.player;
    const [row] = await withTenant(db, ssbId, (tx) =>
      tx
        .select({ name: P.fullName, birthDate: P.birthDate, photoKey: P.photoKey, ageGroup: schema.ageGroup.name })
        .from(P)
        .innerJoin(schema.siteContent, and(eq(schema.siteContent.ssbId, P.ssbId), isNotNull(schema.siteContent.published)))
        .leftJoin(schema.ageGroup, and(eq(schema.ageGroup.ssbId, P.ssbId), eq(schema.ageGroup.id, P.ageGroupId)))
        .where(and(eq(P.id, id), eq(P.status, "aktif"), isNull(P.deletedAt)))
        .limit(1),
    );
    if (!row) throw notFound();
    return row;
  }

  return new Hono<AppEnv>()
    .get("/public/site/:slug/players/:id", async (c) => {
      const r = await load(c, cardLimit);
      const out: PublicPlayerCard = { name: maskName(r.name), age: ageInYears(r.birthDate), ageGroup: r.ageGroup, photoV: photoVersion(r.photoKey) };
      c.header("cache-control", "no-store");
      return c.json(out);
    })

    .get("/public/site/:slug/players/:id/photo", async (c) => {
      const r = await load(c, photoLimit);
      const bytes = r.photoKey ? await store.get(r.photoKey) : null;
      if (!r.photoKey || !bytes) throw notFound();
      return c.body(new Uint8Array(bytes), 200, {
        "content-type": photoMime(photoExt(r.photoKey)),
        // Foto anak: tidak disimpan di cache dan tidak diindeks mesin pencari.
        "cache-control": "no-store",
        "x-robots-tag": "noindex, noimageindex",
        "x-content-type-options": "nosniff",
        // Dipajang di landing (origin lain).
        "cross-origin-resource-policy": "cross-origin",
      });
    });
}
