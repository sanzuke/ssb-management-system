import type { PlayerTalentStatus } from "@ssb/shared";
import { createSignal, onMount, Show } from "solid-js";
import Field from "~/components/Field";
import { api, ApiError } from "~/lib/api";

/**
 * Status talenta muda satu siswa. Orang tua memberi atau mencabut persetujuan; admin menerbitkannya ke pemandu bakat
 * (hanya setelah orang tua setuju). Nama dan foto anak tampil ke pemandu yang disetujui admin selama persetujuan berlaku.
 */
export default function TalentaSiswa(props: { playerId: string; peran: "admin_ssb" | "orang_tua" }) {
  const dasar = `/players/${encodeURIComponent(props.playerId)}/talent`;
  const [s, setS] = createSignal<PlayerTalentStatus | null>(null);
  const [headline, setHeadline] = createSignal("");
  const [sibuk, setSibuk] = createSignal(false);
  const [galat, setGalat] = createSignal("");

  onMount(async () => {
    try {
      const v = await api<PlayerTalentStatus>(dasar);
      setS(v);
      setHeadline(v.headline ?? "");
    } catch {
      setGalat("Status talenta tidak bisa dimuat.");
    }
  });

  const kirim = async (path: string, body: unknown) => {
    setGalat("");
    setSibuk(true);
    try {
      const v = await api<PlayerTalentStatus>(path, { method: "PUT", body });
      setS(v);
      setHeadline(v.headline ?? "");
    } catch (e) {
      setGalat(e instanceof ApiError ? e.message : "Tidak bisa terhubung ke server. Coba lagi.");
    } finally {
      setSibuk(false);
    }
  };
  const tgl = (x: string | null) => (x ? new Date(x).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }) : "");

  return (
    <section class="panel-nilai" aria-label="Talenta muda">
      <div class="panel-kepala">
        <div>
          <h2>Talenta muda</h2>
          <p class="petunjuk">
            Bila disetujui orang tua dan diterbitkan admin, nama, foto, dan statistik penilaian anak terlihat oleh pemandu bakat yang sudah disetujui akademi.
            KK, akta, nama ibu, kontak orang tua, dan data kesehatan tidak pernah ditampilkan.
          </p>
        </div>
      </div>
      <Show when={s()}>
        {(v) => (
          <>
            <p>
              Persetujuan orang tua: <strong>{v().consent ? `Diberikan (${tgl(v().consentAt)})` : "Belum diberikan"}</strong>
              {" • "}Tampil ke pemandu: <strong>{v().published ? "Ya" : "Tidak"}</strong>
            </p>
            <Show when={props.peran === "orang_tua"}>
              <p class="aksi-baris">
                <Show
                  when={v().consent}
                  fallback={
                    <button type="button" class="tombol utama" disabled={sibuk()} onClick={() => kirim(`${dasar}/consent`, { consent: true })}>
                      Izinkan anak saya tampil di daftar talenta
                    </button>
                  }
                >
                  <button type="button" class="tombol tipis" disabled={sibuk()} onClick={() => kirim(`${dasar}/consent`, { consent: false })}>
                    Cabut persetujuan
                  </button>
                </Show>
              </p>
              <Show when={v().consent && !v().published}>
                <p class="petunjuk">Menunggu admin akademi menerbitkan. Anda bisa mencabut persetujuan kapan saja; anak langsung tidak terlihat lagi.</p>
              </Show>
            </Show>
            <Show when={props.peran === "admin_ssb"}>
              <Field
                id="sorotan-talenta"
                label="Sorotan singkat (opsional)"
                maxlength={200}
                placeholder="Mis. Penyerang cepat dengan visi bermain bagus"
                hint="Tampil di kartu talenta yang dilihat pemandu bakat."
                value={headline()}
                onInput={setHeadline}
              />
              <p class="aksi-baris">
                <Show
                  when={v().published}
                  fallback={
                    <button type="button" class="tombol utama" disabled={sibuk() || !v().consent} onClick={() => kirim(dasar, { published: true, headline: headline() })}>
                      Terbitkan ke pemandu bakat
                    </button>
                  }
                >
                  <button type="button" class="tombol" disabled={sibuk()} onClick={() => kirim(dasar, { published: true, headline: headline() })}>
                    Simpan sorotan
                  </button>
                  <button type="button" class="tombol tipis" disabled={sibuk()} onClick={() => kirim(dasar, { published: false, headline: headline() })}>
                    Tarik dari daftar
                  </button>
                </Show>
              </p>
              <Show when={!v().consent}>
                <p class="petunjuk">Belum bisa diterbitkan: orang tua belum memberi persetujuan.</p>
              </Show>
            </Show>
          </>
        )}
      </Show>
      <Show when={galat()}>
        <div class="peringatan" role="alert">
          {galat()}
        </div>
      </Show>
    </section>
  );
}
