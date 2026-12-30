import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { schema, withTenant, type Db } from "@ssb/db";
import { eq } from "drizzle-orm";
import type { Health } from "@ssb/shared";
import { errorBody, onError } from "./errors";
import { loadAuth, requirePermission, type AppEnv } from "./auth/middleware";
import { authRoutes } from "./auth/routes";
import { profilePhotoRoutes } from "./profile-photo";
import { googleRoutes } from "./auth/google-routes";
import { createGoogleProvider, type GoogleProvider } from "./auth/google";
import { feeRoutes } from "./fees";
import { feeSettingRoutes } from "./fee-settings";
import { whatsappSettingRoutes } from "./whatsapp";
import { mailboxRoutes, type MailboxAdmin } from "./mailboxes";
import { talentRoutes } from "./talent";
import { newsRoutes, postRoutes, publicPostRoutes } from "./posts";
import { seoRoutes } from "./seo";
import { playerVerifyRoutes } from "./player-verify";
import { publicSiteRoutes, siteRoutes } from "./site";
import { memberRoutes } from "./members";
import { invitationRoutes } from "./invitations";
import type { Mailer } from "./mail";
import { passwordResetRoutes } from "./password-reset";
import { masterRoutes } from "./master";
import { playerRoutes } from "./players";
import { documentRoutes } from "./documents";
import { sessionRoutes } from "./sessions";
import { coachRecapRoutes } from "./coach-recap";
import { assessmentRoutes } from "./assessments";
import { badgeRoutes } from "./badges";
import { injuryRoutes } from "./injuries";
import { merchandiseRoutes } from "./merchandise";
import { calendarRoutes } from "./calendar";
import { fundraisingRoutes } from "./fundraising";
import { marketValueRoutes } from "./market-value";
import { positionWeightRoutes } from "./position-weights";
import type { Env } from "./env";
import { createLogger, requestLogger, type Logger } from "./logger";
import { absenceRequestRoutes } from "./absence-requests";
import { createNotifier, pushRoutes, type Pusher } from "./push";

export type AppDeps = {
  google?: GoogleProvider | null;
  logger?: Logger;
  mailer?: Mailer | null;
  mailboxes?: MailboxAdmin | null;
  /** Hanya untuk tes: menerima janji pengiriman pesan WhatsApp pendaftar trial yang berjalan di latar belakang. */
  onPesanTrial?: (selesai: Promise<void>) => void;
  /** Pengirim push (FCM). null/kosong = push tidak aktif; tes memasang pengirim tiruan. */
  pusher?: Pusher | null;
  /** Hanya untuk tes: menerima janji pengiriman push yang berjalan di latar belakang. */
  onLatar?: (selesai: Promise<void>) => void;
};

