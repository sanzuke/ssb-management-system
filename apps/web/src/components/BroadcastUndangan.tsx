import {
  DEFAULT_INVITATION_WA_TEMPLATE,
  INVITATION_BROADCAST_MAX,
  INVITATION_WA_PLACEHOLDERS,
  INVITATION_WA_TEMPLATE_MAX,
  type InvitationBroadcastInfo,
  type InvitationBroadcastResult,
  type InvitationBroadcastTarget,
} from "@ssb/shared";
import { A } from "@solidjs/router";
import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import AreaField from "~/components/AreaField";
import Field from "~/components/Field";
import Kerangka from "~/components/Kerangka";
import { api, ApiError } from "~/lib/api";

const bisaDikirim = (t: InvitationBroadcastTarget) => t.hasWhatsapp && !t.linked;
const hasilLabel: Record<InvitationBroadcastResult["status"], string> = {
  terkirim: "Terkirim",
  gagal: "Gagal",
  tanpa_nomor: "Tanpa nomor",
  sudah_terhubung: "Sudah terhubung",
};

/**
 * Broadcast undangan orang tua lewat WhatsApp (Fonnte): admin memilih siswa, mengubah pesan bila perlu, lalu tiap orang tua
 * menerima tautan undangan sekali pakai miliknya sendiri ke nomor kontak yang tercatat di data siswa.
 */
