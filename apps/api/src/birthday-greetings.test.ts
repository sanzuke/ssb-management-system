import { afterAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { createDb, schema, withTenant } from "@ssb/db";
import { createApp } from "./app";
import { sendBirthdayGreetings } from "./birthday-greetings";
import type { PushMessage } from "./push";

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("ucapan ulang tahun siswa", () => {
  const { db, client } = createDb(url!);
  const app = createApp(
    db,
    { NODE_ENV: "test", ALLOWED_ORIGINS: "http://localhost:3001", WEB_URL: "http://web.test", SESSION_SECRET: "x".repeat(40) },
    { google: null },
  );
  const uid = randomUUID().slice(0, 8);
  const PASS = "kata-sandi-panjang-1";
  const ssbIds: string[] = [];
  const logger = { log: () => {} } as any;

  const call = (method: string, path: string, cookie?: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
      ...(method !== "GET" && method !== "DELETE" ? { body: JSON.stringify(body ?? {}) } : {}),
    });
  const json = async (res: Response) => (await res.json()) as any;
  const sessionOf = (res: Response) =>
    res.headers
      .getSetCookie()
      .find((c) => c.startsWith("ssb_session="))!
      .split(";")[0]!;

  afterAll(async () => {
    const bersih = createDb(url!);
    for (const id of ssbIds) await withTenant(bersih.db, id, (tx) => tx.delete(schema.ssb).where(eq(schema.ssb.id, id)));
    await bersih.db.delete(schema.account).where(like(schema.account.email, `%${uid}%`));
    await bersih.client.end();
    await client.end({ timeout: 2 });
  });

  test("wali dapat satu ucapan per akun, sekali setahun, dan baru setelah jam 07.00 WIB", async () => {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `Ultah ${uid}`,
      slug: `u-${uid}`,
      adminName: "Admin",
      email: `admin-${uid}@uji.test`,
      password: PASS,
    });
    expect(reg.status).toBe(201);
    const { ssbId } = await json(reg);
    ssbIds.push(ssbId);
    const admin = sessionOf(reg);
    const ku = (await json(await call("POST", "/age-groups", admin, { name: "KU-10", minAge: 9, maxAge: 12 }))).id;
    const mk = async (fullName: string, birthDate: string, status?: string) => {
      const p = await json(await call("POST", "/players", admin, { fullName, birthDate, ageGroupId: ku }));
      if (status)
        await withTenant(db, ssbId, (tx) =>
          tx
            .update(schema.player)
            .set({ status: status as "keluar" })
            .where(eq(schema.player.id, p.id)),
        );
      return p;
    };
    const a = await mk(`Aira${uid}`, "2016-03-10");
    const b = await mk(`Bima${uid}`, "2015-03-10");
    await mk(`Cici${uid}`, "2016-03-11"); // bukan hari ini
    const d = await mk(`Dodi${uid}`, "2016-03-10", "keluar"); // sudah keluar
    const inv = async (playerId: string) => json(await call("POST", "/invitations", admin, { role: "orang_tua", playerId }));
    const gabung = async (nama: string, playerIds: string[]) => {
      const first = await inv(playerIds[0]!);
      const email = `wali-${nama}-${uid}@uji.test`;
      const acc = await call("POST", `/invitations/${first.token}/accept`, undefined, { name: `Ibu ${nama}`, email, password: PASS });
      expect(acc.status).toBe(201);
      const cookie = sessionOf(acc);
      const me = await json(await call("GET", "/auth/me", cookie));
      for (const id of playerIds.slice(1)) {
        expect((await call("POST", `/players/${id}/guardians`, admin, { userId: me.active.userId })).status).toBe(201);
      }
    };
    await gabung("Satu", [a.id, b.id]); // dua anak, satu akun
    await gabung("Dua", [d.id]);

    const kirim: PushMessage[] = [];
    const pusher = { send: async (_ids: string[], m: PushMessage) => void kirim.push(m) };
    const punya = (m: PushMessage) => m.title.includes(uid) || m.body.includes(uid);

    // 06.59 WIB (23.59 UTC hari sebelumnya): belum waktunya, dan tahun belum dicatat
    await sendBirthdayGreetings({ db, pusher, logger, now: () => Date.parse("2027-03-09T23:59:00Z") });
    expect(kirim.filter(punya)).toEqual([]);

    // 07.00 WIB
    const t = () => Date.parse("2027-03-10T00:00:00Z");
    await sendBirthdayGreetings({ db, pusher, logger, now: t });
    const wali = kirim.filter(punya);
    expect(wali).toHaveLength(1);
    expect(wali[0]!.type).toBe("birthday");
    expect(wali[0]!.title).toBe(`Selamat ulang tahun, Aira${uid} dan Bima${uid}! 🎂`);
    expect(wali[0]!.route).toBe("/");

    // putaran berikutnya di hari yang sama tidak mengirim ulang
    await sendBirthdayGreetings({ db, pusher, logger, now: t });
    expect(kirim.filter(punya)).toHaveLength(1);

    // tahun depan dikirim lagi
    await sendBirthdayGreetings({ db, pusher, logger, now: () => Date.parse("2028-03-10T05:00:00Z") });
    expect(kirim.filter(punya)).toHaveLength(2);
  }, 30_000);

  test("lahir 29/ Februari dirayakan 28 Februari di tahun bukan kabisat", async () => {
    const reg = await call("POST", "/auth/register-ssb", undefined, {
      ssbName: `Kabisat ${uid}`,
      slug: `k-${uid}`,
      adminName: "Admin",
      email: `admin-k-${uid}@uji.test`,
      password: PASS,
    });
    const { ssbId } = await json(reg);
    ssbIds.push(ssbId);
    const admin = sessionOf(reg);
    const ku = (await json(await call("POST", "/age-groups", admin, { name: "KU-12", minAge: 9, maxAge: 14 }))).id;
    const p = await json(await call("POST", "/players", admin, { fullName: `Kabi${uid}`, birthDate: "2016-02-29", ageGroupId: ku }));
    const inv = await json(await call("POST", "/invitations", admin, { role: "orang_tua", playerId: p.id }));
    const email = `wali-kabi-${uid}@uji.test`;
    expect((await call("POST", `/invitations/${inv.token}/accept`, undefined, { name: "Ibu Kabi", email, password: PASS })).status).toBe(201);

    const kirim: PushMessage[] = [];
    const pusher = { send: async (_ids: string[], m: PushMessage) => void kirim.push(m) };
    await sendBirthdayGreetings({ db, pusher, logger, now: () => Date.parse("2027-02-28T03:00:00Z") });
    expect(kirim.filter((m) => m.title.includes(uid))).toHaveLength(1);
    expect(kirim.find((m) => m.title.includes(uid))!.body).toContain("genap 11 tahun");
  }, 30_000);
});
