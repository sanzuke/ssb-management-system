import { PDFDocument } from "pdf-lib";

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
  kk: MatchDocument;
  akta: MatchDocument;
};

const CSS = `
@page { size: A4; margin: 16mm 15mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Plus Jakarta Sans", "Segoe UI", "DejaVu Sans", Arial, sans-serif; color: #17265a; font-size: 11pt; line-height: 1.45; }
h1 { margin: 0; font-size: 15pt; letter-spacing: .08em; text-transform: uppercase; text-align: center; }
.garis { border: 0; border-top: 2px solid #17265a; margin: 8px 0 18px; }
.ssb { text-align: center; color: #6b7390; margin: 4px 0 0; }
table.data { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
table.data th { width: 38%; text-align: left; font-weight: 600; color: #6b7390; padding: 9px 10px; border: 1px solid #cfd6e6; background: #f4f6fb; }
table.data td { padding: 9px 10px; border: 1px solid #cfd6e6; font-weight: 700; }
h2 { font-size: 11pt; margin: 14px 0 6px; }
ul.lampiran { margin: 0; padding-left: 18px; }
.kosong { color: #b3372a; }
.hal { break-before: page; text-align: center; }
.hal h2 { text-align: left; margin-top: 0; }
.hal img { max-width: 100%; max-height: 235mm; object-fit: contain; border: 1px solid #cfd6e6; }
.kaki { margin-top: 20px; font-size: 8.5pt; color: #6b7390; }
`;

const isImage = (d: MatchDocument): d is { mime: string; bytes: Uint8Array } => d !== null && d.mime.startsWith("image/");
const isPdf = (d: MatchDocument): d is { mime: string; bytes: Uint8Array } => d !== null && d.mime === "application/pdf";

const state = (d: MatchDocument) => (d === null ? `<span class="kosong">Belum diunggah</span>` : isPdf(d) ? "Terlampir (PDF, pada halaman berikutnya)" : "Terlampir (gambar, pada halaman berikutnya)");

/** Halaman data satu siswa, disusul satu halaman per berkas gambar. Berkas PDF digabung terpisah oleh [mergeMatchPdf]. */
export function matchPlayerHtml(p: MatchPlayer, ssbName: string, generatedAt: Date): string {
  const img = (title: string, d: MatchDocument) =>
    isImage(d) ? `<div class="hal"><h2>${esc(title)} - ${esc(p.fullName)}</h2><img src="data:${d.mime};base64,${Buffer.from(d.bytes).toString("base64")}" alt="${esc(title)}"></div>` : "";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${esc(p.fullName)}</title><style>${CSS}</style></head><body>
<h1>Data siswa untuk pertandingan</h1><p class="ssb">${esc(ssbName)}</p><hr class="garis">
<table class="data">
<tr><th>Nama</th><td>${esc(p.fullName)}</td></tr>
<tr><th>Tempat lahir</th><td>${p.birthPlace ? esc(p.birthPlace) : "-"}</td></tr>
<tr><th>Tanggal lahir</th><td>${esc(tanggal(p.birthDate))}</td></tr>
<tr><th>Nama ibu kandung</th><td>${p.motherName ? esc(p.motherName) : "-"}</td></tr>
</table>
<h2>Dokumen</h2>
<ul class="lampiran"><li>Kartu Keluarga (KK): ${state(p.kk)}</li><li>Akta Kelahiran: ${state(p.akta)}</li></ul>
<p class="kaki">Dibuat ${esc(generatedAt.toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" }))} WIB.</p>
${img("Kartu Keluarga", p.kk)}${img("Akta Kelahiran", p.akta)}
</body></html>`;
}

/** Gabungkan hasil render tiap siswa; berkas PDF siswa (KK lalu akta) ditempel setelah halaman siswa itu. */
export async function mergeMatchPdf(rendered: Uint8Array[], players: MatchPlayer[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (let i = 0; i < players.length; i++) {
    const parts = [rendered[i]!, ...[players[i]!.kk, players[i]!.akta].filter(isPdf).map((d) => d.bytes)];
    for (const bytes of parts) {
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      for (const page of await out.copyPages(src, src.getPageIndices())) out.addPage(page);
    }
  }
  return out.save();
}
