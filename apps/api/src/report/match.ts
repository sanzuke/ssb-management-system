import { PDFDocument } from "pdf-lib";
import { imageSize } from "./image-size";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const tanggal = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Berkas siswa untuk lampiran: gambar disisipkan ke halaman, PDF digabung setelah halaman data. */
export type MatchDocument = { mime: string; bytes: Uint8Array } | null;
export type MatchPlayer = {
  fullName: string;
  birthPlace: string | null;
  birthDate: string;
  motherName: string | null;
  /** Foto siswa sebagai data URI; null bila belum ada. */
  photoDataUri: string | null;
  /** Foto orang tua/wali sebagai data URI; null bila belum ada. */
  motherPhotoDataUri: string | null;
  kk: MatchDocument;
  akta: MatchDocument;
  nisn: MatchDocument;
  ijazah: MatchDocument;
};

const CSS = `
@page { size: A4; margin: 16mm 15mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Plus Jakarta Sans", "Segoe UI", "DejaVu Sans", Arial, sans-serif; color: #17265a; font-size: 11pt; line-height: 1.45; }
h1 { margin: 0; font-size: 15pt; letter-spacing: .08em; text-transform: uppercase; text-align: center; }
.garis { border: 0; border-top: 2px solid #17265a; margin: 8px 0 18px; }
.ssb { text-align: center; color: #6b7390; margin: 4px 0 0; }
table.data { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
table.data td.foto { width: 74mm; padding: 6px; text-align: center; vertical-align: middle; background: #f4f6fb; }
.pasfoto { display: inline-block; width: 31mm; margin: 0 2mm; vertical-align: top; font-weight: 400; font-size: 8.5pt; color: #6b7390; }
.pasfoto img { display: block; width: 31mm; height: 41mm; object-fit: cover; object-position: center top; border-radius: 4px; margin-bottom: 2px; }
.pasfoto .tanpa { display: flex; align-items: center; justify-content: center; width: 31mm; height: 41mm; border: 1px dashed #cfd6e6; border-radius: 4px; margin-bottom: 2px; }
table.data th { width: 38%; text-align: left; font-weight: 600; color: #6b7390; padding: 9px 10px; border: 1px solid #cfd6e6; background: #f4f6fb; }
table.data td { padding: 9px 10px; border: 1px solid #cfd6e6; font-weight: 700; }
h2 { font-size: 11pt; margin: 14px 0 6px; }
table.dok { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 10px; }
table.dok th { padding: 8px 10px; border: 1px solid #cfd6e6; background: #f4f6fb; color: #6b7390; font-weight: 600; text-align: left; }
table.dok td { padding: 8px; border: 1px solid #cfd6e6; text-align: center; vertical-align: middle; height: 120mm; }
table.dok img { max-width: 100%; max-height: 112mm; object-fit: contain; }
table.dok.halaman-dua { break-before: page; margin-top: 0; }
/* Ada dokumen mendatar: tinggi baris diatur agar dua baris muat di halaman kedua. */
.campur table.dok { break-inside: avoid; }
.campur table.dok td { height: 112mm; }
.campur table.dok img { max-height: 104mm; }
.campur table.dok.lebar td, .campur table.dok.tanpa-gambar td { height: auto; }
.campur table.dok.lebar img { display: block; margin: 0 auto; max-height: 100mm; }
.campur table.dok.lebar:first-child img { max-height: 112mm; }
.kosong { color: #b3372a; }
.kaki { margin-top: 20px; font-size: 8.5pt; color: #6b7390; }
`;

const isImage = (d: MatchDocument): d is { mime: string; bytes: Uint8Array } => d !== null && d.mime.startsWith("image/");
const isPdf = (d: MatchDocument): d is { mime: string; bytes: Uint8Array } => d !== null && d.mime === "application/pdf";

/** Isi sel dokumen: gambar langsung di dalam tabel; PDF tidak bisa ditanam di sel, jadi ditandai dan digabung pada halaman berikutnya. */
const cell = (title: string, d: MatchDocument) =>
  isImage(d)
    ? `<img src="data:${d.mime};base64,${Buffer.from(d.bytes).toString("base64")}" alt="${esc(title)}">`
    : d === null
      ? `<span class="kosong">Belum diunggah</span>`
      : "Dokumen berformat PDF, terlampir pada halaman berikutnya";

