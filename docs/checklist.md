# Checklist pengerjaan

Daftar kerja terukur untuk MVP (fase 1) dan fondasinya. Tiap butir punya kriteria selesai yang bisa diperiksa. Centang `[x]` hanya bila kriterianya terpenuhi dan terbukti (test lolos, endpoint dicoba, atau dokumen ada). Hitung kemajuan dengan `bun run progress`.

Butir bertanda **(butuh keputusan)** terhambat oleh pertanyaan terbuka di `docs/rancangan.md`.

## A. Fondasi

- [x] Dokumen rancangan lengkap (visi, scope, modul, model data, roadmap, tech stack)
- [x] Repo GitHub dan konvensi checkpoint (`docs/checkpoints.md`)
- [x] Keputusan stack: Hono + Bun (backend), SolidStart (frontend), PostgreSQL + Drizzle
- [x] Benchmark backend dan frontend tersimpan di `tools/bench`
- [x] Monorepo Bun workspaces: `apps/api`, `apps/web`, `packages/shared`, `packages/db`
- [x] `bun run typecheck`, `test`, `build` lolos di semua paket
- [x] Skema inti: ssb, app_user, age_group, period, player, player_guardian, coach_assignment, training_session, attendance
- [x] RLS aktif dan dipaksa di semua tabel; 6 test isolasi tenant lolos
- [ ] CI (GitHub Actions): typecheck + test + build tiap push, dengan service PostgreSQL untuk test RLS (workflow sudah ditulis di `tools/ci/ci.yml` dan alurnya disimulasikan lokal; belum aktif karena token sesi tidak boleh mendorong ke `.github/workflows`, dan belum pernah berjalan di GitHub)
- [x] Lint dan format (satu perintah `bun run lint`, Biome; lolos lokal, masuk workflow CI)
- [x] Konfigurasi lingkungan: validasi env saat start (gagal bila `DATABASE_URL` kosong)
- [x] Logging terstruktur dan penanganan error seragam di API (format error baku di `packages/shared`)
- [ ] Docker Compose untuk pengembangan lokal (PostgreSQL + API + web), `docker compose up` cukup untuk mulai (berkas sudah ditulis dan sintaksnya valid; belum dijalankan karena lingkungan sesi tidak punya Docker daemon)

## B. Akun dan tenant

- [x] Putuskan identitas pengguna: akun global (`account`) dengan keanggotaan per SSB (`app_user`); satu akun bisa menjadi anggota beberapa SSB
- [ ] Jalur admin platform untuk membuat SSB baru tanpa konteks tenant
- [x] Daftar SSB baru: membuat akun + SSB + admin pertama dalam satu transaksi (test); akun yang sudah ada bisa membuat SSB tambahan
- [x] Autentikasi: login, sesi aman (cookie HttpOnly, hash token di database, argon2id), logout, ganti kata sandi (test)
- [x] Lupa dan reset kata sandi: tautan sekali pakai (hash di DB; 1 jam lewat email SMTP opsional, 24 jam bila dibuat admin atau lewat `bun run auth:reset`), sesi akun dicabut setelah reset, jawaban lupa-sandi seragam dan dijarangkan; admin tidak bisa mereset akun yang juga anggota SSB lain (test)
- [x] Middleware tenant: `ssb_id` dari sesi, bukan dari input klien (test: input `ssbId` palsu diabaikan)
- [x] Guard role untuk empat role; matriks izin tertulis (`docs/izin.md`, dibuat dari kode) dan diuji per endpoint (test per role; test gagal bila ada endpoint tanpa penjaga)
- [x] Undang pelatih, korlas, dan orang tua lewat tautan sekali pakai yang kedaluwarsa dalam 7 hari; undangan orang tua langsung menghubungkan ke pemain (test)
- [x] Kelola anggota (admin): daftar bersaring dan cari, ubah nama, WhatsApp, dan peran dengan penjaga (peran sendiri, orang tua berkaitan anak, penugasan KU), keluarkan anggota, tautan reset kata sandi; test
- [x] Kelola undangan di web (admin): buat, daftar dengan status (menunggu, diterima, kedaluwarsa), cabut, buat ulang tautan, salin dan kirim lewat WhatsApp manual; test API
- [x] Login dan daftar dengan Google (OIDC, authorization code + PKCE, `email_verified` wajib, tanpa tautan otomatis lewat email); diuji dengan penyedia Google tiruan
- [ ] Uji alur Google sungguhan: kredensial OAuth dari Google Cloud diisi di env, lalu coba daftar, login, dan terima undangan dari browser
- [ ] Tautkan Google ke akun kata sandi (dan sebaliknya) dari pengaturan akun
- [x] Penghapusan akun: akun menghapus diri sendiri dengan konfirmasi kata sandi (atau email untuk akun Google), ditolak bila satu-satunya admin di suatu SSB; keanggotaan, penugasan, dan kaitan anak ikut lepas sementara riwayat tetap (pencatat dikosongkan, migrasi 0017); test
- [ ] Kirim tautan undangan lewat WhatsApp otomatis (fase 2; fase 1 admin menyalin tautan)
- [x] Layar login (tombol Google + email), halaman terima undangan, pemilih SSB, dan pengaturan akun di web, nyaman di layar 360 px

