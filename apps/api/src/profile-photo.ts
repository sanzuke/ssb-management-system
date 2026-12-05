import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { schema, withTenant, type Db } from "@ssb/db";
import type { AppEnv } from "./auth/middleware";
import { requireAccount } from "./auth/middleware";
import { HttpError } from "./errors";
import { newPhotoKey, PHOTO_MAX_BYTES, photoExt, photoMime, photoStore, photoVersion, sniffImage } from "./photo";

const notFound = (what: string) => new HttpError(404, "not_found", `${what} tidak ditemukan`);

/** Foto profil sendiri pada keanggotaan di SSB aktif. Berkas hanya bisa dibaca pemiliknya lewat endpoint ini. */
export function profilePhotoRoutes(db: Db, opts: { uploadDir: string }) {
  const store = photoStore(opts.uploadDir);
  const member = (c: { get: (k: "auth") => { member: { ssbId: string; userId: string } | null } | undefined }) => {
    const m = c.get("auth")?.member;
    if (!m) throw new HttpError(400, "no_active_ssb", "Pilih SSB terlebih dahulu");
    return m;
  };

  return new Hono<AppEnv>()
    .put(
      "/me/photo",
      requireAccount,
      bodyLimit({
        maxSize: PHOTO_MAX_BYTES + 64 * 1024,
        onError: () => {
          throw new HttpError(413, "photo_too_large", "Foto terlalu besar (maksimal 2 MB)");
        },
      }),
      async (c) => {
        const m = member(c);
        const body = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
        const file = body.file;
        if (!(file instanceof File)) throw new HttpError(400, "bad_request", 'Kirim berkas foto pada kolom "file"');
        if (file.size > PHOTO_MAX_BYTES) throw new HttpError(413, "photo_too_large", "Foto terlalu besar (maksimal 2 MB)");
        const bytes = new Uint8Array(await file.arrayBuffer());
        const ext = sniffImage(bytes);
        if (!ext) throw new HttpError(415, "photo_type", "Foto harus berformat JPG, PNG, atau WebP");
        const key = newPhotoKey(m.ssbId, m.userId, ext);
        const old = await withTenant(db, m.ssbId, async (tx) => {
          const [cur] = await tx.select({ key: schema.appUser.photoKey }).from(schema.appUser).where(eq(schema.appUser.id, m.userId)).limit(1);
          if (!cur) return undefined;
          await store.put(key, bytes);
          await tx.update(schema.appUser).set({ photoKey: key }).where(eq(schema.appUser.id, m.userId));
          return cur.key;
        });
        if (old === undefined) throw notFound("Anggota");
        if (old) await store.remove(old);
        return c.json({ photoV: photoVersion(key) });
      },
    )
    .get("/me/photo", requireAccount, async (c) => {
      const m = member(c);
      const [row] = await withTenant(db, m.ssbId, (tx) =>
        tx.select({ key: schema.appUser.photoKey }).from(schema.appUser).where(eq(schema.appUser.id, m.userId)).limit(1),
      );
      const bytes = row?.key ? await store.get(row.key) : null;
      if (!row?.key || !bytes) throw notFound("Foto");
      return c.body(bytes, 200, {
        "content-type": photoMime(photoExt(row.key)),
        "cache-control": "private, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      });
    })
    .delete("/me/photo", requireAccount, async (c) => {
      const m = member(c);
      const old = await withTenant(db, m.ssbId, async (tx) => {
        const [cur] = await tx.select({ key: schema.appUser.photoKey }).from(schema.appUser).where(eq(schema.appUser.id, m.userId)).limit(1);
        if (!cur) return undefined;
        await tx.update(schema.appUser).set({ photoKey: null }).where(eq(schema.appUser.id, m.userId));
        return cur.key;
      });
      if (old === undefined) throw notFound("Anggota");
      if (old) await store.remove(old);
      return c.body(null, 204);
    });
}
