import { A, useNavigate } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import Ikon from "~/components/Ikon";
import Memuat from "~/components/Memuat";
import { api, ApiError, getMe, type Me } from "~/lib/api";
import { linkWa } from "~/lib/wa";
import type { InterestRow, InterestStatus, ScoutRow } from "@ssb/shared";

type FilterScout = "menunggu" | "aktif" | "ditolak" | "semua";
type FilterMinat = InterestStatus | "semua";

const statusLabel = { menunggu: "Menunggu persetujuan", aktif: "Aktif", ditolak: "Ditolak" } as const;
const minatLabel: Record<InterestStatus, string> = { baru: "Baru", diteruskan: "Sudah diteruskan", ditutup: "Ditutup" };
const tgl = (s: string) => new Date(s).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
const inisial = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0]!.toUpperCase())
    .join("");

/** Admin: setujui atau tolak pemandu bakat yang mendaftar, dan tindak lanjuti ketertarikan mereka pada siswa. */
export default function KelolaScout() {
  const nav = useNavigate();
  const [me, setMe] = createSignal<Me | null>(null);
  const [scouts, setScouts] = createSignal<ScoutRow[]>([]);
  const [minat, setMinat] = createSignal<InterestRow[]>([]);
  const [galat, setGalat] = createSignal("");
  const [sibuk, setSibuk] = createSignal("");
  const [fs, setFs] = createSignal<FilterScout>("menunggu");
  const [fm, setFm] = createSignal<FilterMinat>("baru");
  const [dimuat, setDimuat] = createSignal(false);

  const muat = async () => {
    setScouts(await api<ScoutRow[]>("/scouts"));
    setMinat(await api<InterestRow[]>("/talent/interests"));
    setDimuat(true);
  };
  onMount(async () => {
    const m = await getMe().catch(() => null);
    if (!m) return nav("/masuk", { replace: true });
    if (m.active?.role !== "admin_ssb") return nav("/", { replace: true });
    setMe(m);
    await muat().catch(() => {
      setDimuat(true);
      setGalat("Data tidak bisa dimuat. Muat ulang halaman.");
    });
    // Kalau tidak ada yang menunggu, tampilkan semua agar halaman tidak terlihat kosong.
    if (!scouts().some((s) => s.status === "menunggu")) setFs("semua");
    if (!minat().some((i) => i.status === "baru")) setFm("semua");
  });

  const jumlah = createMemo(() => ({
    menunggu: scouts().filter((s) => s.status === "menunggu").length,
    aktif: scouts().filter((s) => s.status === "aktif").length,
    ditolak: scouts().filter((s) => s.status === "ditolak").length,
    minatBaru: minat().filter((i) => i.status === "baru").length,
  }));
  const daftarScout = () => scouts().filter((s) => fs() === "semua" || s.status === fs());
  const daftarMinat = () => minat().filter((i) => fm() === "semua" || i.status === fm());

  const jalankan = async (kunci: string, fn: () => Promise<unknown>) => {
    setGalat("");
    setSibuk(kunci);
    try {
      await fn();
      await muat();
    } catch (e) {
      setGalat(e instanceof ApiError ? e.message : "Tidak bisa terhubung ke server. Coba lagi.");
    } finally {
      setSibuk("");
    }
  };
  const atur = (s: ScoutRow, status: "aktif" | "ditolak") => jalankan(s.userId, () => api(`/scouts/${s.userId}/status`, { method: "POST", body: { status } }));
  const ubahMinat = (i: InterestRow, status: InterestStatus) => jalankan(i.id, () => api(`/talent/interests/${i.id}/status`, { method: "POST", body: { status } }));

  const Tab = <T extends string>(p: { nilai: T; sekarang: T; set: (v: T) => void; label: string; angka?: number }) => (
    <button type="button" aria-pressed={p.sekarang === p.nilai} onClick={() => p.set(p.nilai)}>
      {p.label}
      <Show when={p.angka !== undefined}>
        <span class="angka-tab">{p.angka}</span>
      </Show>
    </button>
  );

  return (
    <Show when={me()} fallback={<Memuat halaman />}>
      <Title>Pemandu bakat · SSB App</Title>
      <main class="halaman lebar">
        <header class="kepala-dashboard">
          <div>
            <p class="jejak">
              <span class="ortu-chip">Talenta muda</span>
              <span aria-hidden="true">/</span>
              <span>{me()!.active!.ssbName}</span>
            </p>
            <h1>Pemandu bakat</h1>
            <p class="petunjuk">Setujui pendaftar sebelum mereka bisa masuk, lalu teruskan ketertarikan mereka ke orang tua siswa.</p>
          </div>
          <div class="aksi-kepala">
            <A class="tombol tipis tambah" href="/talenta">
              <Ikon nama="pemain" ukuran={18} />
              Lihat daftar talenta
            </A>
          </div>
        </header>

        <section class="statistik" aria-label="Ringkasan pemandu bakat">
          <div class="ubin" classList={{ perhatian: jumlah().menunggu > 0 }}>
            <span class="label-ubin">Menunggu persetujuan</span>
            <span class="angka-ubin">{jumlah().menunggu}</span>
            <span class="petunjuk">{jumlah().menunggu > 0 ? "Perlu ditinjau admin" : "Tidak ada antrean"}</span>
          </div>
          <div class="ubin">
            <span class="label-ubin">Pemandu aktif</span>
            <span class="angka-ubin">{jumlah().aktif}</span>
            <span class="petunjuk">Bisa melihat daftar talenta</span>
          </div>
          <div class="ubin">
            <span class="label-ubin">Ketertarikan baru</span>
            <span class="angka-ubin">{jumlah().minatBaru}</span>
            <span class="petunjuk">Belum diteruskan ke orang tua</span>
          </div>
          <div class="ubin">
            <span class="label-ubin">Ditolak atau dicabut</span>
            <span class="angka-ubin">{jumlah().ditolak}</span>
            <span class="petunjuk">Tidak bisa masuk</span>
          </div>
        </section>

        <Show when={galat()}>
          <div class="peringatan" role="alert">
            {galat()}
          </div>
        </Show>

        <h2>Pendaftar dan pemandu</h2>
        {/* biome-ignore lint/a11y/useSemanticElements: deretan tab penyaring */}
        <div class="tab-periode" role="group" aria-label="Saring pemandu bakat">
          <Tab nilai="menunggu" sekarang={fs()} set={setFs} label="Menunggu" angka={jumlah().menunggu} />
          <Tab nilai="aktif" sekarang={fs()} set={setFs} label="Aktif" angka={jumlah().aktif} />
          <Tab nilai="ditolak" sekarang={fs()} set={setFs} label="Ditolak" angka={jumlah().ditolak} />
          <Tab nilai="semua" sekarang={fs()} set={setFs} label="Semua" angka={scouts().length} />
        </div>
        <Show when={dimuat()} fallback={<p class="kosong">Memuat…</p>}>
          <Show
            when={daftarScout().length > 0}
            fallback={
              <div class="kosong-talenta">
                <Ikon nama="profil" ukuran={36} />
                <strong>{scouts().length === 0 ? "Belum ada pemandu bakat yang mendaftar" : "Tidak ada data pada kelompok ini"}</strong>
                <Show when={scouts().length === 0}>
                  <p class="petunjuk">
                    Bagikan tautan pendaftaran: <code>/daftar-scout?ssb={me()!.active!.ssbSlug ?? "kode-ssb"}</code>
                  </p>
                </Show>
              </div>
            }
          >
            <ul class="kartu-scout-daftar">
              <For each={daftarScout()}>
                {(s) => (
                  <li class="kartu-scout" classList={{ menunggu: s.status === "menunggu" }}>
                    <span class="avatar-scout" aria-hidden="true">
                      {inisial(s.name)}
                    </span>
                    <div class="isi-scout">
                      <div class="judul-scout">
                        <strong>{s.name}</strong>
                        <span class="pil-status" data-status={s.status}>
                          {statusLabel[s.status]}
                        </span>
                      </div>
                      <p class="meta-scout">
                        {s.organization}
                        {s.licenseNo ? ` • Lisensi ${s.licenseNo}` : ""}
                      </p>
                      <p class="meta-scout">
                        {s.email} • daftar {tgl(s.createdAt)}
                        <Show when={linkWa(s.whatsapp)}>
                          {(h) => (
                            <>
                              {" • "}
                              <a class="tautan-wa" href={h()} target="_blank" rel="noopener noreferrer">
                                {s.whatsapp}
                              </a>
                            </>
                          )}
                        </Show>
                      </p>
                      <Show when={s.reason}>
                        <p class="alasan-scout">“{s.reason}”</p>
                      </Show>
                    </div>
                    <div class="aksi-scout">
                      <Show when={s.status !== "aktif"}>
                        <button type="button" class="tombol utama tombol-kecil" disabled={sibuk() === s.userId} onClick={() => atur(s, "aktif")}>
                          {s.status === "ditolak" ? "Aktifkan kembali" : "Setujui"}
                        </button>
                      </Show>
                      <Show when={s.status !== "ditolak"}>
                        <button type="button" class="tombol tipis tombol-kecil" disabled={sibuk() === s.userId} onClick={() => atur(s, "ditolak")}>
                          {s.status === "aktif" ? "Cabut akses" : "Tolak"}
                        </button>
                      </Show>
                    </div>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>

        <h2>Ketertarikan pada siswa</h2>
        {/* biome-ignore lint/a11y/useSemanticElements: deretan tab penyaring */}
        <div class="tab-periode" role="group" aria-label="Saring ketertarikan">
          <Tab nilai="baru" sekarang={fm()} set={setFm} label="Baru" angka={jumlah().minatBaru} />
          <Tab nilai="diteruskan" sekarang={fm()} set={setFm} label="Diteruskan" angka={minat().filter((i) => i.status === "diteruskan").length} />
          <Tab nilai="ditutup" sekarang={fm()} set={setFm} label="Ditutup" angka={minat().filter((i) => i.status === "ditutup").length} />
          <Tab nilai="semua" sekarang={fm()} set={setFm} label="Semua" angka={minat().length} />
        </div>
        <Show
          when={daftarMinat().length > 0}
          fallback={
            <div class="kosong-talenta">
              <Ikon nama="kartu" ukuran={36} />
              <strong>{minat().length === 0 ? "Belum ada ketertarikan" : "Tidak ada data pada kelompok ini"}</strong>
              <p class="petunjuk">Ketertarikan muncul saat pemandu menekan "Saya tertarik" di profil talenta.</p>
            </div>
          }
        >
          <ul class="kartu-scout-daftar">
            <For each={daftarMinat()}>
              {(i) => (
                <li class="kartu-scout" classList={{ menunggu: i.status === "baru" }}>
                  <span class="avatar-scout minat" aria-hidden="true">
                    {inisial(i.player.fullName)}
                  </span>
                  <div class="isi-scout">
                    <div class="judul-scout">
                      <strong>{i.player.fullName}</strong>
                      <span class="pil-status" data-status={i.status === "baru" ? "menunggu" : i.status === "diteruskan" ? "aktif" : "ditolak"}>
                        {minatLabel[i.status]}
                      </span>
                    </div>
                    <p class="meta-scout">
                      Diminati {i.scout.name} ({i.scout.organization}) • {tgl(i.createdAt)}
                      <Show when={linkWa(i.scout.whatsapp)}>
                        {(h) => (
                          <>
                            {" • "}
                            <a class="tautan-wa" href={h()} target="_blank" rel="noopener noreferrer">
                              {i.scout.whatsapp}
                            </a>
                          </>
                        )}
                      </Show>
                    </p>
                    <Show when={i.note}>
                      <p class="alasan-scout">“{i.note}”</p>
                    </Show>
                  </div>
                  <div class="aksi-scout">
                    <A class="tombol tipis tombol-kecil" href={`/pemain/${i.player.id}`}>
                      Profil siswa
                    </A>
                    <Show when={i.status === "baru"}>
                      <button type="button" class="tombol utama tombol-kecil" disabled={sibuk() === i.id} onClick={() => ubahMinat(i, "diteruskan")}>
                        Tandai diteruskan
                      </button>
                    </Show>
                    <Show when={i.status !== "ditutup"}>
                      <button type="button" class="tombol tipis tombol-kecil" disabled={sibuk() === i.id} onClick={() => ubahMinat(i, "ditutup")}>
                        Tutup
                      </button>
                    </Show>
                  </div>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </main>
    </Show>
  );
}