## C. Master data

- [x] CRUD KU (nama, rentang usia) dengan validasi rentang tidak tumpang tindih (409 `age_overlap`, kunci advisory per SSB; test)
- [x] CRUD periode (musim atau semester) dengan validasi tanggal
- [x] CRUD lokasi latihan
- [x] Layar admin untuk ketiganya di web

## D. Pemain dan pelatih

- [x] CRUD pemain: biodata, posisi, sekolah, status; nomor anggota otomatis dan unik per SSB (penghitung atomik per SSB; test serentak)
- [x] Data siswa mengikuti lembar data SSB: ID siswa (boleh diisi sendiri), NISN, tempat lahir, nama orang tua dan WhatsApp, status berkas KK dan akta, tinggi, berat, catatan medis, no. punggung, ukuran jersey dan sepatu (migrasi 0024); validasi rentang, keunikan ID dan NISN per SSB; test API; formulir dibagi bagian dan dicoba di 390 px. Kolom Kelompok Usia dan Posisi memakai KU dan posisi yang sudah ada
- [x] Riwayat perubahan KU dan status tersimpan (tabel riwayat + test)
- [x] Unggah, ganti, dan hapus foto pemain: disimpan di folder lokal (`UPLOAD_DIR`), JPG/PNG/WebP maksimal 2 MB, tipe dicek dari isi berkas, dibaca hanya lewat API dengan batas data per role (test); tampil di tabel, profil, kartu, dan portal orang tua. Orang tua boleh mengunggah dan menghapus foto anaknya sendiri
- [x] Berkas siswa (migrasi 0034): kartu keluarga, akta kelahiran, NISN, dan raport (PDF, JPG, PNG, atau WebP, maksimal 5 MB; tipe dicek dari isi); selain raport, unggahan baru menggantikan yang lama; raport boleh banyak dengan keterangan wajib (maksimal 12); hanya admin SSB dan orang tua anaknya yang bisa melihat dan mengunggah, pelatih dan korlas tidak (data pribadi keluarga); kartu "Berkas siswa" di profil siswa; test API untuk isi berkas, batas, peran, dan isolasi SSB; dicoba di browser. Masih terbuka: pindah penyimpanan ke S3-compatible bila SSB banyak (saat ini folder lokal), status berkas otomatis dari unggahan (kolom `document_status` masih diisi admin)
- [x] Formulir **Tambah siswa** memuat bagian "Unggah berkas (boleh nanti)": foto, kartu keluarga, akta kelahiran, NISN, dan satu raport (dengan keterangan) bisa dipilih sekalian; diunggah setelah siswa tersimpan, dan bila ada yang gagal siswa tetap tersimpan dengan daftar berkas yang gagal serta tombol ke profilnya; tipe dan ukuran dicek di layar sebelum dikirim; dicoba di browser sampai berkas muncul di profil. Berkas siswa yang sudah ada tetap diunggah dari kartu "Berkas siswa" di profil
- [ ] Persetujuan orang tua untuk foto dan dokumen tercatat
- [x] Hubungkan orang tua ke satu atau beberapa anak (lewat undangan atau manual oleh admin)
- [x] Penugasan pelatih dan korlas ke KU per periode, API dan layar admin (profil pelatih memakai nama anggota; kontak dan lisensi menyusul bila dibutuhkan)
- [x] Pelatih hanya melihat pemain di KU yang ditugaskan pada periode berjalan (test: KU lain 404, daftar kosong tanpa penugasan; korlas sama, orang tua hanya anaknya)
- [x] Layar daftar, detail, dan formulir pemain di web; pencarian dan filter KU (dicoba di 360 px, termasuk tampilan pelatih)
- [x] Impor siswa dari CSV (`/pemain/impor`, `POST /players/import`): judul kolom lembar SSB dikenali (urutan bebas), tanggal `21-Jan-14`, KU `U-12`, posisi bahasa Indonesia, WhatsApp tanpa nol; diperiksa dulu (dry run), baris gagal dilaporkan dengan nomor baris, baris sah tetap tersimpan; maksimal 500 baris; test pemetaan dan API; dicoba di browser

## E. Latihan dan absensi

