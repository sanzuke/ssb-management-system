import { A } from "@solidjs/router";
import type { JSX } from "solid-js";

/** Kerangka halaman teks publik (kebijakan privasi, hapus akun): tanpa menu aplikasi, terbuka tanpa login. */
export default function HalamanDokumen(props: { judul: string; diperbarui: string; children: JSX.Element }) {
  return (
    <div class="buku">
      <main class="dokumen">
        <header class="dokumen-kepala">
          <img src="/logo.png" alt="" width="44" height="53" />
          <p class="dokumen-merek">Family United Football Academy</p>
          <h1>{props.judul}</h1>
          <p class="dokumen-tanggal">Terakhir diperbarui: {props.diperbarui}</p>
        </header>
        {props.children}
        <nav class="dokumen-kaki" aria-label="Halaman lain">
          <A href="/privasi">Kebijakan privasi</A>
          <A href="/hapus-akun">Hapus akun</A>
          <A href="/masuk">Masuk</A>
        </nav>
      </main>
    </div>
  );
}
