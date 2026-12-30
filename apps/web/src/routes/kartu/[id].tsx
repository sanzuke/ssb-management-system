import { A, useNavigate, useParams } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import { createSignal, onMount, Show } from "solid-js";
import KepalaHalaman from "~/components/KepalaHalaman";
import QrCode from "~/components/QrCode";
import { api, ApiError, getMe, type Me } from "~/lib/api";
import FotoPemain from "~/components/FotoPemain";
import Memuat from "~/components/Memuat";
import { posisiLabel, statusLabel, type PlayerDetail } from "~/lib/pemain";

type ProfilSsb = { name: string; address: string | null; logoV: string | null; verifyUrl: string | null };

export default function KartuPemain() {
  const nav = useNavigate();
  const p = useParams<{ id: string }>();
  const [me, setMe] = createSignal<Me | null>(null);
  const [pl, setPl] = createSignal<PlayerDetail | null>(null);
  const [missing, setMissing] = createSignal(false);
  const [error, setError] = createSignal("");
  const [profil, setProfil] = createSignal<ProfilSsb | null>(null);
  // QR baru digambar setelah profil selesai dimuat (atau gagal), supaya kartu tidak tercetak dengan alamat sementara.
  const [qrSiap, setQrSiap] = createSignal(false);

  onMount(async () => {
    const m = await getMe().catch(() => null);
    if (!m) return nav("/masuk", { replace: true });
    if (!m.active) return nav("/", { replace: true });
    setMe(m);
    // Logo dan alamat hanya hiasan kartu; bila gagal dimuat kartu tetap tampil dengan nama SSB.
    api<ProfilSsb>("/ssb/profile")
      .then(setProfil, () => {})
      .finally(() => setQrSiap(true));
    try {
      setPl(await api<PlayerDetail>(`/players/${encodeURIComponent(p.id)}`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setMissing(true);
      else setError("Kartu tidak bisa dimuat. Muat ulang halaman.");
    }
  });

  // Isi QR = halaman verifikasi di landing, terbuka untuk siapa pun dengan nama tersamar. Bila situs SSB belum terbit,
  // dipakai alamat profil di aplikasi (perlu login). Pemindai absensi di aplikasi pelatih membaca keduanya.
  const url = () => (profil()?.verifyUrl ? `${profil()!.verifyUrl}/${p.id}` : `${location.origin}/pemain/${p.id}`);

  return (
    <Show when={me()} fallback={<Memuat halaman />}>
      <Title>Kartu siswa · SSB App</Title>
      <main class="halaman">
        <Show when={error()}>
          <div class="peringatan" role="alert">
            {error()}
          </div>
        </Show>
        <Show when={missing()}>
          <h1>Kartu tidak ditemukan</h1>
          <p>Siswa ini tidak ada, atau bukan bagian dari KU atau anak yang bisa Anda akses.</p>
          <A class="tombol" href="/pemain">
            Ke daftar siswa
          </A>
        </Show>
        <Show when={pl()}>
          {(d) => (
            <>
              <KepalaHalaman chip="Kartu siswa" judul={`Kartu ${d().fullName}`} sub="Tunjukkan kode QR ke pelatih saat tiba di lapangan." />
              <div class="idc-wrap">
              <article class="idc" aria-label={`Kartu siswa ${d().fullName}`}>
                <header class="idc-kop">
                  <Show when={profil()?.logoV}>
                    <span class="idc-logo">
                      <img src={`/api/ssb/logo?v=${profil()!.logoV}`} alt="" />
                    </span>
                  </Show>
                  <div>
                    <span class="idc-ssb">{profil()?.name || me()!.active!.ssbName}</span>
                    <span class="idc-jenis">Official player card</span>
                    <Show when={profil()?.address}>
                      <span class="idc-alamat">{profil()!.address}</span>
                    </Show>
                  </div>
                </header>
                <div class="idc-badan">
                  <FotoPemain id={d().id} nama={d().fullName} photoV={d().photoV} ukuran="potret" />
                  <div class="idc-data">
                    <span class="idc-label-resmi">Kartu pemain resmi</span>
                    <strong class="idc-nama">{d().fullName}</strong>
                    <span class="idc-no">{d().memberNo ?? "Belum ada nomor"}</span>
                    <dl>
                      <div>
                        <dt>Kelompok usia</dt>
                        <dd>{d().ageGroup?.name ?? "-"}</dd>
                      </div>
                      <div>
                        <dt>Posisi</dt>
                        <dd>{d().position ? posisiLabel[d().position!] : "-"}</dd>
                      </div>
                      <div>
                        <dt>NISN</dt>
                        <dd>{d().nisn ?? "-"}</dd>
                      </div>
                      <div>
                        <dt>Status</dt>
                        <dd>{statusLabel[d().status]}</dd>
                      </div>
                    </dl>
                  </div>
                  <div class="idc-qr">
                    <Show when={qrSiap()}>
                      <QrCode value={url()} label={`Kode QR ${d().fullName}, nomor anggota ${d().memberNo ?? "belum ada"}`} />
                    </Show>
                    <span>Scan untuk verifikasi</span>
                  </div>
                </div>
                <footer class="idc-kaki">{location.host}</footer>
              </article>
              </div>
              <p class="petunjuk idc-ket">Tunjukkan kartu ke pelatih saat tiba di lapangan. {profil()?.verifyUrl ? "Kode QR membuka halaman verifikasi di situs akademi. Siapa pun yang memindainya hanya melihat foto, umur, kelompok usia, dan nama yang disamarkan." : "Kode QR membuka profil siswa, dan hanya akun yang berhak yang bisa melihat isinya."}</p>
              <div class="kartu-aksi">
                <button class="tombol utama" type="button" onClick={() => window.print()}>
                  Cetak kartu
                </button>
                <A class="tombol utama-rumput" href={`/pemain/${d().id}`}>
                  Lihat profil
                </A>
              </div>
            </>
          )}
        </Show>
      </main>
    </Show>
  );
}