- [x] Jadwal latihan: buat, ubah, hapus; jadwal berulang mingguan (API + layar admin; pelatih melihat KU-nya)
- [x] Endpoint absensi massal per sesi (satu permintaan untuk satu KU; boleh diulang untuk koreksi; sesi yang belum berlangsung ditolak)
- [x] Pelatih hanya bisa mengisi absensi KU yang ditugaskan (test: KU lain 404; admin boleh semua)
- [ ] Layar absensi sekali ketuk: 20 pemain terisi dalam kurang dari 60 detik pada uji di HP (layar sudah jadi dan lolos e2e di 360 px; butuh uji manusia di HP untuk kriteria waktu)
- [x] Rekap kehadiran per pemain dan per periode (API + layar; persentase diuji terhadap data uji; pelatih hanya KU-nya, orang tua hanya anaknya)
- [ ] Absensi dengan scan QR dari kamera browser

## F. Assessment dan rapor

- [x] Putuskan skala nilai dan frekuensi assessment: skala 1 sampai 10 (diputuskan pemilik); frekuensi: satu penilaian per pemain per periode, boleh diperbarui (asumsi kerja, bisa diubah)
- [ ] Putuskan rujukan indikator dan pelibatan pelatih berlisensi **(butuh keputusan)**
- [x] Tabel indikator, assessment, skor, dan jejak skor (migrasi 0012 + RLS + test); development plan dikerjakan di butir tersendiri di bawah
- [x] Template indikator per KU (aspek, indikator, skala): API dan layar admin (usulan awal 16 indikator, tambah, nonaktifkan, hapus bila belum dipakai); lolos e2e 360 px
- [x] Input penilaian per pemain per periode; skor di luar skala ditolak (test: 0, 11, -1, 5,5, teks, null ditolak; 1 dan 10 sah; juga dijaga CHECK di database)
- [x] Jejak perubahan skor (siapa, kapan, nilai lama dan baru; test)
- [x] Layar input penilaian ramah sentuh di HP (tombol skor 1-10 setinggi 48 px, simpan di bar bawah; pelatih menilai, admin dan korlas menerbitkan, orang tua membaca; lolos e2e 360 px; uji waktu isi di HP oleh manusia belum)
- [x] Grafik perkembangan dan radar chart per pemain (SVG sendiri, tanpa pustaka; radar butuh minimal 3 aspek terisi; lolos e2e 360 px, tabel angka tersedia)
- [x] Development plan per pemain per periode (migrasi 0013 + RLS; maksimal 8 butir: area, aspek, target, catatan; pelatih dan admin menulis, korlas membaca, orang tua membaca setelah penilaian periode itu terbit; ikut di rapor PDF; lolos tes dan e2e 360 px)
- [x] Rapor PDF dari HTML dengan Playwright di Node; satu rapor selesai dalam kurang dari 10 detik (terukur 1,3 sampai 1,4 dtk di e2e; isi: identitas, rata-rata, radar, skor per indikator, kehadiran periode, catatan; memuat rencana pengembangan; Node 22 di sesi ini, produksi Node 24)
- [ ] Wewenang Korlas atas rapor diputuskan dan diterapkan **(butuh keputusan)**

## G. Portal orang tua dan kartu pemain

- [x] Orang tua hanya melihat data anak sendiri (test: anak, sesi, roster absensi, dan rekap anak orang lain ditolak atau tidak muncul)
- [ ] Halaman beranda orang tua: jadwal, absensi, rapor (jadwal dan kehadiran sudah jadi dan lolos e2e 360 px; rapor sudah bisa diunduh dari halaman penilaian, tetapi beranda belum menampilkan ringkasan rapor)
- [x] Unduh rapor PDF dari portal (orang tua hanya yang terbit dan hanya anaknya; e2e mengunduh dan membaca isi PDF)
- [x] Kartu pemain digital dengan QR (nomor anggota, KU, posisi, status); QR dibaca dengan decoder kamera di e2e dan menunjuk profil pemain; kartu anak lain tertutup
- [ ] PWA dapat dipasang di layar HP (manifest, ikon, uji pasang di Android)

## H. Kualitas dan keamanan

- [ ] Uji end-to-end alur utama dengan Playwright: daftar SSB, tambah pemain, absen, nilai, lihat rapor sebagai orang tua
- [ ] Uji beban dasar pada API (target ditetapkan bersama pilot)
- [ ] Audit akses: tiap endpoint punya test untuk role yang tidak berhak
- [ ] Pembatasan laju (rate limit) pada login dan undangan
- [ ] Header keamanan dan CORS dikonfigurasi
- [ ] Tinjauan aspek hukum UU Pelindungan Data Pribadi untuk data anak
- [ ] Cadangan `pg_dump` terjadwal dan uji pemulihan tercatat

## I. Rilis dan pilot

- [ ] Server produksi (VPS), Docker Compose, Caddy atau Nginx, HTTPS
- [ ] Node 24 untuk web dan worker PDF; versi dikunci
- [ ] Pilih satu SSB percontohan dan tetapkan kriteria keberhasilan pilot **(butuh keputusan)**
- [ ] Data nyata pilot dimuat (impor CSV) dan dipakai satu siklus latihan penuh
- [ ] Umpan balik pelatih dan orang tua dicatat; daftar perbaikan diprioritaskan
- [ ] Kriteria lanjut ke fase 2 ditetapkan **(butuh keputusan)**

