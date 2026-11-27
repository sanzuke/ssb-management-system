import { A, useNavigate } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import { createResource, createSignal, For, onMount, Show } from "solid-js";
import KepalaHalaman from "~/components/KepalaHalaman";
import Memuat from "~/components/Memuat";
import { api, getMe, type Me } from "~/lib/api";
import { posisiLabel } from "~/lib/pemain";
import type { AgeGroup, TalentList } from "@ssb/shared";

const koma = (n: number) => String(n).replace(".", ",");
const inisial = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("");

/** Daftar talenta muda: siswa yang disetujui orang tua dan diterbitkan admin. Untuk pemandu bakat dan admin. */
export default function Talenta() {
  const nav = useNavigate();
  const [me, setMe] = createSignal<Me | null>(null);
  const [q, setQ] = createSignal("");
  const [posisi, setPosisi] = createSignal("");
  const [ku, setKu] = createSignal("");

  onMount(async () => {
    const m = await getMe().catch(() => null);
    if (!m) return nav("/masuk", { replace: true });
    if (!m.active) return nav("/pilih-ssb", { replace: true });
    if (!["scout", "admin_ssb"].includes(m.active.role)) return nav("/", { replace: true });
    setMe(m);
  });

  const [daftar] = createResource(
    () => (me() ? { q: q(), posisi: posisi(), ku: ku() } : null),
    (f) => {
      const p = new URLSearchParams();
      if (f.q.trim()) p.set("q", f.q.trim());
      if (f.posisi) p.set("position", f.posisi);
      if (f.ku) p.set("ageGroupId", f.ku);
      return api<TalentList>(`/talent?${p}`);
    },
  );
  const [groups] = createResource(() => (me()?.active?.role === "admin_ssb" ? true : null), () => api<AgeGroup[]>("/age-groups").catch(() => [] as AgeGroup[]));

  return (
    <Show when={me()} fallback={<Memuat halaman />}>
      <Title>Talenta muda · SSB App</Title>
      <main class="halaman lebar">
        <KepalaHalaman chip="Talenta" judul="Talenta muda" sub="Siswa yang orang tuanya mengizinkan tampil di sini. Data pribadi keluarga tidak ditampilkan." />
        <section class="saring-talenta" aria-label="Saring talenta">
          <input type="search" placeholder="Cari nama" aria-label="Cari nama" value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
          <select aria-label="Posisi" value={posisi()} onChange={(e) => setPosisi(e.currentTarget.value)}>
            <option value="">Semua posisi</option>
            <For each={Object.entries(posisiLabel)}>{([v, l]) => <option value={v}>{l}</option>}</For>
          </select>
          <Show when={groups()}>
            <select aria-label="Kelompok usia" value={ku()} onChange={(e) => setKu(e.currentTarget.value)}>
              <option value="">Semua KU</option>
              <For each={groups()}>{(g) => <option value={g.id}>{g.name}</option>}</For>
            </select>
          </Show>
        </section>
        <Show when={!daftar.loading} fallback={<p class="kosong">Memuat talenta…</p>}>
          <Show when={(daftar()?.items.length ?? 0) > 0} fallback={<p class="kosong">Belum ada talenta yang cocok. Siswa tampil setelah orang tua setuju dan admin menerbitkan.</p>}>
            <ul class="grid-talenta">
              <For each={daftar()!.items}>
                {(t) => (
                  <li>
                    <A class="kartu-talenta" href={`/talenta/${t.playerId}`}>
                      <span class="foto-talenta">
                        <Show when={t.photoV} fallback={<span>{inisial(t.fullName)}</span>}>
                          <img src={`/api/talent/${t.playerId}/photo?v=${t.photoV}`} alt="" loading="lazy" />
                        </Show>
                      </span>
                      <strong>{t.fullName}</strong>
                      <span class="petunjuk">
                        {t.age} th • {t.position ? posisiLabel[t.position] : "Posisi belum ada"}
                        {t.ageGroup ? ` • ${t.ageGroup}` : ""}
                      </span>
                      <Show when={t.overall !== null}>
                        <span class="nilai-talenta">Rating {koma(t.overall!)}</span>
                      </Show>
                      <Show when={t.headline}>
                        <span class="petunjuk">{t.headline}</span>
                      </Show>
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
