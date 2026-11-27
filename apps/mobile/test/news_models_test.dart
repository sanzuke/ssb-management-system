import 'package:flutter_test/flutter_test.dart';
import 'package:ssb_mobile/core/models_news.dart';

void main() {
  test('berita: ringkasan dan isi diurai dari JSON API (judul dua bahasa memakai id)', () {
    final d = NewsDetail.fromJson({
      'slug': 'juara',
      'title': {'id': 'Juara!', 'en': 'Champions'},
      'excerpt': {'id': 'Ringkas'},
      'category': 'Prestasi',
      'coverUrl': 'https://x/media/1',
      'publishedAt': '2026-11-20T03:00:00.000Z',
      'authorName': 'Sekum',
      'galleryUrls': ['https://x/media/2'],
      'blocks': {
        'id': [
          {'t': 'h2', 'c': [{'t': 'text', 'v': 'Judul'}]},
          {'t': 'p', 'c': [{'t': 'text', 'v': 'Halo '}, {'t': 'bold', 'c': [{'t': 'text', 'v': 'dunia'}]}]},
          {'t': 'ul', 'items': [[{'t': 'text', 'v': 'satu'}], [{'t': 'text', 'v': 'dua'}]]},
          {'t': 'img', 'src': 'https://x/media/3', 'alt': 'foto'},
          {'t': 'hr'},
        ],
      },
    });
    expect(d.item.title, 'Juara!');
    expect(d.item.excerpt, 'Ringkas');
    expect(d.blocks.map((b) => b.type), ['h2', 'p', 'ul', 'img', 'hr']);
    expect(d.blocks[1].inlines[1].type, 'bold');
    expect(d.blocks[1].inlines[1].children.single.text, 'dunia');
    expect(d.blocks[2].items.length, 2);
    expect(d.blocks[3].src, 'https://x/media/3');
    expect(d.gallery, ['https://x/media/2']);
  });

  test('daftar berita kosong tidak error', () {
    final p = NewsPage.fromJson({'items': [], 'total': 0, 'page': 1, 'pageSize': 10});
    expect([p.items.length, p.total], [0, 0]);
  });
}
