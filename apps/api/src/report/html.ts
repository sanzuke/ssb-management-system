import { aspectLabel, pitaDari, SCORE_MAX } from "@ssb/shared/aspects";
import type { AssessmentView, DevelopmentPlanItem } from "@ssb/shared";

export type ReportData = {
  ssbName: string;
  /** Logo SSB sebagai data URI; null bila belum diunggah. */
  ssbLogoDataUri: string | null;
  /** Kota dan provinsi SSB, sudah digabung; kosong bila belum diisi. */
  ssbAddress: string | null;
  player: {
    fullName: string;
    /** Foto siswa sebagai data URI (gambar disisipkan agar rapor berdiri sendiri); null bila belum ada. */
    photoDataUri: string | null;
  };
  assessment: AssessmentView;
  /** Penilaian periode sebelumnya yang boleh dilihat pembaca ini; dipakai untuk kolom Sebelumnya dan Perubahan. */
  previous?: AssessmentView;
  attendance: { hadir: number; izin: number; sakit: number; alpa: number; percent: number | null };
  plan: DevelopmentPlanItem[];
  generatedAt: Date;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const koma = (n: number) => String(n).replace(".", ",");
const bulanTahun = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });

/** Kalimat kesimpulan dari selisih rata-rata dua periode. Ambang "pesat" 1,5 poin; di bawah 0,3 dianggap stabil (sama dengan tren di aplikasi). */
export function kesimpulan(nama: string, overall: number | null, previous: number | null): string {
  if (overall === null) return "Belum ada skor untuk disimpulkan.";
  if (previous === null) return `Ini penilaian pertama ${nama}. Nilai ini menjadi titik awal untuk memantau perkembangan berikutnya.`;
  const d = Math.round((overall - previous) * 10) / 10;
  if (d >= 1.5) return `${nama} berkembang pesat. Pertahankan semangatnya!`;
  if (d >= 0.3) return `${nama} menunjukkan peningkatan. Terus tingkatkan latihannya!`;
  if (d > -0.3) return `${nama} stabil di level yang sama. Tantang diri dengan target baru.`;
  return `${nama} mengalami penurunan. Perlu perhatian dan latihan tambahan.`;
}

function perubahan(now: number, before: number | undefined): string {
  if (before === undefined) return `<span class="chip baru">Baru</span>`;
  const d = now - before;
  if (d > 0) return `<span class="chip naik">Naik ${d}</span>`;
  if (d < 0) return `<span class="chip turun">Turun ${-d}</span>`;
  return `<span class="chip tetap">Tetap</span>`;
}

