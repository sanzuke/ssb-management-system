import { A, useNavigate, useParams } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import { createSignal, onMount, Show } from "solid-js";
import KepalaHalaman from "~/components/KepalaHalaman";
import Memuat from "~/components/Memuat";
import { getMe, type Me } from "~/lib/api";

/** Pratinjau rapor cetak satu periode. Isinya HTML yang sama dengan sumber PDF, jadi yang terlihat di sini yang tercetak. */
export default function RaporPemain() {
  const nav = useNavigate();
  const p = useParams<{ id: string; periodId: string }>();
  const [me, setMe] = createSignal<Me | null>(null);
  const [dimuat, setDimuat] = createSignal(false);
  let frame: HTMLIFrameElement | undefined;

  onMount(async () => {
    const m = await getMe().catch(() => null);
    if (!m) return nav("/masuk", { replace: true });
    if (!m.active) return nav("/", { replace: true });
    setMe(m);
  });

  const dasar = () => `/api/players/${encodeURIComponent(p.id)}/assessments/${encodeURIComponent(p.periodId)}/report`;

  return (
    <Show when={me()} fallback={<Memuat halaman />}>
      <Title>Pratinjau rapor · SSB App</Title>
      <main class="halaman">
        <KepalaHalaman chip="Rapor" judul="Pratinjau rapor" sub="Tampilan di bawah sama dengan hasil cetak dan PDF (kertas A4)." />
        <p class="aksi-baris">
          <a class="tombol utama" href={dasar()} download="">
            Unduh PDF
          </a>
          <button type="button" class="tombol" disabled={!dimuat()} onClick={() => frame?.contentWindow?.print()}>
            Cetak
          </button>
          <A class="tombol" href={`/nilai/${encodeURIComponent(p.id)}`}>
            Kembali ke penilaian
          </A>
        </p>
        <iframe ref={frame} class="pratinjau-rapor" title="Pratinjau rapor" src={`${dasar()}/preview`} onLoad={() => setDimuat(true)} />
      </main>
    </Show>
  );
}