## J. Fase 2: tagihan SPP

Detail di `docs/spp.md`. Dikerjakan lebih awal dari rencana karena SSB percontohan membutuhkannya.

- [x] Tarif SPP per KU (admin), tagihan bulanan per pemain dibuat idempoten, status dihitung (belum, sebagian, lunas, dibatalkan, terlambat menurut tanggal WIB); test
- [x] Catat pembayaran (sebagian atau penuh) dan batalkan tagihan; orang tua hanya melihat tagihan anaknya; test
- [x] Pengingat jatuh tempo lewat WhatsApp: daftar tunggakan, pesan siap kirim (tautan wa.me), penanda sudah diingatkan dan jumlah pengingat; test
- [x] SPP di dasbor admin: panel bulan berjalan, tindakan, pintasan; banner tagihan di portal orang tua
- [x] Pengaturan SPP di server: tanggal jatuh tempo bawaan, templat pesan bersama, info rekening, jeda pengingat (tab Pengaturan); test
- [x] Tarif khusus per pemain (keringanan atau saudara kandung); tarif 0 berarti tidak ditagih; test
- [x] Ubah nominal tagihan yang sudah dibuat; tagihan yang dibatalkan bisa dibuat ulang; test
- [x] Pengiriman WhatsApp lewat Fonnte: token API disimpan terenkripsi di server, periksa token dan profil perangkat, pesan uji, dan tombol kirim otomatis per tagihan; test (`docs/fonnte.md`)
- [ ] Pengiriman WhatsApp terjadwal harian tanpa admin menekan tombol

## K. Landing page akademi (situs terpisah, konten dari SSB MS)

Detail di `docs/profil.md`. Dikerjakan lebih awal dari rencana karena akademi pertama membutuhkannya. Landing berdiri sendiri di domain akademi; isinya disunting di SSB MS lewat API publik.

