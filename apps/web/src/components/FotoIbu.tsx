import { createSignal, Show } from "solid-js";
import { api, ApiError } from "~/lib/api";

const TIPE = ["image/jpeg", "image/png", "image/webp"];
const MAKS = 2 * 1024 * 1024;

/**
 * Foto orang tua/wali, dipakai di PDF data pertandingan. Data pribadi keluarga: hanya admin SSB dan orang tua anaknya.
 * `versi` dan `onUbah` dipegang halaman profil supaya foto langsung tampil setelah diunggah.
 */
export default function FotoIbu(props: { playerId: string; versi: string | null; nama: string | null; onUbah: (versi: string | null) => void }) {
  const dasar = `/players/${encodeURIComponent(props.playerId)}/mother-photo`;
  const [sibuk, setSibuk] = createSignal(false);
  const [galat, setGalat] = createSignal("");

  const unggah = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    setGalat("");
    if (!TIPE.includes(f.type)) return setGalat("Foto harus berformat JPG, PNG, atau WebP.");
    if (f.size > MAKS) return setGalat("Foto terlalu besar. Maksimal 2 MB.");
    setSibuk(true);
    try {
      const b = new FormData();
      b.set("file", f);
      const res = await fetch(`/api${dasar}`, { method: "PUT", credentials: "same-origin", body: b });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new ApiError(res.status, "error", data?.error?.message ?? "Foto tidak bisa diunggah. Coba lagi.", {});
      props.onUbah(data.motherPhotoV);
    } catch (err) {
      setGalat(err instanceof ApiError ? err.message : "Tidak bisa terhubung ke server. Coba lagi.");
    } finally {
      setSibuk(false);
    }
  };
  const hapus = async () => {
    setGalat("");
    setSibuk(true);
    try {
      await api(dasar, { method: "DELETE" });
      props.onUbah(null);
    } catch (err) {
      setGalat(err instanceof ApiError ? err.message : "Tidak bisa terhubung ke server. Coba lagi.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <section class="panel-nilai foto-ibu" aria-label="Foto orang tua/wali">
      <div class="panel-kepala">
        <div>
          <h2>Foto orang tua/wali</h2>
          <p class="petunjuk">{props.nama ? `Orang tua/wali: ${props.nama}. ` : "Nama orang tua/wali belum diisi. "}Tampil di PDF data pertandingan. Hanya admin dan orang tua anak ini yang melihatnya.</p>
        </div>
      </div>
      <div class="foto-ibu-isi">
        <Show when={props.versi} fallback={<span class="foto-ibu-kosong">Belum ada foto</span>}>
          <img src={`/api${dasar}?v=${props.versi}`} alt="Foto orang tua/wali" width="96" height="128" />
        </Show>
        <div class="foto-kelola">
          {/* biome-ignore lint/a11y/noLabelWithoutControl: input berkas tersembunyi ada di dalam label */}
          <label class="tombol tombol-kecil" aria-disabled={sibuk()}>
            {sibuk() ? "Mengunggah…" : props.versi ? "Ganti foto" : "Unggah foto"}
            <input type="file" accept={TIPE.join(",")} disabled={sibuk()} onChange={unggah} />
          </label>
          <Show when={props.versi}>
            <button class="tombol tipis tombol-kecil" type="button" disabled={sibuk()} onClick={hapus}>
              Hapus foto
            </button>
          </Show>
          <span class="petunjuk">JPG, PNG, atau WebP, maksimal 2 MB.</span>
        </div>
      </div>
      <Show when={galat()}>
        <div class="peringatan" role="alert">
          {galat()}
        </div>
      </Show>
    </section>
  );
}
