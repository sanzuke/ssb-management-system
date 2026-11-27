/// Berita akademi di aplikasi: artikel terbit yang sama dengan landing page (menulis lewat web).
class NewsItem {
  NewsItem({required this.slug, required this.title, required this.excerpt, required this.category, required this.coverUrl, required this.publishedAt, required this.authorName});

  factory NewsItem.fromJson(Map<String, dynamic> j) => NewsItem(
        slug: j['slug'] as String,
        title: _id(j['title']),
        excerpt: _id(j['excerpt']),
        category: (j['category'] as String?) ?? '',
        coverUrl: j['coverUrl'] as String?,
        publishedAt: j['publishedAt'] as String,
        authorName: (j['authorName'] as String?) ?? '',
      );

  final String slug;
  final String title;
  final String excerpt;
  final String category;
  final String? coverUrl;
  final String publishedAt;
  final String authorName;
}

/// Teks dua bahasa di API: `{id, en?}`; aplikasi memakai bahasa Indonesia.
String _id(Object? v) => v is Map ? (v['id'] as String? ?? '') : (v as String? ?? '');

/// Teks bergaya di isi artikel: text, bold, italic, link, br (lihat `markdown.ts`).
class Inline {
  Inline({required this.type, this.text = '', this.href, this.children = const []});

  factory Inline.fromJson(Map<String, dynamic> j) => Inline(
        type: j['t'] as String,
        text: (j['v'] as String?) ?? '',
        href: j['href'] as String?,
        children: [for (final c in (j['c'] as List? ?? const [])) Inline.fromJson(c as Map<String, dynamic>)],
      );

  final String type;
  final String text;
  final String? href;
  final List<Inline> children;
}

/// Blok isi artikel: h2, h3, p, quote, ul, ol, img, hr.
class NewsBlock {
  NewsBlock({required this.type, this.inlines = const [], this.items = const [], this.src, this.alt = ''});

  factory NewsBlock.fromJson(Map<String, dynamic> j) {
    List<Inline> inl(Object? l) => [for (final c in (l as List? ?? const [])) Inline.fromJson(c as Map<String, dynamic>)];
    return NewsBlock(
      type: j['t'] as String,
      inlines: inl(j['c']),
      items: [for (final it in (j['items'] as List? ?? const [])) inl(it)],
      src: j['src'] as String?,
      alt: (j['alt'] as String?) ?? '',
    );
  }

  final String type;
  final List<Inline> inlines;
  final List<List<Inline>> items;
  final String? src;
  final String alt;
}

class NewsDetail {
  NewsDetail({required this.item, required this.blocks, required this.gallery});

  factory NewsDetail.fromJson(Map<String, dynamic> j) {
    final b = j['blocks'];
    final idBlocks = b is Map ? (b['id'] as List? ?? const []) : const [];
    return NewsDetail(
      item: NewsItem.fromJson(j),
      blocks: [for (final x in idBlocks) NewsBlock.fromJson(x as Map<String, dynamic>)],
      gallery: [for (final g in (j['galleryUrls'] as List? ?? const [])) g as String],
    );
  }

  final NewsItem item;
  final List<NewsBlock> blocks;
  final List<String> gallery;
}

class NewsPage {
  NewsPage({required this.items, required this.total});

  factory NewsPage.fromJson(Map<String, dynamic> j) => NewsPage(
        items: [for (final x in (j['items'] as List? ?? const [])) NewsItem.fromJson(x as Map<String, dynamic>)],
        total: (j['total'] as num?)?.toInt() ?? 0,
      );

  final List<NewsItem> items;
  final int total;
}
