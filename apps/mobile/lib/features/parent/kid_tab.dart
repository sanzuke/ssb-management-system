import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/models.dart';
import '../../core/repository.dart';
import '../../core/widgets.dart';
import 'kid_selection.dart';

/// Isi tab untuk satu anak: kalau orang tua punya lebih dari satu anak, ada pilihan anak di atas
/// (seperti pemilih siswa pada "Mobile App Hub" di landing). Pilihannya dibagi dengan tab lain lewat [KidSelection].
///
/// Dengan [swipe], tiap anak mendapat satu halaman yang digeser ke samping; chip nama tetap ada dan ikut berpindah.
class KidTab extends StatefulWidget {
  const KidTab({super.key, required this.builder, this.swipe = false});

  final Widget Function(BuildContext context, PlayerSummary kid) builder;
  final bool swipe;

  @override
  State<KidTab> createState() => _KidTabState();
}

class _KidTabState extends State<KidTab> {
  late final Future<List<PlayerSummary>> _kids = context.read<Repository>().players();

  @override
  Widget build(BuildContext context) {
    final selection = context.watch<KidSelection>();
    return FutureBuilder<List<PlayerSummary>>(
      future: _kids,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) return const SkeletonList(count: 3);
        if (snap.hasError) return EmptyState(errorText(snap.error!), icon: Icons.cloud_off);
        final kids = snap.data!;
        if (kids.isEmpty) return const EmptyState('Belum ada anak yang terhubung ke akun ini.', icon: Icons.child_care_outlined);
        if (widget.swipe && kids.length > 1) return KidPages(kids: kids, builder: widget.builder);
        final kid = selection.pick(kids);
        return Column(
          children: [
            KidChips(kids: kidOptions(kids), selectedId: kid.id, onSelect: (id) => selection.select(id!)),
            Expanded(child: KeyedSubtree(key: ValueKey(kid.id), child: widget.builder(context, kid))),
          ],
        );
      },
    );
  }
}

/// Satu halaman per anak (untuk dua anak atau lebih) yang digeser ke samping, dengan chip nama di atas sebagai
/// penunjuk. Halaman yang tampil selalu sama dengan anak terpilih di [KidSelection], dua arah.
class KidPages extends StatefulWidget {
  const KidPages({super.key, required this.kids, required this.builder});

  final List<PlayerSummary> kids;
  final Widget Function(BuildContext context, PlayerSummary kid) builder;

  @override
  State<KidPages> createState() => _KidPagesState();
}

class _KidPagesState extends State<KidPages> {
  PageController? _pages;

  @override
  void dispose() {
    _pages?.dispose();
    super.dispose();
  }

  /// Menyamakan halaman dengan anak terpilih saat pilihan berubah dari chip atau tab lain.
  void _showPage(int index) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final c = _pages;
      if (!mounted || c == null || !c.hasClients || c.page?.round() == index) return;
      c.animateToPage(index, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
    });
  }

  @override
  Widget build(BuildContext context) {
    final selection = context.watch<KidSelection>();
    final kids = widget.kids;
    final kid = selection.pick(kids);
    final index = kids.indexWhere((k) => k.id == kid.id);
    final pages = _pages ??= PageController(initialPage: index);
    _showPage(index);
    return Column(
      children: [
        KidChips(kids: kidOptions(kids), selectedId: kid.id, onSelect: (id) => selection.select(id!)),
        Expanded(
          child: PageView.builder(
            controller: pages,
            itemCount: kids.length,
            onPageChanged: (i) => selection.select(kids[i].id),
            itemBuilder: (context, i) => KeyedSubtree(key: ValueKey(kids[i].id), child: widget.builder(context, kids[i])),
          ),
        ),
      ],
    );
  }
}
