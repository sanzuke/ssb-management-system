import { schema, type Tx } from "@ssb/db";
import { sql } from "drizzle-orm";
import type { UserRole } from "@ssb/shared";

/** Kode jenis ID: siswa dan staf yang punya nomor. Peran lain (admin, korlas, orang tua, pemandu) tidak diberi nomor. */
export const kodeId = { siswa: "SIS", pelatih: "COA", official: "OFF", manager: "MGT", medis: "MED" } as const;
export type JenisId = keyof typeof kodeId;

export const jenisStaf = (role: UserRole): JenisId | null => (role === "pelatih" || role === "official" || role === "manager" || role === "medis" ? role : null);

/**
 * ID otomatis berformat <awalan SSB>-<kode>-<tahun>-<urutan 4 digit>, mis. FU-SIS-2027-0001.
 * Urutan dihitung per SSB, jenis, dan tahun dalam satu pernyataan atomik, jadi dua permintaan serentak tidak mendapat nomor yang sama.
 */
export async function nextId(tx: Tx, ssbId: string, jenis: JenisId, now = new Date()): Promise<string> {
  const year = now.getFullYear();
  const kode = kodeId[jenis];
  const rows = await tx
    .insert(schema.idCounter)
    .values({ ssbId, kind: kode, year, seq: 1 })
    .onConflictDoUpdate({ target: [schema.idCounter.ssbId, schema.idCounter.kind, schema.idCounter.year], set: { seq: sql`${schema.idCounter.seq} + 1` } })
    .returning({ seq: schema.idCounter.seq });
  const [s] = await tx.select({ prefix: schema.ssb.memberPrefix }).from(schema.ssb).limit(1);
  return `${(s?.prefix ?? "FU").replace(/-+$/, "")}-${kode}-${year}-${String(rows[0]!.seq).padStart(4, "0")}`;
}