- [x] Putuskan bentuk: landing terpisah dari SSB MS, konten diatur di SSB MS (diputuskan pemilik, 23 Okt 2026)
- [x] Skema Zod untuk konten situs dan trial di `packages/shared/src/site.ts`, dipakai API (dan nanti SSB MS dan landing); dua bahasa ID dan EN, batas panjang dan jumlah; test validasi per kolom
- [x] Tabel `site_content` (draf dan terbit) dan `trial_registration` (migrasi 0020, RLS dipaksa); test isolasi antar SSB. `site_gallery` dan `site_domain` ditunda
- [x] Endpoint publik `GET /public/site/:slug`: hanya versi terbit, 404 bila belum terbit, bentuk respons tetap tanpa data pemain; test
- [x] Endpoint admin `GET/PUT /site`, `POST /site/publish` dan `/site/unpublish`; izin `site.manage`; penanda `dirty`; test alur dan test per role
- [ ] Galeri: unggah, hapus, urutkan, tandai terbit; jalur baca publik hanya untuk galeri (foto pemain tetap privat)
- [x] `POST /public/site/:slug/trial` dengan batas laju (5 per jam per IP, 100 per jam per SSB), kolom jebakan bot, dan CORS hanya untuk origin landing; test
- [x] API kotak masuk Pendaftar: `GET /trials`, `PATCH /trials/:id`; izin `trial.manage`; test. Halaman Pendaftar (`/pendaftar`): daftar, saring status, hubungi lewat WhatsApp, ubah status dan catatan
- [x] Pendaftar trial menyimpan KU yang dipilih di landing (`age_group_id`, migrasi 0026); tombol "Jadikan siswa dan undang orang tua" (`POST /trials/:id/convert`, izin `trial.convert`): membuat siswa (nama, tanggal lahir, KU, nama dan WhatsApp orang tua), menandai pendaftar Diterima, dan membuat tautan undangan orang tua yang sudah terhubung ke siswa, dengan tombol kirim lewat WhatsApp; sekali per pendaftar, ditolak tidak bisa; test API; dicoba di browser
- [x] Pendaftaran di landing menjadi halaman `/daftar` empat langkah (migrasi 0032): data siswa mengikuti lembar data siswa (tempat lahir, NISN, sekolah, posisi favorit, tinggi, berat, jersey, sepatu), riwayat kesehatan, perjanjian komitmen dan fakta integritas (wajib, waktu setuju disimpan), dan izin foto/video (opsional); data ikut tersalin ke siswa saat konversi; NISN ganda ditolak dengan 409; kartu Pendaftar menampilkan semuanya; test API; dicoba di browser sampai tiket. Teks perjanjian di halaman masih draf dan perlu ditinjau pengurus
- [x] Halaman Pendaftar (`/pendaftar`) diubah dari kartu menjadi tabel data: tab status dengan jumlah, cari (nama anak, orang tua, kode, telepon), saring KU, 10 baris per halaman, baris baru ditandai; tombol WhatsApp di baris, dan Detail membuka dialog berisi rincian, status, catatan internal, dan "Jadikan siswa" (komponen kartu lama dipakai ulang); baris menjadi kartu di ponsel; dicoba di browser (1440 px dan 390 px)
- [x] Menu **WhatsApp** khusus admin (`/whatsapp`) menampung semua pengaturan Fonnte, dipindah dari SPP > Pengaturan: koneksi dan token, pengingat SPP, dan pesan untuk pendaftar trial (migrasi 0035: konfirmasi ke orang tua dengan templat `{wali}`, `{anak}`, `{kode}`, `{ssb}` dan pratinjau, pemberitahuan ke nomor admin). Menyalakan tanpa token ditolak, menghapus token mematikan semuanya; `GET` dan `PUT /whatsapp/trial-settings` (izin `trial.manage`); halaman Pendaftar dan SPP menautkan ke menu ini. **Pengiriman otomatis terpasang** (`trial-notify.ts`): setelah pendaftaran trial tersimpan, konfirmasi ke orang tua dan pemberitahuan ke admin dikirim di latar belakang lewat Fonnte; gagal kirim hanya dicatat di log dan tidak mengganggu pendaftaran; konfirmasi dilewati bila nomor yang sama sudah mendaftar dalam 24 jam; bot (kolom jebakan) tidak memicu pesan; diuji dengan Fonnte palsu (isi, token, pagar nomor sama, penolakan Fonnte). Belum diuji dengan token Fonnte asli. Masih terbuka: status kirim per pendaftar belum tersimpan (hanya log)
- [x] Menu landing disusun ulang atas permintaan tim: Beranda, Profil (Program Usia, Pertandingan, Fasilitas, Tim Pelatih), Yayasan, Kalender, Donasi; dropdown Profil di desktop (buka saat hover atau fokus) dan daftar bertingkat di ponsel. Berita tidak lagi di menu atas (tetap di beranda dan footer). Bagian Agenda dan Donasi tetap tampil dengan keterangan "belum ada" saat kosong supaya tautan menunya punya tujuan; dicoba di browser
- [x] Halaman Konten situs di SSB MS (`/situs`): sembilan bagian, kolom ID dan EN, validasi per kolom, simpan draf, Terbitkan dan Tarik dari publik dengan konfirmasi. Pratinjau draf belum ada
- [x] Program di landing diturunkan dari KU di Data master (`programsFromAgeGroups`): tiap KU satu program, rentang usia selalu dari master, teks dan foto bisa ditimpa admin dengan menautkan program ke KU di Konten situs; program lepas tetap tampil di belakang; test API
- [ ] Pelatih dan fasilitas diturunkan dari anggota dan lokasi, bisa ditimpa admin; pelatih hanya tampil setelah setuju
- [x] Landing: desain tim (`ssb-family-united`) dipasang apa adanya di `https://familyunitedfa.com` dengan foto yang ikut ter-build (commit `de1586a` di repo landing); data masih tertulis di kode dan formulir trial belum tersambung
- [x] Landing (`ssb-family-united`, commit `e6a51cb`): konten dibaca dari `GET /public/site/:slug` saat halaman dibuka (timeout 8 dtk, cadangan data bawaan bila 404 atau offline); formulir trial terkirim ke `POST /public/site/:slug/trial` dengan kode TRL tampil ke orang tua; lintas origin diuji. Terpasang di familyunitedfa.com
- [x] Landing: tidak perlu build ulang saat Terbitkan karena konten dibaca saat halaman dibuka (cache 60 detik). Konsekuensi: mesin pencari yang tidak menjalankan JavaScript melihat data bawaan; prarender bisa ditambah nanti bila SEO penting
- [x] Artikel dan berita: tabel `site_post` dan `site_media` (migrasi 0021, RLS dipaksa), izin `post.write`, API admin dan publik, unggah gambar, halaman Artikel di SSB MS (daftar, editor Markdown, pratinjau, terbit), bagian Berita di landing, dan HTML SEO untuk /berita dan sitemap dari API; test per role, kepemilikan, isolasi, gambar, dan escape HTML
- [x] Artikel: dipasang di server (env LANDING_URL dan LANDING_INDEX_PATH, lokasi Nginx /berita dan /sitemap.xml), diuji di produksi
- [x] Galeri multi-foto artikel: tabel `site_article_gallery` (migrasi 0027), admin dapat menambahkan lebih dari satu foto per artikel, pilih foto sampul utama, urutkan tampilan; API publik menyertakan daftar URL galeri untuk carousel/header foto di landing dengan thumbnail di bawah
- [x] Webmail Roundcube di mail.familyunitedfa.com; kelola akun email (tambah, reset sandi, hapus) dari menu Email SSB App; ganti sandi sendiri di webmail
- [ ] Daftarkan sitemap `https://familyunitedfa.com/sitemap.xml` di Google Search Console (tindakan pemilik)
- [x] Editor visual artikel (Tiptap) dengan mode Markdown dan pratinjau; dideploy ke fufa
- [ ] Isi asli dari tim menggantikan data contoh (klaim pemain, beasiswa, lisensi, alamat, email) dan foto milik akademi **(butuh keputusan)**
- [ ] Putuskan nama pelatih dan biaya SPP tampil publik atau tidak **(butuh keputusan)**