const CSS = `
@page { size: A4; margin: 14mm 15mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Plus Jakarta Sans", "Segoe UI", "DejaVu Sans", Arial, sans-serif; color: #17265a; font-size: 10pt; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.kop { display: flex; align-items: center; gap: 14px; }
.kop .logo { width: 20mm; height: 20mm; object-fit: contain; flex: none; }
.kop .nama { flex: 1; text-align: center; }
.kop.ada-logo .nama { padding-right: 20mm; }
.kop h1 { margin: 0; font-size: 17pt; letter-spacing: .06em; text-transform: uppercase; }
.kop p { margin: 2px 0 0; color: #6b7390; font-size: 9.5pt; }
.garis { border: 0; border-top: 2px solid #17265a; border-bottom: 1px solid #17265a; height: 4px; margin: 10px 0 14px; }
.judul { text-align: center; margin: 0; font-size: 12.5pt; letter-spacing: .14em; text-transform: uppercase; }
.periode { text-align: center; color: #6b7390; margin: 4px 0 14px; font-size: 9.5pt; }
.pemain { display: flex; gap: 16px; align-items: center; margin-bottom: 14px; }
.foto { width: 22mm; height: 26mm; border-radius: 6px; background: #dfe6f7; overflow: hidden; flex: none; display: flex; align-items: center; justify-content: center; font-size: 22pt; font-weight: 700; color: #6b7390; }
.foto img { width: 100%; height: 100%; object-fit: cover; display: block; }
.pemain dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 3px 14px; }
.pemain dt { color: #6b7390; }
.pemain dd { margin: 0; font-weight: 700; }
.ringkas { display: flex; border: 1px solid #cfd6e6; border-radius: 10px; padding: 12px 16px; margin-bottom: 14px; break-inside: avoid; }
.angka { text-align: center; padding-right: 18px; border-right: 1px solid #cfd6e6; min-width: 30mm; flex: none; }
.angka b { display: block; font-size: 26pt; line-height: 1.1; }
.angka span { color: #6b7390; font-size: 8.5pt; }
.simpulan { padding-left: 18px; }
.simpulan p { margin: 0; }
.simpulan .arah { color: #6b7390; font-size: 9pt; margin-top: 3px; }
.simpulan .arah b { color: #17265a; }
.simpulan .arah b.kini { color: #1f8a4c; }
table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
thead { display: table-header-group; }
th { background: #17265a; color: #fff; font-size: 8.5pt; padding: 6px 8px; text-align: center; }
th:first-child, td:first-child { text-align: left; }
td { border: 1px solid #cfd6e6; padding: 6px 8px; text-align: center; }
tr { break-inside: avoid; }
td.sekarang { font-weight: 700; }
tr.kelompok td { background: #e6eaf5; font-weight: 700; text-align: left; }
.chip { display: inline-block; padding: 1px 8px; border-radius: 4px; font-size: 8.5pt; font-weight: 600; }
.chip.naik { background: #dff3e6; color: #1f8a4c; }
.chip.turun { background: #fbe1e1; color: #b3261e; }
.chip.tetap, .chip.baru { background: #e9ecf3; color: #6b7390; }
h2 { font-size: 12pt; margin: 14px 0 6px; break-after: avoid; }
.catatan { margin: 0; color: #4a5272; white-space: pre-wrap; break-inside: avoid; }
.hadir { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; text-align: center; }
.hadir div { border: 1px solid #cfd6e6; border-radius: 8px; padding: 6px 4px; }
.hadir b { display: block; font-size: 14pt; }
.hadir span { font-size: 8.5pt; color: #6b7390; }
.rencana { break-inside: avoid; margin: 0 0 6px; padding: 6px 0; border-bottom: 1px solid #e3e7f2; }
.rencana b { display: block; }
.rencana small { color: #6b7390; }
.rencana p { margin: 2px 0 0; white-space: pre-wrap; }
.kosong { color: #6b7390; margin: 4px 0; }
footer { margin-top: 18px; padding-top: 6px; border-top: 1px solid #cfd6e6; text-align: right; font-size: 8.5pt; color: #6b7390; }
`;

