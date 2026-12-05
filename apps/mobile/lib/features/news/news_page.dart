import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../core/config.dart';
import '../../core/format.dart';
import '../../core/models_news.dart';
import '../../core/repo_extras.dart';
import '../../core/widgets.dart';
import '../platform/links.dart';

const _pageSize = 10;

/// Daftar berita akademi, terbaru dulu. Memuat halaman berikutnya lewat tombol di bawah.
class NewsListPage extends StatefulWidget {
  const NewsListPage({super.key});

  @override
  State<NewsListPage> createState() => _NewsListPageState();
}

class _NewsListPageState extends State<NewsListPage> {
  late final ExtrasRepository _repo = ExtrasRepository.of(context);
  final List<NewsItem> _items = [];
  int _total = 0;
  bool _loading = true;
  bool _more = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load(reset: true);
  }

  Future<void> _load({bool reset = false}) async {
    setState(() {
      if (reset) _loading = true;
      _more = !reset;
      _error = null;
    });
    try {
      final p = await _repo.news(page: reset ? 1 : _items.length ~/ _pageSize + 1);
      if (!mounted) return;
      setState(() {
        if (reset) _items.clear();
        _items.addAll(p.items);
        _total = p.total;
      });
    } on Object catch (e) {
      if (mounted) setState(() => _error = e);
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _more = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Berita')),
      body: _loading
          ? const SkeletonList()
          : RefreshIndicator(
              onRefresh: () => _load(reset: true),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(16),
                children: [
                  if (_error != null && _items.isEmpty) ...[
                    const SizedBox(height: 48),
                    Icon(Icons.cloud_off, size: 48, color: scheme.outline),
                    const SizedBox(height: 12),
                    Text(errorText(_error!), textAlign: TextAlign.center),
                    const SizedBox(height: 16),
                    Center(child: FilledButton.tonal(onPressed: () => _load(reset: true), child: const Text('Coba lagi'))),
                  ] else if (_items.isEmpty) ...[
                    const SizedBox(height: 48),
                    Icon(Icons.newspaper_outlined, size: 48, color: scheme.outline),
                    const SizedBox(height: 12),
                    Text('Belum ada berita.', textAlign: TextAlign.center, style: TextStyle(color: scheme.outline)),
                  ] else ...[
                    for (final n in _items) NewsCard(item: n),
                    if (_items.length < _total)
                      Center(
                        child: _more
                            ? const Padding(padding: EdgeInsets.all(12), child: CircularProgressIndicator())
                            : TextButton(onPressed: _load, child: const Text('Muat berita lainnya')),
                      ),
                    if (_error != null) Text(errorText(_error!), textAlign: TextAlign.center, style: TextStyle(color: scheme.error)),
                  ],
                ],
              ),
            ),
    );
  }
}

/// Kartu berita: sampul, kategori dan tanggal, judul, dan ringkasan. Dipakai di daftar berita dan beranda.
class NewsCard extends StatelessWidget {
  const NewsCard({super.key, required this.item});

