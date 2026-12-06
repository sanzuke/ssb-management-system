#!/bin/bash
# Build AAB Play Store di aka (laptop Linux), bukan di PC Windows (disk C: sering penuh).
# Pakai: bash tools/mobile/build-aab.sh [--pull]
#   --pull  juga salin AAB ke apps/mobile/build/aab/ di mesin ini (butuh ~70 MB bebas)
# Prasyarat dan penyiapan pertama kali: docs/mobile-aab.md
set -euo pipefail

AKA="${AKA_HOST:-atharrazka@aka}"
DIR="~/Documents/Projek/ssb-ms"
cd "$(git rev-parse --show-toplevel)"

# 1. Yang dibuild adalah kode di GitHub: pastikan semua sudah di-commit dan di-push.
if [ -n "$(git status --porcelain -- apps/mobile packages ':!apps/mobile/android/build')" ]; then
  echo "Ada perubahan apps/mobile atau packages yang belum di-commit. Commit dan push dulu." >&2
  exit 1
fi
git fetch -q origin main
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
  echo "HEAD berbeda dari origin/main. Push dulu (atau pull bila di belakang)." >&2
  exit 1
fi
VERSION="$(sed -n 's/^version: *//p' apps/mobile/pubspec.yaml | tr -d '\r')"
echo "Membuat AAB versi $VERSION dari $(git rev-parse --short HEAD) di $AKA"

# 2. Ambil kode terbaru di aka, lalu build di latar (sesi SSH panjang bisa menggantung).
ssh -o ConnectTimeout=15 "$AKA" "cd $DIR && git pull --ff-only -q && test -f apps/mobile/android/key.properties && test -f apps/mobile/android/app/google-services.json" \
  || { echo "Gagal di aka: kode tidak bisa di-pull atau key.properties/google-services.json belum ada (lihat docs/mobile-aab.md)." >&2; exit 1; }
ssh "$AKA" "cat > ~/ssb-aab.sh <<'EOS'
#!/bin/bash
source ~/.bashrc >/dev/null 2>&1
export PATH=\$HOME/.local/flutter/bin:\$PATH
cd ~/Documents/Projek/ssb-ms/apps/mobile || exit 1
flutter pub get >/dev/null 2>&1
flutter build appbundle --release --no-version-check
echo \"EXIT=\$?\"
EOS
chmod +x ~/ssb-aab.sh; nohup ~/ssb-aab.sh > ~/ssb-aab.log 2>&1 < /dev/null &"

# 3. Tunggu selesai.
until ssh -o ConnectTimeout=15 "$AKA" 'grep -q "^EXIT=" ~/ssb-aab.log'; do sleep 10; done
if ! ssh "$AKA" 'grep -q "^EXIT=0" ~/ssb-aab.log'; then
  ssh "$AKA" 'tail -30 ~/ssb-aab.log' >&2
  echo "Build gagal." >&2
  exit 1
fi

# 4. Simpan dengan nama versi dan tampilkan sidik jari tanda tangan.
OUT="~/ssb-releases/ssb-$VERSION.aab"
ssh "$AKA" "mkdir -p ~/ssb-releases && cp $DIR/apps/mobile/build/app/outputs/bundle/release/app-release.aab $OUT && ls -l $OUT && keytool -printcert -jarfile $OUT | grep SHA256"
if [ "${1:-}" = "--pull" ]; then
  mkdir -p apps/mobile/build/aab
  scp -q "$AKA:ssb-releases/ssb-$VERSION.aab" "apps/mobile/build/aab/"
  echo "Disalin ke apps/mobile/build/aab/ssb-$VERSION.aab"
fi
echo "Selesai. Di aka: $OUT"