export default function BroadcastUndangan(props: { onSent?: () => void }) {
  const [info, setInfo] = createSignal<InvitationBroadcastInfo | null>(null);
  const [dipilih, setDipilih] = createSignal<Set<string>>(new Set<string>());
  const [cari, setCari] = createSignal("");
  const [pesan, setPesan] = createSignal(DEFAULT_INVITATION_WA_TEMPLATE);
  const [sibuk, setSibuk] = createSignal(false);
  const [galat, setGalat] = createSignal("");
  const [hasil, setHasil] = createSignal<InvitationBroadcastResult[] | null>(null);

  const muat = async () => {
    const d = await api<InvitationBroadcastInfo>("/invitations/broadcast");
    setInfo(d);
    // Pilihan yang sudah tidak layak (mis. akun orang tua baru terhubung) dibuang.
    const layak = new Set(d.targets.filter(bisaDikirim).map((t) => t.id));
    setDipilih((s) => new Set([...s].filter((id) => layak.has(id))));
  };
  onMount(() => {
    muat().catch((e) => setGalat(e instanceof ApiError ? e.message : "Daftar siswa tidak bisa dimuat. Coba lagi."));
  });

  const tampil = createMemo(() => {
    const q = cari().trim().toLowerCase();
    return (info()?.targets ?? []).filter((t) => !q || t.name.toLowerCase().includes(q) || (t.ageGroup ?? "").toLowerCase().includes(q));
  });
  const layak = createMemo(() => (info()?.targets ?? []).filter(bisaDikirim));
  const tanpaTautan = () => !pesan().includes("{tautan}");
  const tidakDikenal = createMemo(() => {
    const known = new Set<string>(INVITATION_WA_PLACEHOLDERS.map((p) => p.key));
    return [...new Set([...pesan().matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].filter((k) => !known.has(k));
  });

  const ubah = (id: string, on: boolean) =>
    setDipilih((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const pilihSemua = () =>
    setDipilih(
      new Set(
        layak()
          .slice(0, INVITATION_BROADCAST_MAX)
          .map((t) => t.id),
      ),
    );
  const pilihBelumDiundang = () =>
    setDipilih(
      new Set(
        layak()
          .filter((t) => !t.pending)
          .slice(0, INVITATION_BROADCAST_MAX)
          .map((t) => t.id),
      ),
    );

  const kirim = async () => {
    const ids = [...dipilih()];
    if (ids.length === 0) return setGalat("Pilih minimal satu siswa.");
    if (tanpaTautan()) return setGalat("Pesan harus memuat {tautan}.");
    if (!window.confirm(`Kirim undangan WhatsApp ke ${ids.length} orang tua? Tautan lama yang belum dipakai untuk siswa ini akan diganti.`)) return;
    setGalat("");
    setSibuk(true);
    try {
      setHasil(await api<InvitationBroadcastResult[]>("/invitations/broadcast", { method: "POST", body: { playerIds: ids, message: pesan() } }));
      setDipilih(new Set<string>());
      await muat();
      props.onSent?.();
    } catch (e) {
      setGalat(e instanceof ApiError ? e.message : "Tidak bisa terhubung ke server. Coba lagi.");
    } finally {
      setSibuk(false);
    }
  };

  const hitung = (s: InvitationBroadcastResult["status"]) => (hasil() ?? []).filter((r) => r.status === s).length;

  return (
    <section class="master" aria-label="Kirim undangan orang tua lewat WhatsApp">
      <h2>Kirim undangan orang tua lewat WhatsApp</h2>
      <p class="petunjuk">
        Tiap orang tua menerima tautan sekali pakai sendiri (berlaku 7 hari) ke nomor WhatsApp yang tercatat di data siswa. Setelah mendaftar lewat tautan itu,
        akunnya langsung terhubung ke anaknya.
      </p>
      <Show
        when={info()}
        fallback={
          galat() ? (
            <div class="peringatan" role="alert">
              {galat()}
            </div>
          ) : (
            <Kerangka />
          )
        }
      >
        {(d) => (
          <>
            <Show when={!d().hasToken}>
              <div class="peringatan" role="alert">
                Token WhatsApp (Fonnte) belum diisi. Isi dulu di menu <A href="/whatsapp">WhatsApp</A>, lalu kembali ke sini.
              </div>
            </Show>

            <AreaField
              id="pesan-broadcast"
              label="Isi pesan"
              rows={5}
              maxlength={INVITATION_WA_TEMPLATE_MAX}
              value={pesan()}
              onInput={setPesan}
              hint={`Kata yang diisi otomatis: ${INVITATION_WA_PLACEHOLDERS.map((p) => `{${p.key}}`).join(", ")}. {tautan} wajib ada.`}
              error={
                tanpaTautan()
                  ? "Pesan harus memuat {tautan}"
                  : tidakDikenal().length > 0
                    ? `Kata tidak dikenal: ${tidakDikenal()
                        .map((k) => `{${k}}`)
                        .join(", ")}`
                    : undefined
              }
            />
            <Show when={pesan() !== DEFAULT_INVITATION_WA_TEMPLATE}>
              <button type="button" class="tombol tipis tombol-kecil" onClick={() => setPesan(DEFAULT_INVITATION_WA_TEMPLATE)}>
                Kembalikan pesan bawaan
              </button>
            </Show>

            <Field id="cari-broadcast" label="Cari siswa atau KU" autocomplete="off" value={cari()} onInput={setCari} />
            <div class="aksi-baris">
              <button type="button" class="tombol tipis tombol-kecil" onClick={pilihBelumDiundang}>
                Pilih yang belum diundang
              </button>
              <button type="button" class="tombol tipis tombol-kecil" onClick={pilihSemua}>
                Pilih semua yang bisa dikirim
              </button>
              <button type="button" class="tombol tipis tombol-kecil" onClick={() => setDipilih(new Set<string>())}>
                Kosongkan
              </button>
            </div>
            <p class="petunjuk" role="status">
              {dipilih().size} siswa dipilih (maksimal {INVITATION_BROADCAST_MAX} sekali kirim). Siswa tanpa nomor WhatsApp kontak atau yang sudah punya akun
              orang tua tidak bisa dipilih.
            </p>

            <Show when={tampil().length > 0} fallback={<p class="kosong">Tidak ada siswa aktif yang cocok.</p>}>
              <ul class="undangan-daftar">
                <For each={tampil()}>
                  {(t) => (
                    <li>
                      <label class="undangan-info">
                        <span>
                          <input
                            type="checkbox"
                            checked={dipilih().has(t.id)}
                            disabled={!bisaDikirim(t) || (!dipilih().has(t.id) && dipilih().size >= INVITATION_BROADCAST_MAX)}
                            onChange={(e) => ubah(t.id, e.currentTarget.checked)}
                          />{" "}
                          <strong>{t.name}</strong>
                        </span>
                        <span class="petunjuk">
                          {t.ageGroup ?? "Tanpa KU"}
                          {t.guardianName ? `, orang tua: ${t.guardianName}` : ""}
                        </span>
                      </label>
                      <Show
                        when={t.linked}
                        fallback={
                          <Show
                            when={!t.hasWhatsapp}
                            fallback={
                              <Show when={t.pending}>
                                <span class="status-undangan" data-status="menunggu">
                                  Undangan menunggu
                                </span>
                              </Show>
                            }
                          >
                            <span class="status-undangan" data-status="kedaluwarsa">
                              Tanpa nomor
                            </span>
                          </Show>
                        }
                      >
                        <span class="status-undangan" data-status="diterima">
                          Sudah terhubung
                        </span>
                      </Show>
                    </li>
                  )}
                </For>
              </ul>
            </Show>

            <Show when={galat()}>
              <div class="peringatan" role="alert">
                {galat()}
              </div>
            </Show>
            <button class="tombol utama" type="button" disabled={sibuk() || !d().hasToken || dipilih().size === 0} onClick={kirim}>
              {sibuk() ? "Mengirim…" : `Kirim ke ${dipilih().size} orang tua`}
            </button>

            <Show when={hasil()}>
              {(h) => (
                <div role="status">
                  <h3>Hasil pengiriman</h3>
                  <p class="petunjuk">
                    {hitung("terkirim")} terkirim, {hitung("gagal")} gagal, {hitung("tanpa_nomor")} tanpa nomor, {hitung("sudah_terhubung")} sudah terhubung.
                  </p>
                  <ul class="undangan-daftar">
                    <For each={h().filter((r) => r.status !== "terkirim")}>
                      {(r) => (
                        <li>
                          <div class="undangan-info">
                            <strong>{r.name}</strong>
                            <Show when={r.reason}>
                              <span class="petunjuk">{r.reason}</span>
                            </Show>
                          </div>
                          <span class="status-undangan" data-status={r.status === "gagal" ? "kedaluwarsa" : "menunggu"}>
                            {hasilLabel[r.status]}
                          </span>
                        </li>
                      )}
                    </For>
                  </ul>
                </div>
              )}
            </Show>
          </>
        )}
      </Show>
    </section>
  );
}
