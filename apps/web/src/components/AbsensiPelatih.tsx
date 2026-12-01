import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import type { AttendanceStatus, CoachAttendanceRoster } from "@ssb/shared";
import { api, ApiError, roleLabel } from "~/lib/api";
import { createSubmit } from "~/lib/form";
import { inisial } from "~/lib/pemain";

const pilihan: { v: AttendanceStatus; label: string; huruf: string }[] = [
  { v: "hadir", label: "Hadir", huruf: "H" },
  { v: "izin", label: "Izin", huruf: "I" },
  { v: "sakit", label: "Sakit", huruf: "S" },
  { v: "alpa", label: "Alpa", huruf: "A" },
];
const labelStatus = (v: AttendanceStatus | undefined) => pilihan.find((o) => o.v === v)?.label ?? "Belum";

/** Daftar staf yang bertugas di sesi ini, dengan kehadiran hadir/izin/sakit/alpa. */
export default function AbsensiPelatih(props: { sessionId: string; userId: string; bisaSemua: boolean }) {
  const [roster, setRoster] = createSignal<CoachAttendanceRoster | null>(null);
  const [marks, setMarks] = createSignal<Record<string, AttendanceStatus>>({});
  const [notes, setNotes] = createSignal<Record<string, string>>({});
  const [dirty, setDirty] = createSignal(false);
  const [saved, setSaved] = createSignal(false);
  const [galatMuat, setGalatMuat] = createSignal("");

  const apply = (r: CoachAttendanceRoster) => {
    setRoster(r);
    setMarks(Object.fromEntries(r.rows.filter((x) => x.status).map((x) => [x.userId, x.status!])));
    setNotes(Object.fromEntries(r.rows.map((x) => [x.userId, x.note ?? ""])));
    setDirty(false);
  };

  onMount(async () => {
    try {
      apply(await api<CoachAttendanceRoster>(`/sessions/${encodeURIComponent(props.sessionId)}/coach-attendance`));
    } catch (e) {
      setGalatMuat(e instanceof ApiError ? e.message : "Daftar pelatih tidak bisa dimuat.");
    }
  });

  const bisaUbah = (userId: string) => props.bisaSemua || userId === props.userId;
  const set = (userId: string, v: AttendanceStatus) => {
    setSaved(false);
    setDirty(true);
    setMarks({ ...marks(), [userId]: v });
  };
  const count = createMemo(() => {
    const c = { hadir: 0, izin: 0, sakit: 0, alpa: 0, belum: 0 };
    for (const r of roster()?.rows ?? []) {
      const s = marks()[r.userId];
      if (s) c[s]++;
      else c.belum++;
    }
    return c;
  });
  const terdata = () => (roster()?.rows.length ?? 0) - count().belum;

  const form = createSubmit(async () => {
    const entries = roster()!
      .rows.filter((x) => bisaUbah(x.userId) && marks()[x.userId])
      .map((x) => ({ userId: x.userId, status: marks()[x.userId]!, note: notes()[x.userId] || null }));
    if (entries.length === 0) return;
    apply(await api<CoachAttendanceRoster>(`/sessions/${props.sessionId}/coach-attendance`, { method: "PUT", body: { entries } }));
    setSaved(true);
  });

  return (
    <Show when={roster()} fallback={<p class="kosong">{galatMuat() || "Memuat daftar pelatih…"}</p>}>
      <p class="petunjuk">Kehadiran staf yang bertugas di KU sesi ini. Anda bisa mengoreksi sampai sesi berlangsung.</p>
      <dl class="rekap-absen" aria-label="Ringkasan kehadiran pelatih">
        <For each={pilihan}>
          {(o) => (
            <div data-v={o.v}>
              <dt>{o.label}</dt>
              <dd>{count()[o.v]}</dd>
            </div>
          )}
        </For>
      </dl>
      <Show when={form.error()}>
        <div class="peringatan" role="alert">
          {form.error()}
        </div>
      </Show>
      <Show when={saved()}>
        <div class="info" role="status">
          Kehadiran pelatih disimpan.
        </div>
      </Show>
      <Show when={roster()!.rows.length > 0} fallback={<p class="kosong">Belum ada pelatih atau staf yang ditugaskan ke KU ini.</p>}>
        <ul class="daftar-absen">
          <For each={roster()!.rows}>
            {(r) => (
              <li class="baris-absen">
                <div class="absen-kepala">
                  <span class="ortu-foto kecil" aria-hidden="true">
                    {inisial(r.name)}
                  </span>
                  <div class="ortu-teks">
                    <span class="nama">{r.name}</span>
                    <span class="petunjuk">{r.staffNo ?? roleLabel[r.role]}</span>
                  </div>
                  <span class="status-ortu" data-status={marks()[r.userId] ?? "belum"}>
                    {labelStatus(marks()[r.userId])}
                  </span>
                </div>
                {/* biome-ignore lint/a11y/useSemanticElements: fieldset merusak tata letak grid tombol */}
                <div class="pilih-status" role="group" aria-label={`Kehadiran ${r.name}`}>
                  <For each={pilihan}>
                    {(o) => (
                      <button
                        type="button"
                        class="status"
                        data-v={o.v}
                        aria-label={o.label}
                        aria-pressed={marks()[r.userId] === o.v}
                        disabled={!bisaUbah(r.userId)}
                        onClick={() => set(r.userId, o.v)}
                      >
                        <span class="huruf" aria-hidden="true">
                          {o.huruf}
                        </span>
                        <span class="kata" aria-hidden="true">
                          {o.label}
                        </span>
                      </button>
                    )}
                  </For>
                </div>
                <label class="catatan-absen">
                  Catatan
                  <input
                    type="text"
                    maxlength={200}
                    disabled={!bisaUbah(r.userId)}
                    value={notes()[r.userId] ?? ""}
                    onInput={(e) => {
                      setNotes({ ...notes(), [r.userId]: e.currentTarget.value });
                      setSaved(false);
                      setDirty(true);
                    }}
                  />
                </label>
              </li>
            )}
          </For>
        </ul>
        <div class="bar-simpan">
          <span aria-live="polite">
            {terdata()} dari {roster()!.rows.length} staf terdata
            <Show when={count().belum > 0}>, {count().belum} belum</Show>
          </span>
          <button class="tombol utama" type="button" disabled={form.busy() || !dirty()} onClick={form.submit}>
            {form.busy() ? "Menyimpan…" : "Simpan kehadiran"}
          </button>
        </div>
      </Show>
    </Show>
  );
}
