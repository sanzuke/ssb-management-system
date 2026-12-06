/**
 * Menjadikan akun contoh di SSB demo sebagai akun uji untuk reviewer Google Play.
 *
 * Langkah (di server, kata sandi seed hanya pegangan sementara):
 *   1. NODE_ENV=production ALLOW_SEED=1 SEED_PASSWORD=<acak> UPLOAD_DIR=<folder foto> \
 *      SEED_SLUG=demo-reviewer SEED_DOMAIN=demo.familyunitedfa.com SEED_SSB_NAME="Family United (Demo)" bun run db:seed
 *   2. SEED_SLUG=demo-reviewer SEED_DOMAIN=demo.familyunitedfa.com REVIEWER_PASSWORD=<kata sandi> bun tools/seed-reviewer.ts
 *
 * Akun orang tua (dua anak, rapor, tagihan) dan akun pelatih diberi email dan nama reviewer. Tanpa REVIEWER_PASSWORD,
 * hanya email dan nama yang diganti; skrip ini aman dijalankan ulang untuk mengganti kata sandi.
 * Hanya menyentuh SSB demo (SEED_SLUG); data sungguhan tidak tersentuh.
 */
import { eq } from "drizzle-orm";
import { createDb, schema, withTenant } from "@ssb/db";

const url = process.env.DATABASE_URL;
const slug = process.env.SEED_SLUG;
const domain = process.env.SEED_DOMAIN;
if (!url || !slug || !domain) throw new Error("DATABASE_URL, SEED_SLUG, dan SEED_DOMAIN wajib diisi.");
const password = process.env.REVIEWER_PASSWORD;
if (password !== undefined && password.length < 10) throw new Error("REVIEWER_PASSWORD minimal 10 karakter.");

const akun = [
  { dari: `ortu01@${domain}`, jadi: "reviewer@familyunitedfa.com", nama: "Reviewer Google Play" },
  { dari: `budi@${domain}`, jadi: "reviewer-pelatih@familyunitedfa.com", nama: "Pelatih Reviewer" },
];

const { db, client } = createDb(url);
const [dir] = await db.select({ ssbId: schema.ssbDirectory.ssbId }).from(schema.ssbDirectory).where(eq(schema.ssbDirectory.slug, slug)).limit(1);
if (!dir) throw new Error(`SSB demo "${slug}" tidak ditemukan. Jalankan db:seed dulu.`);

for (const a of akun) {
  const [acc] = await db.select({ id: schema.account.id, email: schema.account.email }).from(schema.account).where(eq(schema.account.email, a.dari)).limit(1);
  const [sudah] = await db.select({ id: schema.account.id }).from(schema.account).where(eq(schema.account.email, a.jadi)).limit(1);
  const id = acc?.id ?? sudah?.id;
  if (!id) throw new Error(`Akun ${a.dari} maupun ${a.jadi} tidak ada.`);
  const hash = password ? await Bun.password.hash(password, { algorithm: "argon2id" }) : undefined;
  await db
    .update(schema.account)
    .set({ email: a.jadi, name: a.nama, ...(hash ? { passwordHash: hash } : {}) })
    .where(eq(schema.account.id, id));
  await withTenant(db, dir.ssbId, (tx) => tx.update(schema.appUser).set({ name: a.nama }).where(eq(schema.appUser.accountId, id)));
  console.log(`${a.jadi}: ${hash ? "kata sandi diatur" : "kata sandi seed (belum diganti)"}`);
}
await client.end();
