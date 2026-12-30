import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/config.dart';
import '../../core/models_extras.dart';
import '../../core/repo_extras.dart';
import '../../core/session.dart';
import '../../core/format.dart';
import '../../core/widgets.dart';

/// Kartu anggota siswa dengan kode QR; isi QR sama dengan kartu di web (halaman verifikasi).
class PlayerCardPage extends StatelessWidget {
  const PlayerCardPage({super.key, required this.playerId, this.embedded = false});

  final String playerId;

  /// Tanpa bilah judul sendiri, saat dipakai sebagai isi tab.
  final bool embedded;

  @override
  Widget build(BuildContext context) {
    final repo = ExtrasRepository.of(context);
    final ssbName = context.read<SessionController>().me?.active?.ssbName ?? '';
    return Scaffold(
      appBar: embedded ? null : AppBar(title: const Text('Kartu siswa')),
      body: LoadView<PlayerCard>(
        load: () => repo.playerCard(playerId),
        builder: (context, p) {
          final scheme = Theme.of(context).colorScheme;
          return ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.all(16),
            children: [
              _IdCard(p: p, ssbName: ssbName),
              const SizedBox(height: 12),
              Text('Tunjukkan ke pelatih saat tiba di lapangan untuk presensi otomatis.', textAlign: TextAlign.center, style: TextStyle(color: scheme.outline)),
              const SizedBox(height: 12),
              OutlinedButton.icon(onPressed: () => context.push('/siswa/${p.id}'), icon: const Icon(Icons.person_outline), label: const Text('Lihat profil')),
              const SizedBox(height: 8),
              OutlinedButton.icon(onPressed: () => _showQr(context, repo, p), icon: const Icon(Icons.qr_code_2), label: const Text('Tampilkan QR code')),
            ],
          );
        },
      ),
    );
  }

  /// QR verifikasi ditampilkan terpisah dari kartu, lengkap dengan nama dan nomor anggota.
  Future<void> _showQr(BuildContext context, ExtrasRepository repo, PlayerCard p) async {
    // Tanpa sinyal QR tetap tampil dengan alamat profil; pemindai absensi membaca keduanya.
    final verifyUrl = await repo.verifyUrl().then<String?>((v) => v, onError: (_) => null);
    if (!context.mounted) return;
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(p.fullName, textAlign: TextAlign.center),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(p.memberNo ?? 'Belum ada nomor', style: TextStyle(color: Theme.of(ctx).colorScheme.outline)),
            const SizedBox(height: 16),
            Semantics(
              label: 'Kode QR ${p.fullName}, nomor anggota ${p.memberNo ?? 'belum ada'}',
              child: SizedBox(
                width: 240,
                height: 240,
                child: QrImageView(data: playerQrPayload(webOriginOf(apiUrl), p.id, verifyUrl: verifyUrl), backgroundColor: Colors.white, padding: const EdgeInsets.all(8), errorCorrectionLevel: QrErrorCorrectLevel.M),
              ),
            ),
            const SizedBox(height: 12),
            const Text('Scan untuk verifikasi', style: TextStyle(fontSize: 12)),
          ],
        ),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Tutup'))],
      ),
    );
  }
}

/// ID card landscape (rasio kartu 85,6 x 54): logo dan nama akademi, foto, data siswa, dan QR verifikasi.
/// Semua ukuran mengikuti lebar kartu supaya tampil sama di layar kecil maupun besar.
class _IdCard extends StatelessWidget {
  const _IdCard({required this.p, required this.ssbName});

  final PlayerCard p;
  final String ssbName;

  static const _emas = Color(0xFFC9A24F);

  @override
  Widget build(BuildContext context) {
    final api = context.read<SessionController>().api;
    return AspectRatio(
      aspectRatio: 85.6 / 54,
      child: LayoutBuilder(
        builder: (context, box) {
          final k = box.maxWidth / 640;
          TextStyle t(double size, {FontWeight w = FontWeight.w800, Color c = Colors.white, double ls = 0}) =>
              TextStyle(fontSize: size * k, fontWeight: w, color: c, letterSpacing: ls * k, height: 1.1);
          Widget field(String label, String value) => Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label.toUpperCase(), style: t(10, c: _emas, ls: 1.4)),
                    SizedBox(height: 2 * k),
                    Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: t(16)),
                  ],
                ),
              );
          return Container(
            padding: EdgeInsets.fromLTRB(26 * k, 22 * k, 26 * k, 14 * k),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(24 * k),
              border: Border.all(color: _emas, width: 1),
              gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF2B2B2B), Color(0xFF0D0D0D), Colors.black]),
            ),
            child: Column(
              children: [
                Row(
                  children: [
                    Container(
                      width: 50 * k,
                      height: 50 * k,
                      padding: EdgeInsets.all(5 * k),
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(11 * k)),
                      child: Image.asset('assets/branding/logo.png', fit: BoxFit.contain, semanticLabel: 'Logo akademi'),
                    ),
                    SizedBox(width: 14 * k),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(ssbName.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: t(23, c: _emas)),
                          SizedBox(height: 3 * k),
                          Text('OFFICIAL PLAYER CARD', style: t(12, ls: 2.6)),
                        ],
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 10 * k),
                Expanded(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Center(
                        child: FractionallySizedBox(
                          heightFactor: 0.82,
                          child: AspectRatio(
                        aspectRatio: 0.78,
                        child: Container(
                          decoration: BoxDecoration(color: const Color(0xFF1F1F1F), borderRadius: BorderRadius.circular(12 * k), border: Border.all(color: Colors.white, width: 3 * k)),
                          clipBehavior: Clip.antiAlias,
                          alignment: Alignment.center,
                          child: p.photoV == null
                              ? Text(initials(p.fullName), style: t(40, c: _emas))
                              : Image.network(
                                  '$apiUrl/players/${p.id}/photo?v=${p.photoV}',
                                  headers: api.authHeaders,
                                  fit: BoxFit.cover,
                                  alignment: Alignment.topCenter,
                                  width: double.infinity,
                                  height: double.infinity,
                                  errorBuilder: (_, _, _) => Text(initials(p.fullName), style: t(40, c: _emas)),
                                ),
                        ),
                          ),
                        ),
                      ),
                      SizedBox(width: 18 * k),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text('KARTU PEMAIN RESMI', style: t(11, c: _emas, ls: 1.4)),
                            SizedBox(height: 3 * k),
                            Text(p.fullName.toUpperCase(), maxLines: 2, overflow: TextOverflow.ellipsis, style: t(26)),
                            SizedBox(height: 4 * k),
                            Text(p.memberNo ?? 'Belum ada nomor', style: t(15, w: FontWeight.w700, ls: 0.6)),
                            SizedBox(height: 10 * k),
                            Row(children: [field('Kelompok usia', p.ageGroup == null ? '-' : kuShort(p.ageGroup!.name)), field('Posisi', p.positionLabel == 'Posisi belum ditentukan' ? '-' : p.positionLabel)]),
                            SizedBox(height: 8 * k),
                            Row(children: [field('NISN', p.nisn ?? '-'), field('Status', p.statusLabel)]),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
