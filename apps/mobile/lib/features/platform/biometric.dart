import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

/// Email dan kata sandi hasil buka kunci biometrik.
typedef BiometricCredentials = ({String email, String password});

/// Masuk dengan sidik jari atau wajah. Kredensial disimpan di Keystore/Keychain (flutter_secure_storage)
/// dan hanya dibaca setelah pemeriksaan biometrik berhasil. Tetap tersimpan saat keluar akun, karena
/// tujuannya masuk lagi tanpa mengetik; dihapus saat dimatikan, kata sandi diganti, atau akun dihapus.
class BiometricController extends ChangeNotifier {
  BiometricController({LocalAuthentication? auth, FlutterSecureStorage? storage})
      : _auth = auth ?? LocalAuthentication(),
        _storage = storage ?? const FlutterSecureStorage();

  static const _emailKey = 'bio_email';
  static const _passwordKey = 'bio_password';

  final LocalAuthentication _auth;
  final FlutterSecureStorage _storage;

  /// Perangkat punya biometrik yang sudah didaftarkan (sidik jari atau wajah).
  bool available = false;

  /// Masuk biometrik sudah diaktifkan di perangkat ini.
  bool enabled = false;

  /// Email akun yang tersimpan untuk masuk biometrik.
  String? email;

  Future<void> start() async {
    try {
      available = await _auth.isDeviceSupported() && (await _auth.getAvailableBiometrics()).isNotEmpty;
    } on Object {
      available = false;
    }
    email = await _storage.read(key: _emailKey);
    enabled = available && email != null && await _storage.containsKey(key: _passwordKey);
    notifyListeners();
  }

  /// Menampilkan prompt sistem. False bila dibatalkan, gagal, atau biometrik tidak tersedia.
  Future<bool> _prompt(String reason) async {
    try {
      return await _auth.authenticate(localizedReason: reason, biometricOnly: true);
    } on LocalAuthException {
      return false;
    }
  }

  /// Mengaktifkan: pastikan pemilik perangkat sendiri (biometrik), lalu simpan kredensial yang sudah terverifikasi server.
  Future<bool> enable(String email, String password) async {
    if (!available || !await _prompt('Konfirmasi biometrik untuk mengaktifkan masuk cepat')) return false;
    await _storage.write(key: _emailKey, value: email);
    await _storage.write(key: _passwordKey, value: password);
    this.email = email;
    enabled = true;
    notifyListeners();
    return true;
  }

  /// Meminta biometrik lalu mengembalikan kredensial; null bila dibatalkan atau gagal.
  Future<BiometricCredentials?> unlock() async {
    if (!enabled || !await _prompt('Masuk ke Family United')) return null;
    final e = await _storage.read(key: _emailKey);
    final p = await _storage.read(key: _passwordKey);
    return e == null || p == null ? null : (email: e, password: p);
  }

  Future<void> disable() async {
    await _storage.delete(key: _emailKey);
    await _storage.delete(key: _passwordKey);
    email = null;
    enabled = false;
    notifyListeners();
  }
}
