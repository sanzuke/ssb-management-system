# Matriks izin

Dibuat dari `packages/shared/src/index.ts` (`permissions`) oleh `bun run docs:izin`; jangan diedit tangan, test akan gagal bila tidak sinkron.
Endpoint dijaga dengan `requirePermission(<izin>)`. Pembatasan data per baris (pelatih hanya KU yang ditugaskan, orang tua hanya anaknya) ditegakkan di query dan RLS, bukan di sini.

| Izin | Keterangan | admin_ssb | pelatih | korlas | orang_tua | scout | official | manager | medis |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `user.list` | Melihat daftar anggota SSB | ya | - | - | - | - | - | - | - |
| `invitation.create` | Membuat tautan undangan | ya | - | - | - | - | - | - | - |
| `fee.manage` | Mengatur tarif SPP, membuat tagihan, dan mencatat atau mengoreksi pembayaran | ya | - | - | - | - | - | - | - |
| `invoice.read` | Melihat tagihan SPP dan riwayat pembayarannya (orang tua: anaknya; manager: seluruh SSB) | ya | - | - | ya | - | - | ya | - |
| `member.reset_password` | Membuat tautan reset kata sandi untuk anggota SSB (akun yang hanya anggota SSB ini) | ya | - | - | - | - | - | - | - |
| `member.manage` | Melihat anggota beserta kontaknya, mengubah nama, kontak, dan peran, serta mengeluarkan anggota dari SSB | ya | - | - | - | - | - | - | - |
| `invitation.manage` | Melihat daftar undangan, mencabut, dan membuat ulang tautan yang belum diterima | ya | - | - | - | - | - | - | - |
| `master.read` | Melihat KU, periode, dan lokasi | ya | ya | ya | - | - | ya | ya | ya |
| `master.write` | Mengubah KU, periode, dan lokasi | ya | - | - | - | - | - | - | - |
| `player.read` | Melihat siswa (pelatih, korlas, official, manager, dan medical staff: KU yang ditugaskan; orang tua: anaknya) | ya | ya | ya | ya | - | ya | ya | ya |
| `player.write` | Menambah dan mengubah siswa | ya | - | - | - | - | - | - | - |
| `player.photo` | Mengunggah dan menghapus foto siswa (pelatih dan korlas: KU yang ditugaskan; orang tua: anaknya) | ya | ya | ya | ya | - | - | - | - |
| `document.read` | Melihat berkas siswa: kartu keluarga, akta kelahiran, NISN, ijazah, raport (orang tua: anaknya). Data pribadi keluarga, tidak untuk pelatih dan korlas | ya | - | - | ya | - | - | - | - |
| `player.export` | Membuat PDF data siswa untuk pendaftaran pertandingan (termasuk KK, akta kelahiran, NISN, dan ijazah) | ya | - | - | - | - | - | - | - |
| `document.write` | Mengunggah, mengganti, dan menghapus berkas siswa (orang tua: anaknya) | ya | - | - | ya | - | - | - | - |
| `attendance.record` | Mencatat absensi latihan | ya | ya | ya | - | - | - | ya | - |
| `attendance.read` | Melihat absensi (orang tua: anaknya) | ya | ya | ya | ya | - | ya | ya | - |
| `coach_attendance.read` | Melihat absensi pelatih dan staf yang ditugaskan ke KU sesi | ya | ya | ya | - | - | ya | ya | ya |
| `coach_attendance.record` | Mencatat dan mengoreksi absensi pelatih (pelatih: hanya dirinya sendiri) | ya | ya | - | - | - | - | - | - |
| `coach_attendance.recap` | Melihat dan mengunduh (Excel, PDF) rekap kehadiran seluruh pelatih dan staf SSB, tanpa batas KU penugasan | ya | - | - | - | - | - | - | - |
| `assessment.write` | Mengisi penilaian siswa dan rencana pengembangannya | ya | ya | - | - | - | - | - | - |
| `assessment.read` | Melihat penilaian dan rencana pengembangan (orang tua: anaknya, setelah terbit) | ya | ya | ya | ya | - | - | - | - |
| `squad.read` | Melihat tabel skuad: rating, enam aspek, dan tren seluruh siswa yang boleh dilihat (pelatih dan korlas: KU yang ditugaskan), termasuk penilaian yang belum terbit | ya | ya | ya | - | - | ya | ya | - |
| `badge.read` | Melihat lencana siswa (orang tua: anaknya) | ya | ya | ya | ya | - | - | - | - |
| `badge.write` | Memberi dan mencabut lencana siswa (pelatih: KU yang ditugaskan) | ya | ya | - | - | - | - | - | - |
| `injury.read` | Melihat catatan cedera siswa (pelatih dan korlas: KU yang ditugaskan; orang tua: anaknya). Data kesehatan anak | ya | ya | ya | ya | - | - | - | ya |
| `injury.write` | Mencatat cedera, mengubah perkiraan pulih dan catatannya, dan menandai pulih (pelatih: KU yang ditugaskan) | ya | ya | - | - | - | - | - | ya |
| `session.manage` | Menjadwalkan, mengubah, dan menghapus sesi latihan | ya | - | - | - | - | - | - | - |
| `guardian.sessions` | Portal orang tua: jadwal KU anak sendiri beserta status kehadiran anak, tanpa daftar siswa lain (admin tidak punya anak, jadi daftarnya kosong) | ya | - | - | ya | - | - | - | - |
| `absence.request` | Mengajukan izin atau sakit untuk latihan anak sendiri lewat aplikasi (hanya orang tua; admin tidak punya anak, jadi tidak memegang izin ini) | - | - | - | ya | - | - | - | - |
| `session.read` | Melihat jadwal sesi latihan (selain admin: KU yang ditugaskan) | ya | ya | ya | - | - | ya | ya | - |
| `assignment.manage` | Menugaskan pelatih, korlas, official, manager, dan medical staff ke KU per periode | ya | - | - | - | - | - | - | - |
| `report.publish` | Menerbitkan rapor ke orang tua (wewenang korlas: menunggu keputusan) | ya | - | ya | - | - | - | - | - |
| `site.manage` | Menyunting draf konten landing page akademi dan menerbitkannya | ya | - | - | - | - | - | - | - |
| `talent.read` | Melihat daftar talenta muda (siswa yang disetujui orang tua dan diterbitkan admin) dan statistiknya, tanpa data pribadi keluarga | ya | - | - | - | ya | - | - | - |
| `talent.interest` | Menandai ketertarikan pada talenta muda; admin yang meneruskannya ke orang tua | - | - | - | - | ya | - | - | - |
| `talent.manage` | Menerbitkan siswa ke daftar talenta, menyetujui atau menolak pemandu bakat, dan menindaklanjuti ketertarikan | ya | - | - | - | - | - | - | - |
| `talent.consent` | Memberi atau mencabut persetujuan agar anak tampil di daftar talenta muda (anaknya) | - | - | - | ya | - | - | - | - |
| `talent.status` | Melihat status persetujuan dan penerbitan talenta seorang siswa (orang tua: anaknya) | ya | - | - | ya | - | - | - | - |
| `news.read` | Membaca berita akademi di aplikasi (artikel yang sudah terbit) | ya | ya | ya | ya | - | ya | ya | ya |
| `post.write` | Menulis artikel untuk landing page, mengunggah gambarnya, dan menerbitkan artikel sendiri (admin SSB: semua artikel) | ya | ya | ya | - | - | - | - | - |
| `mailbox.manage` | Membuat, mereset sandi, dan menghapus kotak surat email akademi di server | ya | - | - | - | - | - | - | - |
| `merchandise.manage` | Mengelola produk merchandise dan pesanan penjualan | ya | - | - | - | - | - | - | - |
| `calendar.read` | Melihat kalender akademi: pertandingan, acara, dan libur | ya | ya | ya | ya | - | ya | ya | ya |
| `calendar.manage` | Menambah, mengubah, dan menghapus kegiatan di kalender akademi, termasuk menandainya tampil di landing page | ya | - | - | - | - | - | - | - |
| `fundraising.read` | Melihat kampanye donasi yang aktif atau selesai, dana terkumpul, dan sumbangan yang sudah diterima (nama donatur anonim disembunyikan) | ya | ya | ya | ya | - | - | - | - |
| `fundraising.pledge` | Menyumbang atau menjadi sponsor pada kampanye yang aktif; sumbangan menunggu konfirmasi admin | ya | ya | ya | ya | - | - | - | - |
| `fundraising.manage` | Membuat dan mengubah kampanye donasi, mengonfirmasi atau menolak sumbangan, dan mencatat sumbangan di luar aplikasi | ya | - | - | - | - | - | - | - |
| `mvi.read` | Melihat indeks nilai siswa (admin, pelatih, korlas: angka dan rincian, pelatih dan korlas untuk KU yang ditugaskan; orang tua: hanya kategori anaknya, setelah penilaian periode itu terbit) | ya | ya | ya | ya | - | - | - | - |
| `mvi.write` | Mengisi statistik laga dan tes kebugaran siswa, dan menghitung ulang indeks nilai (pelatih: KU yang ditugaskan) | ya | ya | - | - | - | - | - | - |
| `trial.convert` | Menjadikan pendaftar trial menjadi siswa dan membuat tautan undangan untuk orang tua | ya | - | - | - | - | - | - | - |
| `trial.manage` | Melihat pendaftar trial dari landing page dan mengubah statusnya | ya | - | - | - | - | - | - | - |
