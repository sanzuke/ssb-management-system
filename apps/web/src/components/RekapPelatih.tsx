import { createResource, createSignal, For, Show } from "solid-js";
import type { AgeGroup, CoachAttendanceRecap, Period } from "@ssb/shared";
import { api, roleLabel } from "~/lib/api";
import { koma, TARGET, tingkat } from "~/lib/kehadiran";
import { inisial } from "~/lib/pemain";
import { hariIni } from "~/lib/waktu";

/** Rekap kehadiran pelatih dan staf seluruh SSB (izin coach_attendance.recap), dengan unduhan Excel dan PDF. */
export default function RekapPelatih(props: { periods: Period[]; groups: AgeGroup[]; periodeAwal: string }) {
  const [period, setPeriod] = createSignal(props.periodeAwal);
  const [ku, setKu] = createSignal("");
  const [mengunduh, setMengunduh] = createSignal<"xlsx" | "pdf" | null>(null);
  const [galatUnduh, setGalatUnduh] = createSignal("");

  const kueri = () => {
    const s = new URLSearchParams();
    if (period()) s.set("periodId", period());
    if (ku()) s.set("ageGroupId", ku());
    return s;
  };
  const [data] = createResource(
    () => `/coach-attendance/summary?${kueri()}`,
    (path) => api<CoachAttendanceRecap>(path),
  );
  const rekap = () => (data.error ? undefined : data());
  const total = () => {
    const r = rekap()?.rows ?? [];
    const jumlah = (f: (x: (typeof r)[number]) => number) => r.reduce((n, x) => n + f(x), 0);
    const hadir = jumlah((x) => x.hadir);
    const tercatat = jumlah((x) => x.recorded);
    return {
      hadir,
      tercatat,
      persen: tercatat ? Math.round((hadir / tercatat) * 1000) / 10 : null,
      izinSakit: jumlah((x) => x.izin + x.sakit),
      alpa: jumlah((x) => x.alpa),
      belum: jumlah((x) => x.unrecorded),
    };
  };

  const unduh = async (format: "xlsx" | "pdf") => {
    setGalatUnduh("");
    setMengunduh(format);
    try {
      const s = kueri();
      s.set("format", format);
      const res = await fetch(`/api/coach-attendance/summary/export?${s}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? "Berkas belum bisa dibuat. Coba lagi.");
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `rekap-kehadiran-pelatih-${hariIni()}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setGalatUnduh(e instanceof Error ? e.message : "Tidak bisa terhubung ke server. Coba lagi.");
    } finally {
      setMengunduh(null);
    }
  };

  return (
    <>
      <section class="bilah-filter bilah-rekap" aria-label="Filter rekap pelatih">
        <select aria-label="Periode" value={period()} onChange={(e) => setPeriod(e.currentTarget.value)}>
          <option value="">Semua periode</option>
          <For each={props.periods}>
            {(p) => (
              <option value={p.id} selected={period() === p.id}>
                {p.name}
              </option>
            )}
          </For>
        </select>
        <select aria-label="Kelompok umur" value={ku()} onChange={(e) => setKu(e.currentTarget.value)}>
          <option value="">Semua KU</option>
          <For each={props.groups}>{(g) => <option value={g.id}>{g.name}</option>}</For>
        </select>
        <div class="aksi-kepala">
          <button type="button" class="tombol" disabled={!rekap()?.rows.length || mengunduh() !== null} onClick={() => unduh("xlsx")}>
            {mengunduh() === "xlsx" ? "Menyiapkan…" : "Unduh Excel"}
          </button>
          <button type="button" class="tombol" disabled={!rekap()?.rows.length || mengunduh() !== null} onClick={() => unduh("pdf")}>
            {mengunduh() === "pdf" ? "Menyiapkan…" : "Unduh PDF"}
          </button>
        </div>
      </section>
      <Show when={galatUnduh()}>
        <div class="peringatan" role="alert">
          {galatUnduh()}
        </div>
      </Show>
      <Show when={data.error}>
        <div class="peringatan" role="alert">
          Rekap pelatih tidak bisa dimuat. Muat ulang halaman.
        </div>
      </Show>
      <Show when={rekap()}>
        {(d) => (
          <>
            <section class="statistik" aria-label="Ringkasan kehadiran pelatih">
              <div class="ubin" classList={{ perhatian: total().persen !== null && total().persen! < TARGET }}>
                <span class="label-ubin">Rata-rata kehadiran</span>
                <span class="angka-ubin">{total().persen === null ? "–" : `${koma(total().persen!)}%`}</span>
                <span class="petunjuk">{d().sessionsHeld} sesi punya absensi pelatih</span>
              </div>
              <div class="ubin">
                <span class="label-ubin">Hadir</span>
                <span class="angka-ubin">{total().hadir}</span>
                <span class="petunjuk">dari {total().tercatat} catatan absensi</span>
              </div>
              <div class="ubin">
                <span class="label-ubin">Izin dan sakit</span>
                <span class="angka-ubin">{total().izinSakit}</span>
                <span class="petunjuk">{total().alpa} alpa tanpa keterangan</span>
              </div>
              <div class="ubin" classList={{ perhatian: total().belum > 0 }}>
                <span class="label-ubin">Belum diisi</span>
                <span class="angka-ubin">{total().belum}</span>
                <span class="petunjuk">Sesi sudah lewat, absensi staf kosong</span>
              </div>
            </section>
            <Show when={d().rows.length > 0} fallback={<p class="kosong">Belum ada pelatih atau staf yang ditugaskan pada pilihan ini.</p>}>
              <p class="petunjuk">Persentase = hadir dibagi sesi yang tercatat. Sesi yang belum diisi tidak masuk persentase.</p>
              <div class="tabel-bungkus">
                <table class="tabel-pemain tabel-hadir">
                  <thead>
                    <tr>
                      <th>Pelatih dan staf</th>
                      <th>KU</th>
                      <th>Rincian sesi</th>
                      <th>Belum diisi</th>
                      <th class="lebar-batang">Kehadiran</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={d().rows}>
                      {(r) => (
                        <tr>
                          <td class="sel-profil">
                            <span class="profil-baris">
                              <span class="ortu-foto kecil" aria-hidden="true">
                                {inisial(r.name)}
                              </span>
                              <span class="ortu-teks">
                                <strong>{r.name}</strong>
                                <span class="petunjuk">
                                  {r.staffNo ? `${r.staffNo} • ` : ""}
                                  {roleLabel[r.role]}
                                </span>
                              </span>
                            </span>
                          </td>
                          <td data-label="KU">{r.ageGroups.map((g) => g.name).join(", ") || "–"}</td>
                          <td data-label="Rincian">
                            <Show when={r.recorded} fallback={<span class="petunjuk">Belum ada catatan</span>}>
                              <span
                                class="hisa"
                                role="img"
                                aria-label={`${r.hadir} hadir, ${r.izin} izin, ${r.sakit} sakit, ${r.alpa} alpa dari ${r.recorded} sesi`}
                              >
                                <span data-v="hadir" title="Hadir">
                                  H {r.hadir}
                                </span>
                                <span data-v="izin" title="Izin">
                                  I {r.izin}
                                </span>
                                <span data-v="sakit" title="Sakit">
                                  S {r.sakit}
                                </span>
                                <span data-v="alpa" title="Alpa">
                                  A {r.alpa}
                                </span>
                                <span class="petunjuk">dari {r.recorded} sesi</span>
                              </span>
                            </Show>
                          </td>
                          <td data-label="Belum diisi">{r.unrecorded} sesi belum diisi</td>
                          <td class="lebar-batang" data-label="Kehadiran">
                            <div class="persen-batang" data-t={tingkat(r.percent)}>
                              <span class="persen-angka" role="img" aria-label={r.percent === null ? "Belum ada catatan" : `${r.percent} persen hadir`}>
                                {r.percent === null ? "–" : `${koma(r.percent)}%`}
                              </span>
                              <Show when={r.percent !== null}>
                                <span class="batang" aria-hidden="true">
                                  <span style={{ width: `${r.percent}%` }} />
                                </span>
                              </Show>
                            </div>
                          </td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
            </Show>
          </>
        )}
      </Show>
    </>
  );
}