const isLandscape = (d: MatchDocument) => {
  const size = isImage(d) ? imageSize(d.bytes) : null;
  return size !== null && size.width > size.height * 1.1;
};

/**
 * Tabel dokumen. Tanpa gambar mendatar: KK dan akta di halaman pertama, NISN dan ijazah di halaman kedua.
 * Gambar mendatar mendapat baris sendiri selebar halaman; dokumen lain tetap berpasangan sesuai urutan.
 */
function documentTables(p: MatchPlayer): string {
  const docs = [
    { head: "Kartu Keluarga (KK)", title: "Kartu Keluarga", doc: p.kk },
    { head: "Akta Kelahiran", title: "Akta Kelahiran", doc: p.akta },
    { head: "NISN", title: "NISN", doc: p.nisn },
    { head: "Ijazah", title: "Ijazah", doc: p.ijazah },
  ];
  const table = (row: typeof docs, cls = "") =>
    `<table class="dok${cls}">
<tr>${row.map((d) => `<th>${d.head}</th>`).join("")}</tr>
<tr>${row.map((d) => `<td>${cell(d.title, d.doc)}</td>`).join("")}</tr>
</table>`;
  if (!docs.some((d) => isLandscape(d.doc))) return `${table(docs.slice(0, 2))}\n${table(docs.slice(2), " halaman-dua")}`;

  const rows: (typeof docs)[] = [];
  let open: typeof docs | null = null; // baris yang masih menunggu pasangan
  for (const d of docs) {
    if (isLandscape(d.doc)) rows.push([d]);
    else if (open) {
      open.push(d);
      open = null;
    } else {
      open = [d];
      rows.push(open);
    }
  }
  const cls = (row: typeof docs) => (isLandscape(row[0]!.doc) ? " lebar" : row.some((d) => isImage(d.doc)) ? "" : " tanpa-gambar");
  return `<div class="campur">${rows.map((row) => table(row, cls(row))).join("\n")}</div>`;
}

/** Pas foto kecil dengan keterangan; kotak putus-putus bila belum ada fotonya. */
const pas = (uri: string | null, label: string) =>
  `<span class="pasfoto">${uri ? `<img src="${esc(uri)}" alt="Foto ${esc(label)}">` : `<span class="tanpa">Belum ada</span>`}${esc(label)}</span>`;

/** Halaman data siswa; KK, akta, NISN, dan ijazah berupa gambar berada di dalam tabel. Berkas PDF digabung terpisah oleh [mergeMatchPdf]. */
export function matchPlayerHtml(p: MatchPlayer, ssbName: string, generatedAt: Date): string {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(p.fullName)}</title><style>${CSS}</style></head><body>
<h1>Data siswa untuk pertandingan</h1><p class="ssb">${esc(ssbName)}</p><hr class="garis">
<table class="data">
<tr><th>Nama</th><td>${esc(p.fullName)}</td><td class="foto" rowspan="4">${pas(p.photoDataUri, "Siswa")}${pas(p.motherPhotoDataUri, "Orang tua/wali")}</td></tr>
<tr><th>Tempat lahir</th><td>${p.birthPlace ? esc(p.birthPlace) : "-"}</td></tr>
<tr><th>Tanggal lahir</th><td>${esc(tanggal(p.birthDate))}</td></tr>
<tr><th>Nama orang tua/wali</th><td>${p.motherName ? esc(p.motherName) : "-"}</td></tr>
</table>
${documentTables(p)}
<p class="kaki">Dibuat ${esc(generatedAt.toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" }))} WIB.</p>
</body></html>`;
}

/** Gabungkan hasil render tiap siswa; berkas PDF siswa (KK, akta, NISN, lalu ijazah) ditempel setelah halaman siswa itu. */
export async function mergeMatchPdf(rendered: Uint8Array[], players: MatchPlayer[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (let i = 0; i < players.length; i++) {
    const parts = [rendered[i]!, ...[players[i]!.kk, players[i]!.akta, players[i]!.nisn, players[i]!.ijazah].filter(isPdf).map((d) => d.bytes)];
    for (const bytes of parts) {
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      for (const page of await out.copyPages(src, src.getPageIndices())) out.addPage(page);
    }
  }
  return out.save();
}