/** HTML rapor satu siswa untuk satu periode, dipakai untuk pratinjau dan sumber PDF. Semua teks dari data di-escape; tanpa skrip dan tanpa sumber luar. */
export function reportHtml(d: ReportData): string {
  const a = d.assessment;
  const prev = d.previous;
  const nama = d.player.fullName;
  const depan = nama.trim().split(/\s+/)[0] ?? nama;
  const before = new Map((prev?.scores ?? []).map((s) => [s.indicatorId, s.score]));

  const rows = a.aspects
    .map((x) => {
      const items = a.scores
        .filter((s) => s.aspect === x.aspect)
        .map((s) => {
          const b = before.get(s.indicatorId);
          return `<tr><td>${esc(s.name)}</td><td>${b ?? "-"}</td><td class="sekarang">${s.score}</td><td>${perubahan(s.score, b)}</td><td>${pitaDari(s.score).kata}</td></tr>`;
        })
        .join("");
      return `<tr class="kelompok"><td colspan="5">${esc(aspectLabel[x.aspect])}</td></tr>${items}`;
    })
    .join("");
  const tabel = rows
    ? `<table><thead><tr><th>Aspek</th><th>Sebelumnya</th><th>Sekarang</th><th>Perubahan</th><th>Predikat</th></tr></thead><tbody>${rows}</tbody></table>`
    : `<p class="kosong">Belum ada skor.</p>`;

  const att = d.attendance;
  const attendance =
    att.percent === null
      ? `<p class="kosong">Belum ada absensi tercatat pada periode ini.</p>`
      : `<div class="hadir"><div><b>${koma(att.percent)}%</b><span>hadir</span></div><div><b>${att.hadir}</b><span>hadir (kali)</span></div><div><b>${att.izin}</b><span>izin</span></div><div><b>${att.sakit}</b><span>sakit</span></div><div><b>${att.alpa}</b><span>alpa</span></div></div>`;
  const plan = d.plan.length
    ? d.plan
        .map(
          (x) =>
            `<div class="rencana"><b>${esc(x.area)}</b>${x.aspect ? `<small>${esc(aspectLabel[x.aspect])}</small>` : ""}${x.target ? `<p>Target: ${esc(x.target)}</p>` : ""}${x.note ? `<p>${esc(x.note)}</p>` : ""}</div>`,
        )
        .join("")
    : `<p class="kosong">Belum ada rencana pengembangan.</p>`;

  const overall = a.overall;
  const prevOverall = prev?.overall ?? null;
  const arah =
    overall !== null && prev && prevOverall !== null
      ? `<p class="arah">${esc(prev.period.name)} <b>${koma(prevOverall)}</b> → ${esc(a.period.name)} <b class="kini">${koma(overall)}</b></p>`
      : "";
  const foto = d.player.photoDataUri
    ? `<img src="${esc(d.player.photoDataUri)}" alt="Foto ${esc(nama)}">`
    : esc((nama.trim()[0] ?? "?").toUpperCase());

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Rapor ${esc(nama)} - ${esc(a.period.name)}</title><style>${CSS}</style></head><body>
<div class="kop${d.ssbLogoDataUri ? " ada-logo" : ""}">${d.ssbLogoDataUri ? `<img class="logo" src="${esc(d.ssbLogoDataUri)}" alt="Logo ${esc(d.ssbName)}">` : ""}<div class="nama"><h1>${esc(d.ssbName)}</h1>${d.ssbAddress ? `<p>${esc(d.ssbAddress)}</p>` : ""}</div></div>
<hr class="garis">
<h2 class="judul">Rapor perkembangan pemain</h2>
<p class="periode">Periode ${esc(bulanTahun(a.period.startDate))} – ${esc(bulanTahun(a.period.endDate))} (${esc(a.period.name)})</p>
<div class="pemain"><div class="foto">${foto}</div><dl>
<dt>Nama pemain :</dt><dd>${esc(nama)}</dd>
<dt>Kelompok :</dt><dd>${esc(a.ageGroup.name)}</dd>
<dt>Cabang olahraga :</dt><dd>Sepak bola</dd>
</dl></div>
<div class="ringkas">
<div class="angka"><b>${overall === null ? "-" : koma(overall)}</b><span>Rata-rata${overall === null ? "" : ` · ${pitaDari(overall).kata}`}</span></div>
<div class="simpulan"><p><b>Kesimpulan.</b> ${esc(kesimpulan(depan, overall, prevOverall))}</p>${arah}</div>
</div>
${tabel}
<h2>Kehadiran latihan</h2>
${attendance}
<h2>Rencana pengembangan</h2>
${plan}
<h2>Catatan pelatih</h2>
${a.note ? `<p class="catatan">${esc(a.note)}</p>` : `<p class="kosong">Tidak ada catatan.</p>`}${a.assessor ? `<p class="kosong">Dinilai oleh ${esc(a.assessor)}.</p>` : ""}
<footer>Skala skor 1 sampai ${SCORE_MAX}. Dibuat ${esc(d.generatedAt.toLocaleString("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Jakarta" }))} WIB.</footer>
</body></html>`;
}
