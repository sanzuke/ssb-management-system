import { A, useNavigate, useParams } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import { createSignal, For, onMount, Show } from "solid-js";
import Field from "~/components/Field";
import GrafikNilai from "~/components/GrafikNilai";
import HasilNilai from "~/components/HasilNilai";
import KepalaHalaman from "~/components/KepalaHalaman";
import Memuat from "~/components/Memuat";
import { api, ApiError, getMe, type Me } from "~/lib/api";
import { posisiLabel } from "~/lib/pemain";
import type { TalentDetail } from "@ssb/shared";

const koma = (n: number) => String(n).replace(".", ",");

/** Profil dan statistik satu talenta. Tidak memuat KK, akta, ibu kandung, kontak orang tua, data medis, sekolah, atau alamat. */
export default function DetailTalenta() {
  const nav = useNavigate();
  const p = useParams<{ id: string }>();
  const [me, setMe] = createSignal<Me | null>(null);
  const [d, setD] = createSignal<TalentDetail | null>(null);
  const [hilang, setHilang] = createSignal(false);
  const [note, setNote] = createSignal("");
  const [sibuk, setSibuk] = createSignal(false);
  const [galat, setGalat] = createSignal("");

  onMount(async () => {
    const m = await getMe().catch(() => null);
    if (!m) return nav("/masuk", { replace: true });
    if (!m.active) return nav("/pilih-ssb", { replace: true });
    if (!["scout", "admin_ssb"].includes(m.active.role)) return nav("/", { replace: true });
    setMe(m);
    try {
      setD(await api<TalentDetail>(`/talent/${encodeURIComponent(p.id)}`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setHilang(true);
      else setGalat("Profil tidak bisa dimuat. Muat ulang halaman.");
    }
  });

  const tertarik = async () => {
    setGalat("");
    setSibuk(true);
    try {
      await api(`/talent/${encodeURIComponent(p.id)}/interest`, { method: "POST", body: { note: note() } });
      setD({ ...d()!, interested: true });
    } catch (e) {
      setGalat(e instanceof ApiError ? e.message : "Tidak bisa terhubung ke server. Coba lagi.");
    } finally {
      setSibuk(false);
    }
  };

  const terbaru = () => d()?.assessments.find((a) => a.overall !== null) ?? null;

  return (
    <Show when={me()} fallback={<Memuat halaman />}>
      <Title>Talenta · SSB App</Title>
      <main class="halaman lebar">
        <Show when={hilang()}>
          <h1>Talenta tidak ditemukan</h1>
          <p>Siswa ini tidak ada, atau sudah tidak ditampilkan oleh orang tuanya.</p>
          <A class="tombol" href="/talenta">
            Ke daftar talenta
          </A>
        </Show>
        <Show when={galat() && !d()}>
          <div class="peringatan" role="alert">
            {galat()}
          </div>
        </Show>
        <Show when={d()}>
          {(t) => (
            <>
              <KepalaHalaman chip="Talenta" judul={t().fullName} sub={[`${t().age} tahun`, t().position ? posisiLabel[t().position!] : null, t().ageGroup].filter(Boolean).join(" • ")} />
              <div class="detail-talenta">
                <span class="foto-talenta besar">
                  <Show when={t().photoV} fallback={<span>{t().fullName.slice(0, 1)}</span>}>
                    <img src={`/api/talent/${t().playerId}/photo?v=${t().photoV}`} alt={`Foto ${t().fullName}`} />
                  </Show>
                </span>
                <dl class="ringkas-talenta">
                  <div>
                    <dt>Rating</dt>
                    <dd>{t().overall !== null ? koma(t().overall!) : "-"}</dd>
                  </div>
                  <div>
                    <dt>Kehadiran latihan</dt>
                    <dd>{t().attendance.percent !== null ? `${koma(t().attendance.percent!)}%` : "-"}</dd>
                  </div>
                  <div>
                    <dt>Tinggi</dt>
                    <dd>{t().heightCm ? `${t().heightCm} cm` : "-"}</dd>
                  </div>
                  <div>
                    <dt>Berat</dt>
                    <dd>{t().weightKg ? `${koma(t().weightKg!)} kg` : "-"}</dd>
                  </div>
                  <div>
                    <dt>No. punggung</dt>
                    <dd>{t().jerseyNo ?? "-"}</dd>
                  </div>
                </dl>
              </div>
              <Show when={t().headline}>
                <p class="catatan">{t().headline}</p>
              </Show>

              <Show when={me()!.active!.role === "scout"}>
                <section class="panel-nilai" aria-label="Tertarik">
                  <div class="panel-kepala">
                    <div>
                      <h2>Tertarik pada talenta ini?</h2>
                      <p class="petunjuk">Admin akademi akan meneruskan ke orang tua. Anda tidak menghubungi orang tua secara langsung.</p>
                    </div>
                  </div>
                  <Show
                    when={!t().interested}
                    fallback={<p class="catatan">Ketertarikan Anda sudah dikirim ke admin akademi.</p>}
                  >
                    <Field id="catatan-minat" label="Catatan untuk admin (opsional)" maxlength={300} placeholder="Mis. Ingin mengundang trial bulan depan" value={note()} onInput={setNote} />
                    <button type="button" class="tombol utama" disabled={sibuk()} onClick={tertarik}>
                      {sibuk() ? "Mengirim…" : "Saya tertarik"}
                    </button>
                  </Show>
                  <Show when={galat()}>
                    <div class="peringatan" role="alert">
                      {galat()}
                    </div>
                  </Show>
                </section>
              </Show>

              <Show when={t().assessments.length > 0} fallback={<p class="kosong">Belum ada penilaian.</p>}>
                <h2>Statistik penilaian</h2>
                <GrafikNilai list={t().assessments} />
                <Show when={terbaru()}>
                  {(a) => (
                    <section aria-label={a().period.name}>
                      <h3>{a().period.name}</h3>
                      <HasilNilai a={a()} />
                    </section>
                  )}
                </Show>
              </Show>
              <p>
                <A class="tombol" href="/talenta">
                  Kembali ke daftar
                </A>
              </p>
            </>
          )}
        </Show>
      </main>
    </Show>
  );
}
