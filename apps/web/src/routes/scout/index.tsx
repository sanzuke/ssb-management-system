import { useNavigate } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import { createSignal, For, onMount, Show } from "solid-js";
import KepalaHalaman from "~/components/KepalaHalaman";
import Memuat from "~/components/Memuat";
import { api, ApiError, getMe, type Me } from "~/lib/api";
import { linkWa } from "~/lib/wa";
import type { InterestRow, InterestStatus, ScoutRow } from "@ssb/shared";

const statusLabel = { menunggu: "Menunggu", aktif: "Aktif", ditolak: "Ditolak" } as const;
const minatLabel: Record<InterestStatus, string> = { baru: "Baru", diteruskan: "Diteruskan ke orang tua", ditutup: "Ditutup" };
const tgl = (s: string) => new Date(s).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });

/** Admin: setujui atau tolak pemandu bakat yang mendaftar, dan tindak lanjuti ketertarikan mereka pada siswa. */
export default function KelolaScout() {
  const nav = useNavigate();
  const [me, setMe] = createSignal<Me | null>(null);
  const [scouts, setScouts] = createSignal<ScoutRow[]>([]);
  const [minat, setMinat] = createSignal<InterestRow[]>([]);
  const [galat, setGalat] = createSignal("");
  const [sibuk, setSibuk] = createSignal("");

  const muat = async () => {
    setScouts(await api<ScoutRow[]>("/scouts"));
    setMinat(await api<InterestRow[]>("/talent/interests"));
  };
  onMount(async () => {
    const m = await getMe().catch(() => null);
    if (!m) return nav("/masuk", { replace: true });
    if (m.active?.role !== "admin_ssb") return nav("/", { replace: true });
    setMe(m);
    await muat().catch(() => setGalat("Data tidak bisa dimuat. Muat ulang halaman."));
  });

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

  return (
    <Show when={me()} fallback={<Memuat halaman />}>
      <Title>Pemandu bakat · SSB App</Title>
      <main class="halaman lebar">
        <KepalaHalaman chip="Talenta" judul="Pemandu bakat" sub="Setujui pendaftar sebelum mereka bisa masuk, lalu teruskan ketertarikan mereka ke orang tua." />
        <Show when={galat()}>
          <div class="peringatan" role="alert">
            {galat()}
          </div>
        </Show>

        <h2>Pendaftar dan pemandu aktif</h2>
        <Show when={scouts().length > 0} fallback={<p class="kosong">Belum ada pemandu bakat yang mendaftar. Bagikan tautan /daftar-scout?ssb=&lt;kode SSB&gt;.</p>}>
          <ul class="daftar-scout">
            <For each={scouts()}>
              {(s) => (
                <li>
                  <div>
                    <strong>{s.name}</strong> <span class="ortu-chip" classList={{ kuning: s.status === "menunggu" }}>{statusLabel[s.status]}</span>
                    <p class="petunjuk">
                      {s.organization}
                      {s.licenseNo ? ` • Lisensi ${s.licenseNo}` : ""} • {s.email} • daftar {tgl(s.createdAt)}
                    </p>
                    <Show when={s.reason}>
                      <p class="petunjuk">Tujuan: {s.reason}</p>
                    </Show>
                    <Show when={linkWa(s.whatsapp)}>{(h) => <a class="tautan-wa" href={h()} target="_blank" rel="noopener noreferrer">{s.whatsapp}</a>}</Show>
                  </div>
                  <div class="aksi-baris">
                    <Show when={s.status !== "aktif"}>
                      <button type="button" class="tombol utama tombol-kecil" disabled={sibuk() === s.userId} onClick={() => atur(s, "aktif")}>
                        Setujui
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

        <h2>Ketertarikan pada siswa</h2>
        <Show when={minat().length > 0} fallback={<p class="kosong">Belum ada ketertarikan.</p>}>
          <ul class="daftar-scout">
            <For each={minat()}>
              {(i) => (
                <li>
                  <div>
                    <strong>{i.player.fullName}</strong> <span class="ortu-chip" classList={{ kuning: i.status === "baru" }}>{minatLabel[i.status]}</span>
                    <p class="petunjuk">
                      {i.scout.name} ({i.scout.organization}) • {tgl(i.createdAt)}
                    </p>
                    <Show when={i.note}>
                      <p>{i.note}</p>
                    </Show>
                    <Show when={linkWa(i.scout.whatsapp)}>{(h) => <a class="tautan-wa" href={h()} target="_blank" rel="noopener noreferrer">{i.scout.whatsapp}</a>}</Show>
                  </div>
                  <div class="aksi-baris">
                    <Show when={i.status === "baru"}>
                      <button type="button" class="tombol tombol-kecil" disabled={sibuk() === i.id} onClick={() => ubahMinat(i, "diteruskan")}>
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
