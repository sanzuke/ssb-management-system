import { expect, test } from "bun:test";
import { PDFDocument } from "pdf-lib";
import { matchPlayerHtml, mergeMatchPdf, type MatchPlayer } from "./match";

const pdfOf = async (pages: number) => {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage();
  return d.save();
};
const png = { mime: "image/png", bytes: Uint8Array.from([0x89, 0x50, 0x4e, 0x47]) };
const base: MatchPlayer = {
  fullName: "Ali <b>& Bima",
  birthPlace: "Bandung",
  birthDate: "2015-05-05",
  motherName: "Siti",
  photoDataUri: null,
  motherPhotoDataUri: null,
  kk: null,
  akta: null,
  nisn: null,
  ijazah: null,
};

test("halaman data: semua teks di-escape, dokumen belum ada ditandai, tanpa sumber luar", () => {
  const html = matchPlayerHtml(base, "SSB <X>", new Date("2026-11-27T03:00:00Z"));
  expect(html).toContain("Ali &lt;b&gt;&amp; Bima");
  expect(html).toContain("SSB &lt;X&gt;");
  expect(html).toContain("5 Mei 2015");
  expect(html).toContain("Siti");
  expect(html.match(/Belum diunggah/g)?.length).toBe(4);
  expect(html).not.toContain("<img");
  expect(html.match(/Belum ada/g)?.length).toBe(2); // foto siswa dan foto orang tua/wali
  expect(html).not.toMatch(/(src|href)=["']https?:/);
});

test("foto siswa dan foto orang tua/wali tampil di tabel data bila ada", () => {
  const html = matchPlayerHtml({ ...base, photoDataUri: "data:image/jpeg;base64,AAAA", motherPhotoDataUri: "data:image/png;base64,BBBB" }, "SSB", new Date());
  expect(html).toContain('<td class="foto" rowspan="4"><span class="pasfoto"><img src="data:image/jpeg;base64,AAAA" alt="Foto Siswa">Siswa</span>');
  expect(html).toContain('<img src="data:image/png;base64,BBBB" alt="Foto Orang tua/wali">Orang tua/wali');
  expect(html).not.toContain("Belum ada");
});

test("gambar berada di dalam tabel; PDF hanya ditandai karena digabung terpisah; kosong tampil strip", () => {
  const html = matchPlayerHtml(
    { ...base, birthPlace: null, motherName: null, kk: png, ijazah: png, akta: { mime: "application/pdf", bytes: new Uint8Array() } },
    "SSB",
    new Date(),
  );
  expect(html).toContain('<img src="data:image/png;base64,');
  expect(html.match(/<img /g)?.length).toBe(2);
  expect(html).toMatch(/<td><img [^>]*><\/td><td>Dokumen berformat PDF/);
  expect(html).toContain('<table class="dok halaman-dua">'); // NISN dan ijazah di halaman kedua
  expect(html).toContain("<td>-</td>");
});

const pngUkuran = (width: number, height: number) => {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47]);
  const v = new DataView(bytes.buffer);
  v.setUint32(16, width);
  v.setUint32(20, height);
  return { mime: "image/png", bytes };
};
const judul = (html: string) =>
  [...html.matchAll(/<table class="(dok[^"]*)">\n<tr>(.*?)<\/tr>/g)].map((m) => [m[1]!, m[2]!.replaceAll("</th><th>", "|").replace(/<\/?th>/g, "")]);

test("dokumen mendatar mendapat baris selebar halaman; yang lain tetap berpasangan", () => {
  const datar = pngUkuran(1600, 1130);
  const tegak = pngUkuran(900, 1400);
  const html = (docs: Partial<MatchPlayer>) => judul(matchPlayerHtml({ ...base, ...docs }, "SSB", new Date()));
  expect(html({ kk: datar, akta: tegak, nisn: datar, ijazah: tegak })).toEqual([
    ["dok lebar", "Kartu Keluarga (KK)"],
    ["dok", "Akta Kelahiran|Ijazah"],
    ["dok lebar", "NISN"],
  ]);
  expect(html({ kk: datar })).toEqual([
    ["dok lebar", "Kartu Keluarga (KK)"],
    ["dok tanpa-gambar", "Akta Kelahiran|NISN"],
    ["dok tanpa-gambar", "Ijazah"],
  ]);
  expect(html({ kk: tegak, akta: tegak })).toEqual([
    ["dok", "Kartu Keluarga (KK)|Akta Kelahiran"],
    ["dok halaman-dua", "NISN|Ijazah"],
  ]);
});

test("gabung: halaman tiap siswa berurutan, PDF KK, akta, NISN, lalu ijazah menyusul setelah siswa itu", async () => {
  const kk = { mime: "application/pdf", bytes: await pdfOf(2) };
  const akta = { mime: "application/pdf", bytes: await pdfOf(3) };
  const nisn = { mime: "application/pdf", bytes: await pdfOf(4) };
  const ijazah = { mime: "application/pdf", bytes: await pdfOf(5) };
  const players: MatchPlayer[] = [
    { ...base, kk, akta, nisn, ijazah },
    { ...base, fullName: "Dua" },
    { ...base, fullName: "Tiga", akta, ijazah },
  ];
  // hasil render tiap siswa: 1, 2, dan 1 halaman
  const out = await PDFDocument.load(await mergeMatchPdf([await pdfOf(1), await pdfOf(2), await pdfOf(1)], players));
  expect(out.getPageCount()).toBe(1 + 2 + 3 + 4 + 5 + 2 + 1 + 3 + 5);
});