## L. PWA dan aplikasi mobile

Detail di `docs/mobile.md`. Fase 2 untuk PWA dan push, fase 3 untuk aplikasi native.

- [ ] PWA: manifest, service worker, ikon, mode standalone, tombol pasang; terpasang di layar HP
- [ ] PWA: cache aset aplikasi supaya halaman terbuka tanpa sinyal; data tetap dari server
- [ ] Notifikasi push: tabel langganan perangkat, endpoint FCM, dan layar pengaturan notifikasi per pengguna
- [ ] Notifikasi push untuk orang tua: jadwal berubah, rapor terbit, tagihan baru, tagihan mendekati jatuh tempo
- [ ] Notifikasi push untuk pelatih: sesi hari ini, absensi belum terisi
- [ ] Shortcut aplikasi: absensi hari ini, jadwal hari ini, rapor terbaru
- [ ] Formulir izin tidak hadir dari orang tua, masuk ke daftar tugas admin
- [ ] Widget layar utama: sesi berikutnya untuk pelatih, rapor terbaru untuk orang tua
- [ ] Aplikasi native dengan Capacitor: build Android dan iOS, penandatanganan, dan listing toko
- [ ] Mode offline: antrean perubahan di perangkat, sinkron per entitas, status terlihat oleh pengguna
- [ ] Aturan konflik offline: overwrite per entitas, jejak perubahan di server tetap utuh
- [ ] Uji aplikasi di perangkat nyata: iPhone dan Android kelas bawah, bukan hanya emulator **(butuh keputusan)**
- [ ] Putuskan bentuk native: Capacitor atau Flutter, dan apakah mode offline wajib **(butuh keputusan)**

## M. Email domain akademi

Detail di `docs/email.md`. Server email milik sendiri di zukelabs (`mail.zukelabs.web.id`) sudah melayani beberapa domain.

- [x] Domain `familyunitedfa.com` terdaftar di mail stack: domain, 3 mailbox, dan kunci DKIM selektor `family`; email uji keluar dengan tanda tangan DKIM yang benar
- [x] Mail server `mail.familyunitedfa.com` terpasang di fufa (Postfix, Dovecot, OpenDKIM, sertifikat; uji kirim, IMAP, dan DKIM lolos); kirim keluar lewat relay Brevo
- [x] Kunci Brevo terpasang, firewall terbuka, DNS MX, SPF, DKIM `fufa`, dan DMARC terbaca; email masuk dari Gmail diterima di `info@`; `SMTP_URL` SSB sudah ke mail.familyunitedfa.com dan reset sandi terkirim lewat relay Brevo
- [ ] Ganti CNAME `mail` di Domainesia menjadi record A `124.156.192.17`, sahkan domain di Brevo (record Brevo), dan PTR bila penyedia mengizinkan; periksa kotak masuk atau spam penerima untuk email uji
- [x] Domain `familyunitedfa.com` sudah mengarah ke server landing `124.156.192.17` dengan sertifikat Let's Encrypt (terbit 23 Oktober 2026); vhost sementara di zukelabs dihapus
- [x] Situs landing terpasang di `124.156.192.17` (`/var/www/landing`, Nginx, HTTPS, www dan http dialihkan); halaman PHP kosong digantikan, konfigurasi lama dicadangkan di `/root/nginx-app.bak`
- [ ] Pembaruan landing masih manual (build lokal lalu kirim berkas) karena repo `ssb-family-united` privat; perlu deploy key di GitHub agar server bisa menarik sendiri
- [x] `SMTP_URL` dan `MAIL_FROM` untuk SSB MS memakai mail server di zukelabs; email uji terkirim, tautan lupa kata sandi berjalan
- [ ] Atur SPF `zukelabs.web.id` agar menyertakan IP server (sekarang masih `include:spf.kirim.email ~all`)
- [ ] Pengaturan SMTP per SSB, supaya tiap akademi bisa mengirim dari domainnya sendiri
- [ ] Email keluar diuji ke Gmail, Outlook, dan Yahoo (cek folder spam) setelah DNS aktif
- [ ] Akses mailbox lewat IMAP diuji di satu aplikasi email, untuk memastikan membaca email juga benar

