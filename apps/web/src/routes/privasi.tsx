import { A } from "@solidjs/router";
import { Title } from "@solidjs/meta";
import HalamanDokumen from "~/components/HalamanDokumen";

export default function Privasi() {
  return (
    <HalamanDokumen judul="Kebijakan privasi" diperbarui="30 Desember 2026">
      <Title>Kebijakan privasi · SSB App</Title>
      <p>
        Aplikasi SSB App (nama di toko aplikasi: Family United) dipakai pelatih, orang tua, dan pengurus Family United Football Academy untuk mengelola jadwal
        latihan, absensi, penilaian, rapor, pembayaran SPP, dan informasi akademi. Halaman ini menjelaskan data apa yang kami simpan, untuk apa, dan hak Anda
        atas data itu.
      </p>

      <h2>Data yang kami simpan</h2>
      <ul>
        <li>
          <strong>Akun:</strong> nama, alamat email, kata sandi (disimpan dalam bentuk hash, bukan teks asli), peran (pelatih, orang tua, admin, dan
          sebagainya), nomor WhatsApp (opsional), dan foto profil (opsional). Bila Anda masuk dengan Google, kami menerima nama dan email akun Google tersebut.
        </li>
        <li>
          <strong>Data siswa</strong> yang dimasukkan akademi atau orang tua: nama, tanggal lahir, NISN, posisi bermain, tinggi dan berat badan, foto, kelompok
          usia, nama orang tua/wali dan fotonya (untuk keperluan data pertandingan), serta berkas yang diunggah orang tua seperti kartu keluarga, akta
          kelahiran, NISN, ijazah, dan raport sekolah.
        </li>
        <li>
          <strong>Kegiatan latihan:</strong> kehadiran, penilaian, rapor, rencana pengembangan, lencana, dan catatan cedera.
        </li>
        <li>
          <strong>Keuangan akademi:</strong> tagihan SPP, jumlah dan tanggal pembayaran, serta donasi. Kami tidak menyimpan nomor kartu atau data rekening Anda.
        </li>
        <li>
          <strong>Perangkat:</strong> kode notifikasi (token Firebase Cloud Messaging) agar pengingat bisa dikirim ke ponsel Anda, dan alamat IP yang dipakai
          server untuk membatasi permintaan berlebihan.
        </li>
      </ul>

      <h2>Izin di perangkat</h2>
      <ul>
        <li>
          <strong>Kamera:</strong> memindai kode QR kartu siswa (pelatih) dan memotret foto profil. Foto hanya dikirim bila Anda memilih menyimpannya.
        </li>
        <li>
          <strong>Notifikasi:</strong> pengingat jadwal, rapor, dan tagihan. Bisa dimatikan di aplikasi atau di pengaturan perangkat.
        </li>
        <li>
          <strong>Biometrik (sidik jari atau wajah):</strong> dipakai untuk masuk lebih cepat. Pemeriksaannya dilakukan sistem Android; aplikasi tidak pernah
          menerima atau menyimpan data sidik jari atau wajah Anda. Untuk fitur ini, email dan kata sandi disimpan terenkripsi di penyimpanan aman perangkat dan
          dihapus bila Anda mematikan fitur ini.
        </li>
      </ul>

      <h2>Untuk apa data dipakai</h2>
      <p>
        Hanya untuk menjalankan layanan akademi: masuk ke akun, menampilkan jadwal, absensi, penilaian, rapor, dan tagihan, mengirim pengingat, dan menghubungi
        orang tua. Kami tidak menjual data, tidak menampilkan iklan, dan tidak memakai layanan analitik atau pelacak pihak ketiga di aplikasi.
      </p>

      <h2>Siapa yang dapat melihat</h2>
      <ul>
        <li>Data seorang siswa hanya dapat dilihat orang tua siswa itu, pelatih dan koordinator kelompok usianya, dan admin akademi.</li>
        <li>
          Siapa pun yang memindai kode QR di kartu siswa akan membuka halaman verifikasi di situs publik akademi dan dapat melihat foto, umur, kelompok usia,
          dan nama siswa yang disamarkan (contoh: Raf**** Ha***). Ini untuk memastikan kartu itu asli.
        </li>
        <li>Selain itu, situs publik akademi tidak menampilkan data siswa. Nama lengkap, nilai, absensi, dan tagihan tidak pernah tampil di sana.</li>
      </ul>

      <h2>Layanan pihak ketiga</h2>
      <ul>
        <li>
          <strong>Firebase Cloud Messaging (Google)</strong> untuk mengirim notifikasi ke ponsel.
        </li>
        <li>
          <strong>Google Sign-In</strong> bila Anda memilih masuk dengan Google.
        </li>
        <li>
          <strong>Fonnte</strong> (pengiriman WhatsApp) dan layanan email untuk pengingat tagihan serta tautan atur ulang kata sandi, memakai nomor atau email
          yang Anda daftarkan.
        </li>
      </ul>

      <h2>Keamanan dan penyimpanan</h2>
      <p>
        Data dikirim lewat HTTPS dan disimpan di server akademi dengan pembatasan akses per peran dan per akademi. Data disimpan selama akun atau siswa masih
        terdaftar, kecuali Anda meminta penghapusan.
      </p>

      <h2>Hak Anda</h2>
      <ul>
        <li>Melihat dan memperbaiki nama, nomor WhatsApp, dan foto profil sendiri di tab Akun. Perbaikan data siswa dapat diminta ke admin akademi.</li>
        <li>
          Menghapus akun kapan saja, lewat aplikasi atau lewat permintaan email. Caranya dijelaskan di <A href="/hapus-akun">halaman hapus akun</A>.
        </li>
        <li>Meminta salinan atau penghapusan data anak Anda dengan menghubungi admin akademi.</li>
      </ul>

      <h2>Anak-anak</h2>
      <p>
        Aplikasi ini tidak dibuat agar anak membuat akun sendiri. Akun hanya untuk pelatih, orang tua atau wali, dan pengurus. Data siswa dimasukkan oleh
        akademi atau orang tua yang bersangkutan.
      </p>

      <h2>Perubahan kebijakan</h2>
      <p>Bila kebijakan ini berubah, tanggal pembaruan di bagian atas halaman ikut diperbarui.</p>

      <h2>Kontak</h2>
      <p>
        Pertanyaan tentang data pribadi: <a href="mailto:admin@familyunitedfa.com">admin@familyunitedfa.com</a>.
      </p>
    </HalamanDokumen>
  );
}
