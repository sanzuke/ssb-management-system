import { A } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import { createSignal, Show } from "solid-js";
import AuthShell from "~/components/AuthShell";
import Field from "~/components/Field";
import { api } from "~/lib/api";
import { createSubmit } from "~/lib/form";

/** Pendaftaran pemandu bakat (scout). Akun menunggu persetujuan admin SSB sebelum bisa masuk. */
export default function DaftarScout() {
  // Kode SSB dikunci ke akademi ini supaya pendaftar tidak salah memilih SSB.
  const [ssb] = createSignal("family-united");
  const [name, setName] = createSignal("");
  const [email, setEmail] = createSignal("");
  const [password, setPassword] = createSignal("");
  const [konfirmasi, setKonfirmasi] = createSignal("");
  const [whatsapp, setWhatsapp] = createSignal("");
  const [organization, setOrganization] = createSignal("");
  const [licenseNo, setLicenseNo] = createSignal("");
  const [reason, setReason] = createSignal("");
  const [selesai, setSelesai] = createSignal(false);

  const form = createSubmit(async () => {
    if (konfirmasi() !== password()) {
      form.setError("Kata sandi dan konfirmasinya tidak sama.");
      return;
    }
    await api("/public/scouts/register", {
      method: "POST",
      body: {
        ssbSlug: ssb().trim().toLowerCase(),
        name: name(),
        email: email(),
        password: password(),
        whatsapp: whatsapp(),
        organization: organization(),
        licenseNo: licenseNo(),
        reason: reason(),
      },
    });
    setSelesai(true);
  });
  const salah = (k: string) => form.fields()[k] ?? form.fields()[k === "ssb" ? "ssbSlug" : k];

  return (
    <AuthShell gaya="buku">
      <Title>Daftar pemandu bakat · SSB App</Title>
      <Show
        when={!selesai()}
        fallback={
          <>
            <h1>Pendaftaran terkirim</h1>
            <p>Terima kasih. Admin SSB akan memeriksa data Anda. Anda baru bisa masuk setelah akun disetujui; kami tidak mengirim pemberitahuan otomatis, jadi coba masuk lagi beberapa hari lagi atau hubungi admin SSB.</p>
            <A class="tombol utama" href="/masuk">
              Ke halaman masuk
            </A>
          </>
        }
      >
        <h1>Daftar sebagai pemandu bakat</h1>
        <p>Untuk scout klub, agen, atau pemandu bakat independen. Setelah disetujui admin, Anda bisa melihat profil dan statistik talenta muda yang orang tuanya mengizinkan.</p>
        <Show when={form.error()}>
          <div class="peringatan" role="alert">
            {form.error()}
          </div>
        </Show>
        <form class="form" onSubmit={form.submit}>
          <Field
            id="ssb"
            label="Kode SSB"
            required
            disabled
            onInput={() => {}}
            hint="Terisi otomatis: akademi ini."
            value={ssb()}
            error={salah("ssb")}
          />
          <Field id="name" label="Nama lengkap" required minlength={2} maxlength={120} autocomplete="name" value={name()} onInput={setName} error={salah("name")} />
          <Field id="organization" label="Klub, agensi, atau institusi" required minlength={2} maxlength={120} autocomplete="organization" value={organization()} onInput={setOrganization} error={salah("organization")} />
          <Field id="licenseNo" label="Nomor lisensi (jika ada)" maxlength={60} value={licenseNo()} onInput={setLicenseNo} error={salah("licenseNo")} />
          <Field id="whatsapp" label="No. WhatsApp" type="tel" inputmode="tel" required autocomplete="tel" value={whatsapp()} onInput={setWhatsapp} error={salah("whatsapp")} />
          <Field id="email" label="Email" type="email" inputmode="email" required autocomplete="username" value={email()} onInput={setEmail} error={salah("email")} />
          <Field id="password" label="Kata sandi" type="password" bisaLihat required minlength={10} autocomplete="new-password" hint="Minimal 10 karakter." value={password()} onInput={setPassword} error={salah("password")} />
          <Field
            id="konfirmasi"
            label="Konfirmasi kata sandi"
            type="password"
            bisaLihat
            required
            minlength={10}
            autocomplete="new-password"
            value={konfirmasi()}
            onInput={setKonfirmasi}
          />
          <Field id="reason" label="Tujuan mencari talenta (opsional)" maxlength={500} value={reason()} onInput={setReason} error={salah("reason")} />
          <button class="tombol utama" type="submit" disabled={form.busy()}>
            {form.busy() ? "Mengirim…" : "Kirim pendaftaran"}
          </button>
        </form>
        <p class="petunjuk">
          Sudah punya akun? <A href="/masuk">Masuk</A>
        </p>
      </Show>
    </AuthShell>
  );
}
