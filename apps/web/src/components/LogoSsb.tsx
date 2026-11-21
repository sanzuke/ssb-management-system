import { createSignal, onMount, Show } from "solid-js";
import { api } from "~/lib/api";

const TIPE = ["image/jpeg", "image/png", "image/webp"];
const MAKS = 2 * 1024 * 1024;

/** Logo SSB untuk kop rapor cetak. Hanya admin yang bisa mengubahnya. */
export default function LogoSsb(props: { canWrite: boolean }) {
  const [versi, setVersi] = createSignal<string | null>(null);
  const [pesan, setPesan] = createSignal("");
  const [sibuk, setSibuk] = createSignal(false);

  onMount(async () => {
    try {
      setVersi((await api<{ logoV: string | null }>("/ssb/profile")).logoV);
    } catch {
      setPesan("Logo tidak bisa dimuat. Muat ulang halaman.");
    }
  });

  const pilih = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    if (!TIPE.includes(f.type)) return setPesan("Logo harus berformat JPG, PNG, atau WebP.");
    if (f.size > MAKS) return setPesan("Logo terlalu besar. Maksimal 2 MB.");
    setSibuk(true);
    setPesan("");
    try {
      const b = new FormData();
      b.set("file", f);
      const res = await fetch("/api/ssb/logo", { method: "PUT", credentials: "same-origin", body: b });
      const data = await res.json().catch(() => null);
      if (!res.ok) setPesan(data?.error?.message ?? "Logo gagal diunggah.");
      else setVersi(data.logoV);
    } catch {
      setPesan("Tidak bisa terhubung. Coba lagi.");
    } finally {
      setSibuk(false);
    }
  };

  const hapus = async () => {
    setSibuk(true);
    setPesan("");
    try {
      const res = await fetch("/api/ssb/logo", { method: "DELETE", credentials: "same-origin" });
      if (res.ok) setVersi(null);
      else setPesan("Logo gagal dihapus.");
    } catch {
      setPesan("Tidak bisa terhubung. Coba lagi.");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <section class="master" aria-label="Logo SSB">
      <h2>Logo SSB</h2>
      <p class="petunjuk">Tampil di kop rapor (pratinjau dan PDF). Format JPG, PNG, atau WebP, maksimal 2 MB. Gambar persegi atau transparan paling rapi.</p>
      <Show when={versi()} fallback={<p class="kosong">Belum ada logo. Rapor memakai nama SSB saja.</p>}>
        <img src={`/api/ssb/logo?v=${versi()}`} alt="Logo SSB saat ini" width="96" height="96" style={{ "object-fit": "contain" }} />
      </Show>
      <Show when={props.canWrite}>
        <p class="aksi-baris">
          <label class="tombol">
            {versi() ? "Ganti logo" : "Unggah logo"}
            <input type="file" accept={TIPE.join(",")} onChange={pilih} disabled={sibuk()} hidden />
          </label>
          <Show when={versi()}>
            <button type="button" class="tombol" onClick={hapus} disabled={sibuk()}>
              Hapus logo
            </button>
          </Show>
        </p>
      </Show>
      <Show when={pesan()}>
        <div class="peringatan" role="alert">
          {pesan()}
        </div>
      </Show>
    </section>
  );
}
