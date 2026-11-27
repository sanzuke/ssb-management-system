import type { AttendanceStatus, PlayerAttendance } from "@ssb/shared";
import { createResource, For, Show } from "solid-js";
import { api } from "~/lib/api";
import { tanggal } from "~/lib/pemain";

const label: Record<AttendanceStatus, string> = { hadir: "Hadir", izin: "Izin", sakit: "Sakit", alpa: "Alpa" };
const koma = (n: number) => String(n).replace(".", ",");

/**
 * Kehadiran latihan satu siswa pada periode yang sedang tampil di profil (kosong = semua periode).
 * Persentase = hadir / sesi yang absensinya tercatat; sesi tanpa catatan tidak dihitung.
 */
export default function KehadiranPemain(props: { playerId: string; periodId: string | null }) {
  const [data] = createResource(
    () => ({ id: props.playerId, periode: props.periodId ?? "" }),
    ({ id, periode }) => api<PlayerAttendance>(`/players/${encodeURIComponent(id)}/attendance${periode ? `?periodId=${encodeURIComponent(periode)}` : ""}`).catch(() => null),
  );
  return (
    <section class="panel-nilai panel-kehadiran" aria-label="Kehadiran latihan">
      <div class="panel-kepala">
        <div>
          <h2>Kehadiran latihan</h2>
          <p class="petunjuk">{data()?.period ? `Periode ${data()!.period!.name}` : "Semua periode"}. Dicatat pelatih saat latihan, termasuk dari pindai kartu QR.</p>
        </div>
      </div>
      <Show when={data()} fallback={<p class="kosong">{data.loading ? "Memuat kehadiran…" : "Kehadiran tidak bisa dimuat."}</p>}>
        {(d) => (
          <Show when={d().recorded > 0} fallback={<p class="kosong">Belum ada absensi tercatat{d().period ? " pada periode ini" : ""}.</p>}>
            <div class="hadir-ringkas">
              <div class="hadir-persen">
                <strong>{koma(d().percent ?? 0)}%</strong>
                <span>hadir dari {d().recorded} sesi</span>
              </div>
              <dl class="hadir-hitung">
                <For each={["hadir", "izin", "sakit", "alpa"] as const}>
                  {(k) => (
                    <div>
                      <dt>{label[k]}</dt>
                      <dd>{d()[k]}</dd>
                    </div>
                  )}
                </For>
              </dl>
            </div>
            <ul class="hadir-riwayat">
              <For each={d().recent}>
                {(r) => (
                  <li>
                    <span>
                      {tanggal(r.sessionDate)}
                      {r.startTime ? ` · ${r.startTime}` : ""}
                    </span>
                    <span class="status-ortu" data-status={r.status}>
                      {label[r.status]}
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        )}
      </Show>
    </section>
  );
}
