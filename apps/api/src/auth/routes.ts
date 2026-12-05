import { and, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { deleteCookie } from "hono/cookie";
import { zv } from "../validator";
import { schema, withTenant, type Db } from "@ssb/db";
import {
  changePasswordSchema,
  loginSchema,
  mobileExchangeSchema,
  registerSsbSchema,
  selectSsbSchema,
  ssbInputSchema,
  updateProfileSchema,
  type Me,
  type Membership,
} from "@ssb/shared";
import type { Context } from "hono";
import { HttpError } from "../errors";
import { clientIp, createRateLimiter } from "../rate-limit";
import { photoVersion } from "../photo";
import { requireAccount, type AppEnv } from "./middleware";
import { dummyHash, hashPassword, verifyPassword } from "./password";
import { SESSION_COOKIE, hashToken, readSessionToken } from "./session";
import {
  consumeMobileLoginCode,
  createSession,
  createSsb,
  isUniqueViolation,
  listMemberships,
  pickActive,
  setActive,
  ssbIdBySlug,
  startSession,
} from "./service";

/** Batas percobaan login gagal: per pasangan alamat+email, dan per alamat saja untuk menebak banyak email. Hanya kegagalan yang dihitung. */
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_FAILS_PER_EMAIL = 10;
const LOGIN_FAILS_PER_IP = 100;
const EXCHANGE_FAILS_PER_IP = 20;
const tooManyAttempts = () => new HttpError(429, "rate_limited", "Terlalu banyak percobaan. Coba lagi dalam beberapa menit");

export function authRoutes(db: Db, opts: { secureCookie: boolean }) {
  const emailFails = createRateLimiter({ limit: LOGIN_FAILS_PER_EMAIL, windowMs: LOGIN_WINDOW_MS });
  const ipFails = createRateLimiter({ limit: LOGIN_FAILS_PER_IP, windowMs: LOGIN_WINDOW_MS });
  const exchangeFails = createRateLimiter({ limit: EXCHANGE_FAILS_PER_IP, windowMs: LOGIN_WINDOW_MS });

  async function verifyLogin(c: Context, { email, password, slug }: { email: string; password: string; slug?: string | undefined }) {
    const ip = clientIp(c);
    const emailKey = `${ip}|${email}`;
    // Dicek sebelum hash diverifikasi supaya penebak tidak lagi membebani server setelah kena batas.
    if (!emailFails.open(emailKey) || !ipFails.open(ip)) throw tooManyAttempts();
    const [acc] = await db.select().from(schema.account).where(eq(schema.account.email, email)).limit(1);
    // Selalu verifikasi hash, termasuk hash tiruan, agar waktu respons tidak membocorkan akun mana yang ada.
    const ok = await verifyPassword(password, acc?.passwordHash ?? (await dummyHash()));
    if (!acc?.passwordHash || !ok) {
      emailFails.fail(emailKey);
      ipFails.fail(ip);
      throw new HttpError(401, "invalid_credentials", "Email atau kata sandi salah");
    }
    emailFails.reset(emailKey);
    const memberships = await listMemberships(db, acc.id);
    const slugSsbId = slug ? await ssbIdBySlug(db, slug) : undefined;
    return { acc, memberships, active: pickActive(memberships, slugSsbId) };
  }

  /** Isi respons login untuk klien non-browser: token di body, tanpa cookie. */
  async function tokenBody(accountId: string, memberships: Membership[], active: { ssbId: string; userId: string } | null) {
    const { token, expiresAt } = await createSession(db, accountId, active);
    return { token, expiresAt: expiresAt.toISOString(), selected: active !== null, memberships };
  }

  return (
    new Hono<AppEnv>()
      // Akun baru + SSB baru + admin pertama, dengan email dan kata sandi.
      .post("/register-ssb", zv("json", registerSsbSchema), async (c) => {
        const body = c.req.valid("json");
        const passwordHash = await hashPassword(body.password);
        let accountId: string;
        try {
          const [a] = await db.insert(schema.account).values({ email: body.email, name: body.adminName, passwordHash }).returning({ id: schema.account.id });
          accountId = a!.id;
        } catch (e) {
          if (isUniqueViolation(e)) throw new HttpError(409, "email_taken", "Email sudah terdaftar. Masuk, lalu buat SSB dari akun Anda");
          throw e;
        }
        const { ssbId, userId } = await createSsb(db, accountId, body.adminName, body);
        await startSession(db, c, accountId, { ssbId, userId }, opts.secureCookie);
        return c.json({ accountId, ssbId, userId }, 201);
      })

      .post("/login", zv("json", loginSchema), async (c) => {
        const { acc, memberships, active } = await verifyLogin(c, c.req.valid("json"));
        await startSession(db, c, acc.id, active, opts.secureCookie);
        return c.json({ ok: true, selected: active !== null, memberships });
      })

      // Login untuk klien non-browser: token dikembalikan di body dan tidak ada cookie yang diset.
      .post("/token", zv("json", loginSchema), async (c) => {
        const { acc, memberships, active } = await verifyLogin(c, c.req.valid("json"));
        // Aplikasi mobile belum punya tampilan pemandu bakat (web saja); keanggotaan scout tidak dikirim ke sana.
        const mobile = memberships.filter((m) => m.role === "admin_ssb" || m.role === "pelatih" || m.role === "korlas" || m.role === "orang_tua");
        const pakai = active && mobile.some((m) => m.userId === active.userId) ? active : pickActive(mobile);
        return c.json(await tokenBody(acc.id, mobile, pakai));
      })

      // Menukar kode sekali pakai dari login Google di aplikasi mobile (ssbapp://auth?code=...) dengan token sesi.
      // Kode salah, sudah dipakai, atau kedaluwarsa dijawab sama, dan percobaan gagal dibatasi per alamat klien.
      .post("/mobile-exchange", zv("json", mobileExchangeSchema), async (c) => {
        const ip = clientIp(c);
        if (!exchangeFails.open(ip)) throw tooManyAttempts();
        const claimed = await consumeMobileLoginCode(db, c.req.valid("json").code);
        if (!claimed) {
          exchangeFails.fail(ip);
          throw new HttpError(400, "invalid_code", "Kode login tidak berlaku atau sudah dipakai. Ulangi masuk dengan Google");
        }
        const memberships = await listMemberships(db, claimed.accountId);
        // Keanggotaan bisa saja dicabut dalam dua menit masa berlaku kode; pilih ulang bila sudah tidak ada.
        const stored = claimed.active && memberships.some((m) => m.ssbId === claimed.active!.ssbId && m.userId === claimed.active!.userId) ? claimed.active : null;
        return c.json(await tokenBody(claimed.accountId, memberships, stored ?? pickActive(memberships)));
      })

      // Aplikasi mobile memakai token bearer yang sama dengan isi cookie sesi; logout mencabut sesi itu.
      .post("/logout", async (c) => {
        const token = readSessionToken(c);
        if (token) await db.delete(schema.userSession).where(eq(schema.userSession.tokenHash, hashToken(token)));
        deleteCookie(c, SESSION_COOKIE, { path: "/" });
        return c.json({ ok: true });
      })

      .get("/me", requireAccount, async (c) => {
        const a = c.get("auth")!;
        const memberships = await listMemberships(db, a.accountId);
        const active = a.member ? (memberships.find((m) => m.userId === a.member!.userId) ?? null) : null;
        const [acc] = await db
          .select({ hasPassword: schema.account.passwordHash, googleSub: schema.account.googleSub })
          .from(schema.account)
          .where(eq(schema.account.id, a.accountId))
          .limit(1);
        const member = a.member
          ? await withTenant(db, a.member.ssbId, async (tx) => {
              const [u] = await tx
                .select({ name: schema.appUser.name, whatsapp: schema.appUser.whatsapp, photoKey: schema.appUser.photoKey })
                .from(schema.appUser)
                .where(eq(schema.appUser.id, a.member!.userId))
                .limit(1);
              return u ?? null;
            })
          : null;
        // Nama yang tampil adalah nama anggota di SSB aktif (yang diubah lewat Anggota); nama akun hanya cadangan.
        const me: Me = {
          accountId: a.accountId,
          name: member?.name ?? a.accountName,
          email: a.email,
          hasPassword: acc?.hasPassword != null,
          googleLinked: acc?.googleSub != null,
          whatsapp: member?.whatsapp ?? null,
          photoV: photoVersion(member?.photoKey ?? null),
          active,
          memberships,
        };
        return c.json(me);
      })

      // Ubah nama dan/atau nomor WhatsApp sendiri pada keanggotaan di SSB aktif (nomor kosong menghapus).
      .patch("/me", requireAccount, zv("json", updateProfileSchema), async (c) => {
        const a = c.get("auth")!;
        if (!a.member) throw new HttpError(400, "no_active_ssb", "Pilih SSB terlebih dahulu");
        const { name, whatsapp } = c.req.valid("json");
        const set = { ...(name !== undefined && { name }), ...(whatsapp !== undefined && { whatsapp }) };
        const [row] = await withTenant(db, a.member.ssbId, (tx) =>
          tx.update(schema.appUser).set(set).where(eq(schema.appUser.id, a.member!.userId)).returning({ name: schema.appUser.name, whatsapp: schema.appUser.whatsapp }),
        );
        return c.json({ ok: true, name: row?.name, whatsapp: row?.whatsapp ?? null });
      })

      // Pilih SSB aktif untuk sesi ini; hanya SSB tempat akun menjadi anggota.
      .post("/select", requireAccount, zv("json", selectSsbSchema), async (c) => {
        const a = c.get("auth")!;
        const { ssbId } = c.req.valid("json");
        const m = (await listMemberships(db, a.accountId)).find((x) => x.ssbId === ssbId);
        if (!m) throw new HttpError(403, "not_a_member", "Anda bukan anggota SSB tersebut");
        if (m.status !== "aktif") throw new HttpError(403, "member_pending", m.status === "menunggu" ? "Akun Anda masih menunggu persetujuan admin SSB" : "Akun Anda tidak disetujui oleh admin SSB");
        await setActive(db, a.sessionHash, { ssbId: m.ssbId, userId: m.userId });
        return c.json({ ok: true, active: m });
      })

      // Akun yang sudah ada membuat SSB tambahan.
      .post("/ssb", requireAccount, zv("json", ssbInputSchema), async (c) => {
        const a = c.get("auth")!;
        const created = await createSsb(db, a.accountId, a.accountName, c.req.valid("json"));
        await setActive(db, a.sessionHash, created);
        return c.json(created, 201);
      })

      .post("/change-password", requireAccount, zv("json", changePasswordSchema), async (c) => {
        const a = c.get("auth")!;
        const { currentPassword, newPassword } = c.req.valid("json");
        const [acc] = await db.select().from(schema.account).where(eq(schema.account.id, a.accountId)).limit(1);
        // Akun yang hanya punya login Google boleh menambahkan kata sandi tanpa kata sandi lama.
        if (acc?.passwordHash && !(currentPassword && (await verifyPassword(currentPassword, acc.passwordHash)))) {
          throw new HttpError(400, "wrong_password", "Kata sandi saat ini salah");
        }
        await db
          .update(schema.account)
          .set({ passwordHash: await hashPassword(newPassword) })
          .where(eq(schema.account.id, a.accountId));
        // Sesi lain milik akun ini dicabut; sesi yang sedang dipakai tetap berlaku.
        await db.delete(schema.userSession).where(and(eq(schema.userSession.accountId, a.accountId), ne(schema.userSession.tokenHash, a.sessionHash)));
        return c.json({ ok: true });
      })
  );
}
