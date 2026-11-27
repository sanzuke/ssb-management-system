import { A, useNavigate } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import { createMemo, createResource, createSignal, For, onMount, Show } from "solid-js";
import Ikon from "~/components/Ikon";
import Memuat from "~/components/Memuat";
import { api, getMe, type Me } from "~/lib/api";
import { posisiLabel } from "~/lib/pemain";
import type { TalentCard, TalentList } from "@ssb/shared";

const koma = (n: number) => String(n).replace(".", ",");
const inisial = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0]!.toUpperCase())
    .join("");
type Urutan = "rating" | "nama" | "muda" | "tua";

/** Daftar talenta muda: siswa yang disetujui orang tua dan diterbitkan admin. Untuk pemandu bakat dan admin. */
export default function Talenta() {
  const nav = useNavigate();
  const [me, setMe] = createSignal<Me | null>(null);
  const [q, setQ] = createSignal("");
  const [posisi, setPosisi] = createSignal("");
  const [ku, setKu] = createSignal("");
  const [urut, setUrut] = createSignal<Urutan>("rating");

  onMount(async () => {
    const m = await getMe().catch(() => null);
    if (!m) return nav("/masuk", { replace: true });
    if (!m.active) return nav("/pilih-ssb", { replace: true });
    if (!["scout", "admin_ssb"].includes(m.active.role)) return nav("/", { replace: true });
    setMe(m);
  });

  const [data] = createResource(
    () => (me() ? true : null),
    () => api<TalentList>("/talent"),
  );
  const semua = () => data()?.items ?? [];
  const daftarKu = createMemo(() => [...new Set(semua().map((t) => t.ageGroup).filter((x): x is string => !!x))].sort());

  const tampil = createMemo(() => {
    const kata = q().trim().toLowerCase();
    const hasil = semua().filter((t) => (!kata || t.fullName.toLowerCase().includes(kata)) && (!posisi() || t.position === posisi()) && (!ku() || t.ageGroup === ku()));
    const nilai = (t: TalentCard) => t.overall ?? -1;
    return [...hasil].sort((a, b) => {
      switch (urut()) {
        case "nama":
          return a.fullName.localeCompare(b.fullName);
        case "muda":
          return a.age - b.age || a.fullName.localeCompare(b.fullName);
        case "tua":
          return b.age - a.age || a.fullName.localeCompare(b.fullName);
        default:
          return nilai(b) - nilai(a) || a.fullName.localeCompare(b.fullName);
      }
    });
  });

  const ringkasan = createMemo(() => {
    const s = semua();
    const bernilai = s.filter((t) => t.overall !== null);
    const hitung = (ambil: (t: TalentCard) => string | null | undefined) => {
      const m = new Map<string, number>();
      for (const t of s) {
        const k = ambil(t);
        if (k) m.set(k, (m.get(k) ?? 0) + 1);
      }
      return [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    };
    return {
      total: s.length,
      rata: bernilai.length ? Math.round((bernilai.reduce((n, t) => n + t.overall!, 0) / bernilai.length) * 10) / 10 : null,
      tertinggi: bernilai.length ? Math.max(...bernilai.map((t) => t.overall!)) : null,
      posisi: hitung((t) => (t.position ? posisiLabel[t.position] : null)),
      ku: hitung((t) => t.ageGroup),
    };
  });
  const sedangDisaring = () => !!(q().trim() || posisi() || ku());
  const reset = () => {
    setQ("");
    setPosisi("");
    setKu("");
  };

  return (
    <Show when={me()} fallback={<Memuat halaman />}>
      <Title>Talenta muda · SSB App</Title>
      <main class="halaman lebar">
        <header class="kepala-dashboard">
          <div>
            <p class="jejak">
              <span class="ortu-chip">Talenta muda</span>
              <span aria-hidden="true">/</span>
              <span>{me()!.active!.ssbName}</span>
            </p>
            <h1>Talenta muda</h1>
            <p class="petunjuk">
              Siswa yang orang tuanya mengizinkan tampil. Data pribadi keluarga (KK, akta, kontak, data kesehatan) tidak pernah ditampilkan.
            </p>
          </div>
          <Show when={me()!.active!.role === "admin_ssb"}>
            <div class="aksi-kepala">
              <A class="tombol tipis tambah" href="/scout">
                <Ikon nama="profil" ukuran={18} />
                Kelola pemandu bakat
              </A>
            </div>
          </Show>
        </header>

        <Show when={semua().length > 0}>
          <section class="statistik" aria-label="Ringkasan talenta">
            <div class="ubin">
              <span class="label-ubin">Talenta tampil</span>
              <span class="angka-ubin">{ringkasan().total}</span>
              <span class="petunjuk">Disetujui orang tua dan diterbitkan akademi</span>
            </div>
            <div class="ubin">
              <span class="label-ubin">Rata-rata rating</span>
              <span class="angka-ubin">{ringkasan().rata === null ? "–" : koma(ringkasan().rata!)}</span>
              <span class="petunjuk">{ringkasan().tertinggi === null ? "Belum ada penilaian" : `Tertinggi ${koma(ringkasan().tertinggi!)}`}</span>
            </div>
            <div class="ubin">
              <span class="label-ubin">Posisi terbanyak</span>
              <span class="angka-ubin">
                {ringkasan().posisi?.[0] ?? "–"}
                <Show when={ringkasan().posisi}>
                  <small class="redup-kecil">{ringkasan().posisi![1]} anak</small>
                </Show>
              </span>
              <span class="petunjuk">Dari posisi yang sudah ditentukan</span>
            </div>
            <div class="ubin">
              <span class="label-ubin">Kelompok umur terbanyak</span>
              <span class="angka-ubin">
                {ringkasan().ku?.[0] ?? "–"}
                <Show when={ringkasan().ku}>
                  <small class="redup-kecil">{ringkasan().ku![1]} anak</small>
                </Show>
              </span>
              <span class="petunjuk">{daftarKu().length} kelompok umur</span>
            </div>
          </section>
        </Show>

        <section class="bilah-filter" aria-label="Pencarian dan filter">
          <div class="kolom-cari">
            <Ikon nama="cari" ukuran={18} />
            <input type="search" placeholder="Cari nama talenta" aria-label="Cari nama talenta" value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
          </div>
          <select aria-label="Posisi" value={posisi()} onChange={(e) => setPosisi(e.currentTarget.value)}>
            <option value="">Semua posisi</option>
            <For each={Object.entries(posisiLabel)}>{([v, l]) => <option value={v}>{l}</option>}</For>
          </select>
          <select aria-label="Kelompok umur" value={ku()} onChange={(e) => setKu(e.currentTarget.value)}>
            <option value="">Semua KU</option>
            <For each={daftarKu()}>{(k) => <option value={k}>{k}</option>}</For>
          </select>
          <select aria-label="Urutkan" value={urut()} onChange={(e) => setUrut(e.currentTarget.value as Urutan)}>
            <option value="rating">Rating tertinggi</option>
            <option value="nama">Nama A–Z</option>
            <option value="muda">Termuda</option>
            <option value="tua">Tertua</option>
          </select>
          <button class="tombol ikon-saja" type="button" onClick={reset} disabled={!sedangDisaring()} aria-label="Atur ulang filter" title="Atur ulang filter">
            <Ikon nama="ulang" ukuran={18} />
          </button>
        </section>

        <Show when={!data.loading} fallback={<p class="kosong">Memuat talenta…</p>}>
          <Show
            when={tampil().length > 0}
            fallback={
              <div class="kosong-talenta">
                <Ikon nama="pemain" ukuran={36} />
                <strong>{sedangDisaring() ? "Tidak ada talenta yang cocok" : "Belum ada talenta yang ditampilkan"}</strong>
                <p class="petunjuk">
                  {sedangDisaring()
                    ? "Coba ubah kata kunci atau atur ulang filter."
                    : "Siswa tampil di sini setelah orang tua memberi persetujuan dan admin akademi menerbitkannya."}
                </p>
              </div>
            }
          >
            <p class="petunjuk" aria-live="polite">
              Menampilkan {tampil().length} talenta
              <Show when={sedangDisaring()}> dari {semua().length}</Show>
            </p>
            <ul class="grid-talenta">
              <For each={tampil()}>
                {(t) => (
                  <li>
                    <A class="kartu-talenta" href={`/talenta/${t.playerId}`}>
                      <span class="foto-talenta">
                        <Show when={t.photoV} fallback={<span class="inisial-talenta">{inisial(t.fullName)}</span>}>
                          <img src={`/api/talent/${t.playerId}/photo?v=${t.photoV}`} alt="" loading="lazy" />
                        </Show>
                        <Show when={t.overall !== null}>
                          <span class="rating-talenta" title="Rating penilaian terbaru">
                            {koma(t.overall!)}
                          </span>
                        </Show>
                        <Show when={t.position}>
                          <span class="posisi-talenta">{posisiLabel[t.position!]}</span>
                        </Show>
                      </span>
                      <span class="badan-talenta">
                        <strong>{t.fullName}</strong>
                        <span class="petunjuk">{[`${t.age} tahun`, t.ageGroup].filter(Boolean).join(" • ")}</span>
                        <Show when={t.headline}>
                          <span class="sorotan-talenta">“{t.headline}”</span>
                        </Show>
                        <span class="lihat-talenta">
                          Lihat profil dan statistik <Ikon nama="panah" ukuran={16} />
                        </span>
                      </span>
                    </A>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>
      </main>
    </Show>
  );
}