## N. Antarmuka dan deploy

- [x] Tampilan memuat: bola sepak memantul untuk halaman penuh, skeleton untuk panel, daftar, dan formulir; animasi mati bila `prefers-reduced-motion`; dicek di browser dev
- [x] Menu utama bergrup dengan submenu (`AppBar.tsx`): Akademik, Kegiatan, Keuangan, Situs dan pendaftaran, Pesan, Pengelolaan; di sidebar grup bisa dibuka dan ditutup, grup berisi halaman aktif selalu terbuka, grup yang hanya punya satu butir diratakan (orang tua dan pelatih tidak mendapat grup satu baris); di HP grup diratakan kembali menjadi pil yang bisa digeser; dicoba sebagai admin (1280 px dan 390 px) dan orang tua
- [x] Deploy ke server zukelabs (`ssb-ms.zukelabs.web.id`) sampai commit `2be7700`: migrasi 0018 dan 0019, build, restart, health dan HTTPS dicek
- [x] SSB MS dipindah dari zukelabs ke `124.156.192.17` (23 Okt 2026): Node 24, Bun, PostgreSQL 16 dengan role `ssb_owner` dan `ssb_app` berkata sandi baru, migrasi, data disalin (28 akun, 24 pemain, 640 skor, checksum sama), Chromium untuk PDF, systemd, Nginx, HTTPS Let's Encrypt; login, health, dan rapor PDF lolos; tampilan memuat (`4b50669`) ikut terpasang
- [x] SSB MS dihapus dari zukelabs: service, vhost, sertifikat, `/opt/ssb-management-system`, `/var/lib/ssb`, database `ssb`, role `ssb_owner` dan `ssb_app`; cluster PostgreSQL dan aplikasi lain tidak disentuh
- [ ] Ganti kata sandi contoh `ContohSSB-2026` di server SSB MS sebelum data pemain sungguhan masuk (28 akun disetel ke kata sandi itu atas permintaan pemilik; tertulis di repo; sesi lama tidak dicabut)
- [ ] Cadangan `pg_dump` terjadwal di server SSB MS; sekarang baru satu cadangan manual di `/var/backups/ssb/`
- [x] Desain landing dari tim (`ssb-family-united`) ditinjau: dipakai untuk landing terpisah (bagian K), bukan menggantikan tampilan Garuda Muda di SSB MS
- [x] Server landing `124.156.192.17` (Ubuntu 24.04, Nginx, PHP 8.5, PostgreSQL 16 kosong, Certbot) bisa diakses lewat alias SSH `fufa` dengan kunci; kredensial ada di `docs/krendensial.txt` yang diabaikan git
- [ ] Ganti kata sandi pengguna `ubuntu` di server landing dan matikan login sandi SSH (sekarang kata sandi tertulis di berkas teks)
- [x] SSB MS ikut dipindah ke server landing (diputuskan pemilik, 23 Okt 2026)

## O. Profil pemain ala Football Manager

Detail di `docs/konsep-fm.md`. Dikerjakan di cabang `feat/profil-ala-fm`.

- [x] Pita warna skor (lima tahap, kata dan warna) dan tren (naik, tetap, turun, baru) di kartu dan rincian skor profil pemain; test batas pita dan ambang tren
- [x] Tabel skuad (`/skuad`) untuk admin, pelatih, dan korlas: rating, enam aspek berpita, tren; urut per kolom, saring KU dan nama; pelatih dan korlas hanya KU-nya, orang tua ditolak (test API); dicoba di 390 px dan 1200 px
- [x] Lencana yang diberikan pelatih: katalog 17 lencana dalam empat kelompok, maksimal 5 aktif per pemain (dijaga serentak), tabel `player_badge` dengan RLS (migrasi 0022), izin `badge.read` dan `badge.write`; test akses, duplikat, batas serentak, dan cabut; dicoba di 390 px. Daftar awal perlu divalidasi pelatih berlisensi
- [x] Kecocokan posisi: bobot awal 16 indikator x 4 posisi, zona cocok, bisa, belum, lapangan mini di profil (pemain 10 tahun ke atas; di bawahnya "coba semua posisi"), halaman Bobot posisi untuk admin, tabel `position_weight` dengan RLS (migrasi 0023); test perhitungan dan API; dicoba di 390 px. Bobot awal perlu divalidasi pelatih berlisensi
- [x] Catatan cedera: tabel `player_injury` dengan RLS (migrasi 0025), izin `injury.read` dan `injury.write`, bagian tubuh dari daftar pilihan, perkiraan pulih, catatan, tandai pulih (riwayat tetap); tanda cedera di kartu profil, absensi, dan skuad tanpa catatannya; test akses per peran, validasi, dan isolasi SSB; dicoba di 390 px. Persetujuan orang tua (UU PDP) masih terbuka
- [ ] Proyeksi perkembangan khusus pelatih
- [ ] Laporan seleksi untuk pendaftar trial
- [ ] Putuskan: orang tua melihat Rating Umum sebagai angka atau hanya pita dan kata **(butuh keputusan)**

