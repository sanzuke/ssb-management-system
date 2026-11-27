import { expect, test } from "bun:test";
import { PDFDocument } from "pdf-lib";
import { matchPlayerHtml, mergeMatchPdf, type MatchPlayer } from "./match";

const pdfOf = async (pages: number) => {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage();
  return d.save();
};
const png = { mime: "image/png", bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]) };
const base: MatchPlayer = { fullName: "Ali <b>& Bima", birthPlace: "Bandung", birthDate: "2015-05-05", motherName: "Siti", photoDataUri: null, motherPhotoDataUri: null, kk: null, akta: null };

test("halaman data: semua teks di-escape, dokumen belum ada ditandai, tanpa sumber luar", () => {
  const html = matchPlayerHtml(base, "SSB <X>", new Date("2026-11-27T03:00:00Z"));
  expect(html).toContain("Ali &lt;b&gt;&amp; Bima");
  expect(html).toContain("SSB &lt;X&gt;");
  expect(html).toContain("5 Mei 2015");
  expect(html).toContain("Siti");
  expect(html.match(/Belum diunggah/g)?.length).toBe(2);
  expect(html).not.toContain("<img");
  expect(html.match(/Belum ada/g)?.length).toBe(2); // foto siswa dan foto ibu
  expect(html).not.toMatch(/(src|href)=["']https?:/);
});

test("foto siswa dan foto ibu kandung tampil di tabel data bila ada", () => {
  const html = matchPlayerHtml({ ...base, photoDataUri: "data:image/jpeg;base64,AAAA", motherPhotoDataUri: "data:image/png;base64,BBBB" }, "SSB", new Date());
  expect(html).toContain('<td class="foto" rowspan="4"><span class="pasfoto"><img src="data:image/jpeg;base64,AAAA" alt="Foto Siswa">Siswa</span>');
  expect(html).toContain('<img src="data:image/png;base64,BBBB" alt="Foto Ibu kandung">Ibu kandung');
  expect(html).not.toContain("Belum ada");
});

test("gambar berada di dalam tabel; PDF hanya ditandai karena digabung terpisah; kosong tampil strip", () => {
  const html = matchPlayerHtml({ ...base, birthPlace: null, motherName: null, kk: png, akta: { mime: "application/pdf", bytes: new Uint8Array() } }, "SSB", new Date());
  expect(html).toContain('<img src="data:image/png;base64,');
  expect(html.match(/<img /g)?.length).toBe(1);
  expect(html).toMatch(/<td><img [^>]*><\/td><td>Dokumen berformat PDF/);
  expect(html).not.toContain("break-before");
  expect(html).toContain("<td>-</td>");
});

test("gabung: halaman tiap siswa berurutan, PDF KK lalu akta menyusul setelah siswa itu", async () => {
  const kk = { mime: "application/pdf", bytes: await pdfOf(2) };
  const akta = { mime: "application/pdf", bytes: await pdfOf(3) };
  const players: MatchPlayer[] = [{ ...base, kk, akta }, { ...base, fullName: "Dua" }, { ...base, fullName: "Tiga", akta }];
  // hasil render tiap siswa: 1, 2, dan 1 halaman
  const out = await PDFDocument.load(await mergeMatchPdf([await pdfOf(1), await pdfOf(2), await pdfOf(1)], players));
  expect(out.getPageCount()).toBe(1 + 2 + 3 + 2 + 1 + 3);
});
