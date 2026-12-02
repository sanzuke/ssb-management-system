import { expect, test } from "bun:test";
import type { AssessmentView } from "@ssb/shared";
import { kesimpulan, reportHtml } from "./html";

const mk = (over: Partial<AssessmentView> = {}): AssessmentView => ({
  id: "a",
  period: { id: "p", name: "Semester <1>", startDate: "2026-08-01", endDate: "2026-10-31" },
  ageGroup: { id: "k", name: "KU-10" },
  assessedOn: "2026-03-01",
  note: '<script>alert("x")</script>',
  assessor: "Pak <Budi>",
  publishedAt: null,
  scores: [
    { indicatorId: "1", aspect: "technical", name: "Kontrol <bola>", score: 8 },
    { indicatorId: "2", aspect: "technical", name: "Passing", score: 7 },
    { indicatorId: "3", aspect: "physical", name: "Kelincahan", score: 6 },
  ],
  aspects: [
    { aspect: "technical", average: 7.5 },
    { aspect: "physical", average: 6 },
  ],
  overall: 7.3,
  ...over,
});
const lalu = mk({
  period: { id: "q", name: "Lalu", startDate: "2026-05-01", endDate: "2026-07-31" },
  scores: [
    { indicatorId: "1", aspect: "technical", name: "Kontrol <bola>", score: 6 },
    { indicatorId: "3", aspect: "physical", name: "Kelincahan", score: 6 },
    { indicatorId: "3x", aspect: "physical", name: "Lain", score: 4 },
  ],
  overall: 5.5,
});
const data = (a: AssessmentView, previous?: AssessmentView) => ({
  ssbName: "SSB <Garuda>",
  ssbLogoDataUri: null,
  ssbAddress: "Bandung, Jawa Barat",
  player: { fullName: "Ali & Bima", photoDataUri: null },
  assessment: a,
  previous,
  attendance: { hadir: 8, izin: 1, sakit: 0, alpa: 1, percent: 80 },
  plan: [{ id: "x", aspect: "mental" as const, area: "Tenang <di> depan gawang", target: "Gol dari 3 peluang", note: null }],
  generatedAt: new Date("2026-10-17T10:00:00Z"),
});

test("grafik radar memetakan aspek yang dinilai tanpa menganggap aspek kosong bernilai nol", () => {
  const partial = reportHtml(data(mk()));
  expect(partial).toContain('<figure class="radar"><svg');
  expect(partial).toContain('role="img" aria-label="Grafik radar enam aspek, Semester &lt;1&gt;"');
  expect(partial).toContain('class="radar-segment"');
  expect(partial).not.toContain('<polygon class="radar-area"');

  const complete = mk({
    aspects: [
      { aspect: "technical", average: 8 },
      { aspect: "physical", average: 7 },
      { aspect: "tactical", average: 6 },
      { aspect: "mental", average: 8 },
      { aspect: "movement", average: 7 },
      { aspect: "game_intelligence", average: 9 },
    ],
  });
  expect(reportHtml(data(complete))).toContain('<polygon class="radar-area"');
  expect(reportHtml(data(mk({ aspects: [] })))).not.toContain('<figure class="radar">');
});

test("semua teks dari data di-escape; tidak ada skrip atau sumber luar", () => {
  const html = reportHtml(data(mk(), lalu));
  expect(html).not.toContain("<script");
  expect(html).not.toContain("<Budi>");
  expect(html).not.toContain("<Garuda>");
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("Ali &amp; Bima");
  expect(html).not.toMatch(/(src|href)=["']https?:/);
  expect(html).toContain("7,3");
  expect(html).toContain("80%");
  expect(html).toContain("Tenang &lt;di&gt; depan gawang");
  expect(html).not.toContain("<di>");
});

test("tabel: sebelumnya, perubahan, dan predikat per indikator", () => {
  const html = reportHtml(data(mk(), lalu));
  expect(html).toContain("<td>Kontrol &lt;bola&gt;</td><td>6</td><td class=\"sekarang\">8</td><td><span class=\"chip naik\">Naik 2</span></td><td>Baik</td>");
  expect(html).toContain('<span class="chip baru">Baru</span>'); // Passing belum ada di periode lalu
  expect(html).toContain('<span class="chip tetap">Tetap</span>');
  expect(html).toContain("<td>Cukup</td>"); // 6
  expect(html).toContain("Lalu <b>5,5</b> → Semester &lt;1&gt; <b class=\"kini\">7,3</b>");
});

test("tanpa periode sebelumnya: kolom kosong dan tanpa panah; foto dipakai bila ada", () => {
  const html = reportHtml({ ...data(mk()), player: { fullName: "Ali", photoDataUri: "data:image/png;base64,AAAA" } });
  expect(html).not.toContain("→");
  expect(html).toContain('<img src="data:image/png;base64,AAAA"');
  expect(html).toContain("penilaian pertama");
});

test("logo SSB tampil di kop bila ada", () => {
  expect(reportHtml(data(mk()))).not.toContain('class="logo"');
  const html = reportHtml({ ...data(mk()), ssbLogoDataUri: "data:image/png;base64,BBBB" });
  expect(html).toContain('<img class="logo" src="data:image/png;base64,BBBB"');
});

test("kesimpulan mengikuti selisih rata-rata", () => {
  expect(kesimpulan("Nadila", 7.3, 5.5)).toBe("Nadila berkembang pesat. Pertahankan semangatnya!");
  expect(kesimpulan("A", 7, 6.5)).toContain("peningkatan");
  expect(kesimpulan("A", 7, 7.2)).toContain("stabil");
  expect(kesimpulan("A", 5, 7)).toContain("penurunan");
  expect(kesimpulan("A", null, null)).toContain("Belum ada skor");
});

test("tanpa absensi: pesan kosong, bukan 0%", () => {
  const d = data(mk());
  const html = reportHtml({ ...d, attendance: { hadir: 0, izin: 0, sakit: 0, alpa: 0, percent: null } });
  expect(html).toContain("Belum ada absensi tercatat");
  expect(html).not.toContain(`class="hadir"`);
});
