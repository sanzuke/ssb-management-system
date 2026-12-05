import { A } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import HalamanDokumen from "~/components/HalamanDokumen";

export default function HapusAkun() {
  return (
    <HalamanDokumen judul="Hapus akun" diperbarui="6 Desember 2026">
      <Title>Hapus akun · SSB App</Title>
      <p>Halaman ini untuk pengguna aplikasi SSB App (Family United) yang ingin menghapus akunnya beserta data yang terkait. Pilih salah satu cara di bawah.</p>

      <h2>Cara 1: lewat aplikasi</h2>
      <ol>
        <li>
          Masuk ke aplikasi, lalu buka tab <strong>Akun</strong>.
        </li>
        <li>
          Ketuk <strong>Hapus akun</strong> di bagian bawah.
        </li>
        <li>Masukkan kata sandi Anda (atau email Anda bila akun hanya memakai Google), lalu konfirmasi.</li>
      </ol>

      <h2>Cara 2: lewat situs web</h2>
      <ol>
        <li>
          <A href="/masuk?lanjut=/akun">Masuk</A> ke akun Anda.
        </li>
        <li>
          Di halaman <A href="/akun">Akun</A>, pilih <strong>Hapus akun saya</strong> dan konfirmasi.
        </li>
      </ol>

      <h2>Cara 3: tidak bisa masuk</h2>
      <p>
        Kirim email ke <a href="mailto:admin@familyunitedfa.com?subject=Hapus%20akun">admin@familyunitedfa.com</a> dengan subjek <strong>Hapus akun</strong>{" "}
        dari alamat email yang terdaftar, dan sebutkan nama lengkap Anda. Kami memverifikasi permintaan itu lalu menghapus akun Anda paling lama 14 hari sejak
        email diterima, dan mengabarkannya lewat email yang sama.
      </p>

      <h2>Yang dihapus</h2>
      <ul>
        <li>Akun, kata sandi, dan semua sesi masuk di semua perangkat.</li>
        <li>Keanggotaan Anda di akademi, nomor WhatsApp, dan foto profil.</li>
        <li>Tautan Anda ke anak sebagai orang tua, dan perangkat yang terdaftar untuk notifikasi.</li>
      </ul>

      <h2>Yang tetap disimpan</h2>
      <ul>
        <li>
          Data siswa (profil, absensi, penilaian, rapor, tagihan) adalah catatan akademi dan tidak ikut terhapus bersama akun orang tua. Untuk menghapus data
          anak, hubungi admin akademi.
        </li>
        <li>Riwayat absensi dan penilaian yang pernah Anda catat sebagai pelatih tetap ada, hanya nama pencatatnya dikosongkan.</li>
      </ul>

      <h2>Perlu diketahui</h2>
      <p>
        Penghapusan akun bersifat permanen dan tidak bisa dibatalkan. Admin yang menjadi satu-satunya admin di suatu akademi harus menunjuk admin lain lebih
        dulu sebelum akunnya dapat dihapus. Ketentuan data lainnya ada di <A href="/privasi">kebijakan privasi</A>.
      </p>
    </HalamanDokumen>
  );
}
