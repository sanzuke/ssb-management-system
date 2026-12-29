import writeXlsxFile, { type Row } from "write-excel-file/universal";
import { roleLabel, type CoachAttendanceRecap, type CoachAttendanceRecapRow } from "@ssb/shared";
import { esc } from "../seo";

const dibuat = (d: Date) => `Dibuat ${d.toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" })} WIB`;
const lingkup = (r: CoachAttendanceRecap) =>
  `Periode: ${r.period?.name ?? "Semua periode"} | KU: ${r.ageGroup?.name ?? "Semua KU"} | ${r.sessionsHeld} sesi tercatat`;
const daftarKu = (r: CoachAttendanceRecapRow) => r.ageGroups.map((g) => g.name).join(", ") || "-";
const KETERANGAN =
  "Persentase = hadir dibagi sesi yang absensinya tercatat. Belum diisi = sesi yang sudah lewat saat staf bertugas tetapi absensinya belum dicatat; tidak masuk persentase.";

const KOLOM = [
  { judul: "No", width: 5 },
  { judul: "Nama", width: 30 },
  { judul: "ID staf", width: 20 },
  { judul: "Peran", width: 26 },
  { judul: "KU", width: 22 },
  { judul: "Hadir", width: 9 },
  { judul: "Izin", width: 9 },
  { judul: "Sakit", width: 9 },
  { judul: "Alpa", width: 9 },
  { judul: "Tercatat", width: 10 },
  { judul: "Belum diisi", width: 12 },
  { judul: "Kehadiran", width: 12 },
];
/** Kolom pertama yang berisi angka hitungan (Hadir). */
const ANGKA = 5;

export async function coachRecapXlsx(r: CoachAttendanceRecap, ssbName: string, now: Date): Promise<Uint8Array> {
  const data: Row[] = [
    [{ value: "Rekap kehadiran pelatih dan staf", fontWeight: "bold", fontSize: 14 }],
    [{ value: ssbName }],
    [{ value: lingkup(r) }],
    [{ value: dibuat(now) }],
    [],
    KOLOM.map((k, i) => ({
      value: k.judul,
      fontWeight: "bold" as const,
      backgroundColor: "#dfe7f3",
      align: i >= ANGKA ? ("right" as const) : ("left" as const),
    })),
    ...r.rows.map((x, i) => [
      { value: i + 1, align: "left" as const },
      { value: x.name },
      { value: x.staffNo ?? "-" },
      { value: roleLabel[x.role] ?? x.role },
      { value: daftarKu(x) },
      { value: x.hadir },
      { value: x.izin },
      { value: x.sakit },
      { value: x.alpa },
      { value: x.recorded },
      { value: x.unrecorded },
      x.percent === null ? { value: "-", align: "right" as const } : { value: x.percent / 100, format: "0.0%" },
    ]),
    [],
    [{ value: KETERANGAN }],
  ];
  const blob = await writeXlsxFile(data, { sheet: "Rekap pelatih", columns: KOLOM.map((k) => ({ width: k.width })), orientation: "landscape" }).toBlob();
  return new Uint8Array(await blob.arrayBuffer());
}

const CSS = `
@page { size: A4 landscape; margin: 14mm 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Plus Jakarta Sans", "Segoe UI", "DejaVu Sans", Arial, sans-serif; color: #17265a; font-size: 9.5pt; line-height: 1.4; }
h1 { margin: 0; font-size: 15pt; }
.sub { margin: 2px 0 0; color: #6b7390; }
table { width: 100%; border-collapse: collapse; margin: 12px 0; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { padding: 6px 8px; border: 1px solid #cfd6e6; text-align: left; }
th { background: #f4f6fb; }
.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.kaki { font-size: 8.5pt; color: #6b7390; margin: 4px 0; }
`;

export function coachRecapHtml(r: CoachAttendanceRecap, ssbName: string, now: Date): string {
  const baris = r.rows.map((x, i) => {
    const teks = [String(i + 1), x.name, x.staffNo ?? "-", roleLabel[x.role] ?? x.role, daftarKu(x)];
    const angka = [x.hadir, x.izin, x.sakit, x.alpa, x.recorded, x.unrecorded, x.percent === null ? "-" : `${String(x.percent).replace(".", ",")}%`];
    return `<tr>${teks.map((t) => `<td>${esc(t)}</td>`).join("")}${angka.map((n) => `<td class="n">${n}</td>`).join("")}</tr>`;
  });
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Rekap kehadiran pelatih</title><style>${CSS}</style></head><body>
<h1>Rekap kehadiran pelatih dan staf</h1><p class="sub">${esc(ssbName)}</p><p class="sub">${esc(lingkup(r))}</p>
<table><thead><tr>${KOLOM.map((k, i) => `<th${i >= ANGKA ? ' class="n"' : ""}>${k.judul}</th>`).join("")}</tr></thead>
<tbody>${baris.join("") || `<tr><td colspan="${KOLOM.length}">Tidak ada pelatih atau staf pada pilihan ini.</td></tr>`}</tbody></table>
<p class="kaki">${KETERANGAN}</p><p class="kaki">${esc(dibuat(now))}.</p>
</body></html>`;
}