## P. Fitur usulan berikutnya (catatan pengguna, 3 Nov 2026)

Belum dirancang; tiap butir perlu keputusan lingkup sebelum dikerjakan.

- [ ] Merchant: **(butuh keputusan)** bentuknya (toko perlengkapan SSB, mitra/sponsor, atau penjual pihak ketiga) dan alur pesanan
- [x] Merchandise: kategori produk (migrasi 0036: jersey, aksesori, lainnya); dipilih di form produk, tab saringan dengan jumlah di halaman admin, dan chip saringan di landing (hanya kategori yang punya produk); menu Merchandise ditambahkan di menu landing; produk di landing akhirnya dimuat (halaman sebelumnya tidak pernah memanggil API); harga modal (HPP) tidak lagi keluar lewat API publik maupun tampil di landing; test API untuk kategori dan bentuk jawaban publik. Masih terbuka: pesanan publik belum punya batas laju atau kolom jebakan bot, dan pengurangan stok belum aman terhadap pesanan serentak
- [x] Halaman donasi khusus di landing (`/donasi`, migrasi 0033): siapa pun memilih kampanye dan paket donasi (atau nominal bebas, jenis donasi atau sponsor, anonim boleh) tanpa akun; petunjuk transfer tampil setelah donasi dikirim, dengan tombol konfirmasi lewat WhatsApp; admin mengatur paket di form kampanye (maksimal 8) dan melihat donasi dari landing (paket, WhatsApp) untuk diterima atau ditolak; menu Donasi membuka halaman ini; test API untuk paket, donasi publik, batas kampanye, dan batas 5 menunggu; dicoba di browser sampai konfirmasi admin. Pembayaran tetap transfer manual
- [x] Donasi (crowdfunding per kegiatan): kampanye dengan target, batas akhir, dan kaitan ke kegiatan kalender; anggota menyumbang atau menjadi sponsor (anonim boleh), admin mengonfirmasi atau menolak dan mencatat sumbangan di luar aplikasi; tabel `fundraising_campaign` dan `fundraising_pledge` dengan RLS (migrasi 0030), izin `fundraising.read`, `fundraising.pledge`, `fundraising.manage`; halaman `/donasi`; bagian "Dukung Kegiatan" di landing (tanpa rekening dan tanpa nominal per donatur); test API untuk peran, konfirmasi, anonim, batas, dan isolasi SSB. Pembayaran tetap transfer manual. Masih terbuka: laporan penggunaan dana ke donatur, notifikasi WhatsApp saat sumbangan dikonfirmasi, form donasi publik di landing, bukti transfer
- [ ] Statistik orang tua: admin bisa menginput manual riwayat bermain bola orang tua (mis. klub, level, tahun) karena ada orang tua yang pernah bermain; **(butuh keputusan)** apakah tampil di profil pemain atau di landing, dan persetujuannya (UU PDP)
- [ ] Payment gateway: **(butuh keputusan)** penyedia (Midtrans, Xendit, dll). Dipakai untuk SPP, donasi, dan merchant; menggantikan pencatatan pembayaran manual dan membuka WhatsApp otomatis
- [x] Kalender akademik: tabel `calendar_event` dengan RLS (migrasi 0029), izin `calendar.read` (semua role) dan `calendar.manage` (admin), halaman `/kalender` dengan navigasi bulan, kegiatan ditandai tampil di landing, bagian "Agenda Mendatang" di landing; test API untuk peran, irisan rentang, filter publik, dan isolasi SSB. Masih terbuka: tampil di portal orang tua dan jadwal pelatih, pekan ujian/rapor otomatis
- [x] Indeks nilai siswa (MVI), dibangun ulang dari branch `feature/player-market-value`: indeks 0 sampai 100 dan kategori tanpa nilai rupiah; lima komponen (penilaian pelatih, performa laga, kebugaran relatif, kehadiran, usia relatif di KU), komponen tanpa data dikeluarkan dan tanpa data cukup hasilnya "belum cukup data"; tabel `player_match_stat`, `player_physical_test`, `player_market_value` dengan RLS (migrasi 0031), izin `mvi.read` dan `mvi.write`; halaman `/indeks` (peringkat per KU, isi data, hitung ulang) dan kartu di profil siswa; orang tua hanya kategori anaknya setelah penilaian terbit; test rumus, API (peran, batas KU, orang tua, isolasi SSB). Rumus dan ambang di `docs/indeks-nilai.md`. Masih terbuka: validasi bobot dan ambang oleh pelatih berlisensi, grafik indeks antar periode, hitung otomatis saat penilaian diterbitkan
