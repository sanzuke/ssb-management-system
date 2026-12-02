import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../core/format.dart';
import '../../core/models.dart';
import '../../core/repository.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';
import 'session_tile.dart';

/// Beranda pelatih: latihan hari ini dan yang berikutnya.
class TodayPage extends StatelessWidget {
  const TodayPage({super.key});

  @override
  Widget build(BuildContext context) {
    final repo = context.read<Repository>();
    final name = context.read<SessionController>().me?.name ?? '';
    return LoadView<List<TrainingSession>>(
      load: () => repo.sessions(from: isoDate(DateTime.now().subtract(const Duration(days: 30))), to: isoDate(DateTime.now().add(const Duration(days: 14)))),
      builder: (context, all) {
        final now = all.where((s) => s.date == today()).toList();
        final next = all.where((s) => s.date.compareTo(today()) > 0).take(5).toList();
        final recent = all.where((s) => s.date.compareTo(today()) < 0).toList().reversed.take(3).toList();
        return ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: [

            _Greeting(name: name.split(' ').first, dateLabel: dayLabel(today())),
            const SizedBox(height: 16),
            _ScanShortcut(onTap: () async {
              final owner = context.findAncestorStateOfType<LoadViewState<List<TrainingSession>>>();
              await context.push('/pindai');
              owner?.reload();
            }),
            const SizedBox(height: 20),
            _Heading('Latihan hari ini'),
            if (now.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('Tidak ada latihan hari ini.')),
            for (final s in now) SessionTile(s, showDate: false),
            if (next.isNotEmpty) ...[
              const SizedBox(height: 16),
              _Heading('Berikutnya'),
              for (final s in next) SessionTile(s),
            ],
            if (recent.isNotEmpty) ...[
              const SizedBox(height: 16),
              _Heading('Latihan terakhir (absensi masih bisa diisi)'),
              for (final s in recent) SessionTile(s),
            ],
            if (all.isEmpty)
              const Padding(
                padding: EdgeInsets.only(top: 8),
                child: Text('Belum ada jadwal dalam sebulan terakhir. Jadwal latihan baru dibuat admin SSB lewat web.'),
              ),
          ],
        );
      },
    );
  }
}

class _Heading extends StatelessWidget {
  const _Heading(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Text(text, style: Theme.of(context).textTheme.titleSmall?.copyWith(color: Theme.of(context).colorScheme.outline, fontWeight: FontWeight.w700)),
      );
}

/// Sapaan pembuka beranda: avatar inisial, nama besar, dan tanggal hari ini.
class _Greeting extends StatelessWidget {
  const _Greeting({required this.name, required this.dateLabel});

  final String name;
  final String dateLabel;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Row(
      children: [
        CircleAvatar(
          radius: 24,
          backgroundColor: Brand.rumput,
          foregroundColor: Brand.kapur,
          child: Text(name.isNotEmpty ? name[0].toUpperCase() : '?', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Halo,', style: Theme.of(context).textTheme.titleMedium?.copyWith(color: scheme.outline)),
              Text(name, style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
              Text(dateLabel, style: TextStyle(color: scheme.outline, fontSize: 12)),
            ],
          ),
        ),
      ],
    );
  }
}

/// Pintasan ke pemindai QR kartu siswa: kartu aksi utama di beranda pelatih.
class _ScanShortcut extends StatelessWidget {
  const _ScanShortcut({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      clipBehavior: Clip.antiAlias,
      color: Brand.rumput,
      margin: EdgeInsets.zero,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(Space.radius)),
                child: const Icon(Icons.qr_code_scanner, color: Brand.kapur, size: 26),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Pindai absensi siswa', style: Theme.of(context).textTheme.titleMedium?.copyWith(color: Brand.kapur, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 2),
                    const Text('Tandai hadir lewat kartu QR siswa', style: TextStyle(color: Brand.kapur, fontSize: 12)),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right, color: Brand.kapur),
            ],
          ),
        ),
      ),
    );
  }
}
