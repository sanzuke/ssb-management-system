# Build AAB untuk Play Store (SOP)

AAB dibuild di **aka** (laptop Linux, `atharrazka@aka` lewat Tailscale atau `192.168.1.11` di LAN), bukan di PC Windows: build butuh sekitar 5 GB bebas dan disk C: di PC sering penuh. Di aka build rilis selesai kurang dari 2 menit.

## Prosedur

1. Selesaikan perubahan di `apps/mobile`, naikkan `version` di `apps/mobile/pubspec.yaml` (angka setelah `+` adalah `versionCode`, wajib lebih tinggi dari yang pernah diunggah ke Play Console), commit, lalu push ke `origin/main`.
2. Jalankan dari akar repo di PC:

   ```
   bash tools/mobile/build-aab.sh          # hasil tinggal di aka
   bash tools/mobile/build-aab.sh --pull   # juga disalin ke apps/mobile/build/aab/
   ```

3. Hasilnya: `~/ssb-releases/ssb-<versi>.aab` di aka. Unggah berkas itu ke Play Console (Testing atau Production).

Skrip menolak jalan bila `apps/mobile` atau `packages` punya perubahan yang belum di-commit, atau `HEAD` berbeda dari `origin/main`, karena yang dibuild di aka adalah kode dari GitHub. Skrip lalu `git pull` di aka, membuild di latar (sesi SSH panjang bisa menggantung), memeriksa hasilnya, dan mencetak sidik jari SHA-256 tanda tangan. Sidik jari yang benar:

```
35:D4:02:54:90:E8:BE:89:79:C2:A0:20:60:CF:FD:34:04:46:7C:56:2B:AD:37:A7:7B:21:59:7C:29:1D:AF:C0
```

Build rilis memakai alamat produksi (`https://app.familyunitedfa.com/api`) secara bawaan; jangan memberi `--dart-define=API_URL`.

## Penyiapan di aka (sudah dikerjakan sekali)

- Repo ada di `~/Documents/Projek/ssb-ms` (clone dari GitHub). Flutter di `~/.local/flutter`, Android SDK di `~/Android/Sdk`.
- Berkas rahasia **tidak ada di git** dan disalin manual (izin `600`):
  - `~/.ssb-keystore/ssb-release.jks`: kunci tanda tangan, salinan dari PC.
  - `apps/mobile/android/key.properties`: sama dengan di PC, tetapi `storeFile=/home/atharrazka/.ssb-keystore/ssb-release.jks`.
  - `apps/mobile/android/app/google-services.json`: salinan dari PC (konfigurasi Firebase).
- Bila salah satu berkas rusak atau hilang, salin ulang dari PC dengan `scp`, lalu periksa dengan `sha256sum` bahwa keystore sama dengan aslinya.

## Catatan

- **Kunci tanda tangan** adalah satu-satunya kunci aplikasi: simpan cadangannya di luar kedua mesin. Bila hilang, aplikasi tidak bisa diperbarui. Aktifkan Play App Signing di Play Console saat pertama mengunggah.
- Flutter di aka (3.47) tidak butuh `--android-skip-build-dependency-validation`; flag itu hanya dipakai di PC karena Flutter-nya lebih baru dari versi AGP proyek.
- Untuk APK uji (Firebase App Distribution) tetap bisa dibuild di PC: `flutter build apk --release` lalu `firebase appdistribution:distribute`.