export function createApp(
  db: Db,
  env: Pick<Env, "NODE_ENV" | "ALLOWED_ORIGINS"> &
    Partial<
      Pick<
        Env,
        | "WEB_URL"
        | "PUBLIC_API_URL"
        | "SESSION_SECRET"
        | "TOKEN_SECRET"
        | "GOOGLE_CLIENT_ID"
        | "GOOGLE_CLIENT_SECRET"
        | "UPLOAD_DIR"
        | "LANDING_ORIGINS"
        | "LANDING_URL"
        | "LANDING_INDEX_PATH"
      >
    >,
  deps: AppDeps = {},
) {
  const secureCookie = env.NODE_ENV === "production";
  const webUrl = env.WEB_URL ?? "http://localhost:3001";
  const google =
    deps.google !== undefined
      ? deps.google
      : env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? createGoogleProvider({
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            redirectUri: `${env.PUBLIC_API_URL ?? "http://localhost:3000"}/auth/google/callback`,
          })
        : null;

  const app = new Hono<AppEnv>();
  const logger = deps.logger ?? createLogger({ silent: env.NODE_ENV === "test" });
  // Push dikirim di latar belakang oleh pemicu di sesi, rapor, tagihan, dan pengajuan izin; tanpa pengirim semuanya dilewati.
  const notifier = createNotifier({ db, pusher: deps.pusher ?? null, logger, track: deps.onLatar });
  app.use(requestLogger(logger));
  app.onError(onError);
  app.notFound((c) => c.json(errorBody("not_found", "Tidak ditemukan"), 404));

  // Perlindungan CSRF untuk permintaan berbentuk form; cookie sesi juga SameSite=Lax.
  // Permintaan dengan token Bearer (aplikasi mobile, tanpa header Origin) dilewati: situs lain tidak bisa menyisipkan header Authorization.
  const csrfGuard = csrf({ origin: env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()) });
  app.use((c, next) => (c.req.header("authorization")?.startsWith("Bearer ") ? next() : csrfGuard(c, next)));
  app.use(loadAuth(db));

  return (
    app
      .get("/health", (c) => {
        const body: Health = { status: "ok", service: "ssb-api", time: new Date().toISOString() };
        return c.json(body);
      })
      .route("/", passwordResetRoutes(db, { webUrl, mailer: deps.mailer ?? null, logger }))
      .route("/auth/google", googleRoutes(db, { provider: google, secret: env.SESSION_SECRET, webUrl, secureCookie }))
      .route("/auth", authRoutes(db, { secureCookie }))
      .route("/auth", profilePhotoRoutes(db, { uploadDir: env.UPLOAD_DIR ?? "./uploads" }))
      .route("/invitations", invitationRoutes(db, { secureCookie, webUrl, secret: env.TOKEN_SECRET ?? env.SESSION_SECRET ?? "" }))
      .route("/", masterRoutes(db, { uploadDir: env.UPLOAD_DIR ?? "./uploads", landingUrl: env.LANDING_URL ?? "http://localhost:5173" }))
      .route("/", playerRoutes(db, { uploadDir: env.UPLOAD_DIR ?? "./uploads" }))
      .route("/", documentRoutes(db, { uploadDir: env.UPLOAD_DIR ?? "./uploads" }))
      .route("/", sessionRoutes(db, { notifier }))
      .route("/", coachRecapRoutes(db))
      .route("/", absenceRequestRoutes(db, { notifier }))
      .route("/", pushRoutes(db))
      .route("/", feeRoutes(db, { secret: env.TOKEN_SECRET ?? env.SESSION_SECRET ?? "", notifier }))
      .route("/", feeSettingRoutes(db))
      .route("/", whatsappSettingRoutes(db, { secret: env.TOKEN_SECRET ?? env.SESSION_SECRET ?? "" }))
      .route("/", siteRoutes(db, { webUrl }))
      .route(
        "/",
        publicSiteRoutes(db, {
          landingOrigins: (env.LANDING_ORIGINS ?? "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          whatsappSecret: env.TOKEN_SECRET ?? env.SESSION_SECRET ?? "",
          logger,
          onPesanTrial: deps.onPesanTrial,
        }),
      )
      // Setelah publicSiteRoutes: aturan CORS /public/* dipasang di sana.
      .route("/", playerVerifyRoutes(db, { uploadDir: env.UPLOAD_DIR ?? "./uploads" }))
      .route("/", mailboxRoutes(deps.mailboxes ?? null))
      .route("/", talentRoutes(db, { uploadDir: env.UPLOAD_DIR ?? "./uploads", notifier, mailer: deps.mailer ?? null, webUrl, logger }))
      .route("/", newsRoutes(db, { publicApiUrl: env.PUBLIC_API_URL ?? "http://localhost:3000" }))
      .route("/", postRoutes(db, { uploadDir: env.UPLOAD_DIR ?? "./uploads", publicApiUrl: env.PUBLIC_API_URL ?? "http://localhost:3000" }))
      .route(
        "/",
        publicPostRoutes(db, {
          uploadDir: env.UPLOAD_DIR ?? "./uploads",
          publicApiUrl: env.PUBLIC_API_URL ?? "http://localhost:3000",
          landingUrl: env.LANDING_URL ?? "http://localhost:5173",
          landingIndexPath: env.LANDING_INDEX_PATH ?? "./landing-index.html",
        }),
      )
      .route(
        "/",
        seoRoutes(db, {
          publicApiUrl: env.PUBLIC_API_URL ?? "http://localhost:3000",
          landingUrl: env.LANDING_URL ?? "http://localhost:5173",
          landingIndexPath: env.LANDING_INDEX_PATH ?? "./landing-index.html",
        }),
      )
      .route("/", memberRoutes(db, { uploadDir: env.UPLOAD_DIR ?? "./uploads" }))
      .route("/", assessmentRoutes(db, { notifier, uploadDir: env.UPLOAD_DIR ?? "./uploads" }))
      .route("/", badgeRoutes(db))
      .route("/", injuryRoutes(db))
      .route("/", positionWeightRoutes(db))
      .route("/", merchandiseRoutes(db))
      .route("/", calendarRoutes(db))
      .route("/", fundraisingRoutes(db))
      .route("/", marketValueRoutes(db))
      .route("/", memberRoutes(db, { uploadDir: env.UPLOAD_DIR ?? "./uploads" }))
      // Daftar anggota SSB sendiri; hanya admin SSB.
      .get("/users", requirePermission("user.list"), async (c) => {
        const m = c.get("auth")!.member!;
        const rows = await withTenant(db, m.ssbId, (tx) =>
          tx
            .select({ id: schema.appUser.id, name: schema.appUser.name, email: schema.account.email, role: schema.appUser.role })
            .from(schema.appUser)
            .innerJoin(schema.account, eq(schema.account.id, schema.appUser.accountId)),
        );
        return c.json(rows);
      })
  );
}

export type AppType = ReturnType<typeof createApp>;