  final NewsItem item;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Card(
      clipBehavior: Clip.antiAlias,
      margin: const EdgeInsets.only(bottom: 12),
      child: InkWell(
        onTap: () => context.push('/berita/${Uri.encodeComponent(item.slug)}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (item.coverUrl != null) _Cover(url: item.coverUrl!, ratio: 16 / 9),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text([if (item.category.isNotEmpty) item.category.toUpperCase(), shortDay(item.publishedAt)].join(' · '), style: TextStyle(color: scheme.outline, fontSize: 12, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  Text(item.title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                  if (item.excerpt.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(item.excerpt, maxLines: 3, overflow: TextOverflow.ellipsis, style: TextStyle(color: scheme.onSurfaceVariant)),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Cover extends StatelessWidget {
  const _Cover({required this.url, required this.ratio});

  final String url;
  final double ratio;

  @override
  Widget build(BuildContext context) => AspectRatio(
        aspectRatio: ratio,
        child: Image.network(
          url,
          fit: BoxFit.cover,
          errorBuilder: (_, _, _) => ColoredBox(color: Theme.of(context).colorScheme.surfaceContainerHighest, child: const Center(child: Icon(Icons.image_not_supported_outlined))),
        ),
      );
}

/// Satu berita lengkap. Isi sudah berupa blok aman dari server (tanpa HTML mentah).
class NewsDetailPage extends StatelessWidget {
  const NewsDetailPage({super.key, required this.slug});

  final String slug;

  @override
  Widget build(BuildContext context) {
    final repo = ExtrasRepository.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Berita')),
      body: LoadView<NewsDetail>(
        load: () => repo.newsDetail(slug),
        builder: (context, d) {
          final scheme = Theme.of(context).colorScheme;
          return ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
            children: [
              if (d.item.coverUrl != null)
                ClipRRect(borderRadius: BorderRadius.circular(12), child: _Cover(url: d.item.coverUrl!, ratio: 16 / 9)),
              const SizedBox(height: 14),
              Text([if (d.item.category.isNotEmpty) d.item.category.toUpperCase(), dayLabel(d.item.publishedAt)].join(' · '), style: TextStyle(color: scheme.outline, fontSize: 12, fontWeight: FontWeight.w600)),
              const SizedBox(height: 6),
              Text(d.item.title, style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
              if (d.item.authorName.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Oleh ${d.item.authorName}', style: TextStyle(color: scheme.outline))),
              const SizedBox(height: 16),
              for (final b in d.blocks) _Block(b),
              if (d.gallery.length > 1) ...[
                const SizedBox(height: 8),
                SizedBox(
                  height: 110,
                  child: ListView.separated(
                    scrollDirection: Axis.horizontal,
                    itemCount: d.gallery.length,
                    separatorBuilder: (_, _) => const SizedBox(width: 8),
                    itemBuilder: (_, i) => ClipRRect(borderRadius: BorderRadius.circular(8), child: AspectRatio(aspectRatio: 4 / 3, child: Image.network(d.gallery[i], fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox()))),
                  ),
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}

class _Block extends StatelessWidget {
  const _Block(this.b);

  final NewsBlock b;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final base = theme.textTheme.bodyLarge?.copyWith(height: 1.5) ?? const TextStyle(height: 1.5);
    Widget rich(List<Inline> l, TextStyle style) => Text.rich(TextSpan(style: style, children: _spans(l, style)));
    Widget pad(Widget w, [double top = 0]) => Padding(padding: EdgeInsets.only(top: top, bottom: 12), child: w);
    switch (b.type) {
      case 'h2':
        return pad(rich(b.inlines, theme.textTheme.titleLarge!.copyWith(fontWeight: FontWeight.w800)), 8);
      case 'h3':
        return pad(rich(b.inlines, theme.textTheme.titleMedium!.copyWith(fontWeight: FontWeight.w700)), 4);
      case 'quote':
        return pad(
          Container(
            padding: const EdgeInsets.only(left: 12),
            decoration: BoxDecoration(border: Border(left: BorderSide(color: theme.colorScheme.primary, width: 3))),
            child: rich(b.inlines, base.copyWith(fontStyle: FontStyle.italic)),
          ),
        );
      case 'ul':
      case 'ol':
        return pad(
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (var i = 0; i < b.items.length; i++)
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [SizedBox(width: 24, child: Text(b.type == 'ol' ? '${i + 1}.' : '•', style: base)), Expanded(child: rich(b.items[i], base))]),
            ],
          ),
        );
      case 'img':
        return pad(
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: Image.network(b.src ?? '', semanticLabel: b.alt, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox()),
          ),
        );
      case 'hr':
        return const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Divider());
      default:
        return pad(rich(b.inlines, base));
    }
  }
}

List<InlineSpan> _spans(List<Inline> l, TextStyle style) => [
      for (final n in l)
        switch (n.type) {
          'bold' => TextSpan(style: const TextStyle(fontWeight: FontWeight.w800), children: _spans(n.children, style)),
          'italic' => TextSpan(style: const TextStyle(fontStyle: FontStyle.italic), children: _spans(n.children, style)),
          'br' => const TextSpan(text: '\n'),
          'link' => TextSpan(
              style: const TextStyle(decoration: TextDecoration.underline, color: Color(0xFF1F5FA8)),
              recognizer: TapGestureRecognizer()..onTap = () => _open(n.href),
              children: _spans(n.children, style),
            ),
          _ => TextSpan(text: n.text),
        },
    ];

/// Tautan relatif (`/...`) dibuka di web akademi; hanya http(s) dan mailto yang dilewatkan server.
void _open(String? href) {
  if (href == null) return;
  final u = Uri.tryParse(href);
  if (u == null) return;
  openExternal(u.hasScheme ? u : Uri.parse('$webUrl$href'));
}
