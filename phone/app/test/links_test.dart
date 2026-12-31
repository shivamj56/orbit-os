// Links shared to the TV (tv/links.dart): the link in what an app shares, and the YouTube video behind it.
import 'package:flutter_test/flutter_test.dart';
import 'package:orbit/tv/links.dart';

void main() {
  test('the link in what apps really share', () {
    const shares = {
      'https://youtu.be/dQw4w9WgXcQ?si=AbC_123': 'https://youtu.be/dQw4w9WgXcQ?si=AbC_123',
      'Hanuman Chalisa\nhttps://youtu.be/AETFvQonfV8': 'https://youtu.be/AETFvQonfV8',
      'Watch "Song" on YouTube https://www.youtube.com/watch?v=abcdefghijk.': 'https://www.youtube.com/watch?v=abcdefghijk',
      'See (https://example.com/a) now': 'https://example.com/a',
      'https://en.wikipedia.org/wiki/Orbit_(app)': 'https://en.wikipedia.org/wiki/Orbit_(app)',
      'देखो https://example.com/समाचार।': 'https://example.com/%E0%A4%B8%E0%A4%AE%E0%A4%BE%E0%A4%9A%E0%A4%BE%E0%A4%B0%E0%A5%A4',
      'HTTPS://EXAMPLE.com/x': 'https://example.com/x',
      'first https://a.example/1 then https://b.example/2': 'https://a.example/1',
    };
    shares.forEach((text, link) => expect('${linkIn(text)}', link, reason: text));
    for (final text in ['', 'no link here', 'http://', 'ftp://example.com/x', 'intent://scan/#Intent;end']) {
      expect(linkIn(text), isNull, reason: text);
    }
  });

  test('webLink takes http and https with a host, nothing else', () {
    expect(webLink(' https://example.com/a?b=1 '), Uri.parse('https://example.com/a?b=1'));
    for (final bad in ['javascript:alert(1)', 'file:///etc/hosts', 'https:///x', 'example.com', 'content://x/y', '']) {
      expect(webLink(bad), isNull, reason: bad);
    }
  });

  test('a YouTube video, however its link is written', () {
    const id = 'dQw4w9WgXcQ';
    for (final link in [
      'https://youtu.be/$id',
      'https://youtu.be/$id?si=zzz',
      'https://www.youtube.com/watch?v=$id&list=RD$id',
      'https://m.youtube.com/watch?v=$id',
      'https://music.youtube.com/watch?v=$id',
      'https://youtube.com/shorts/$id?feature=share',
      'https://www.youtube.com/live/$id',
      'https://www.youtube.com/embed/$id',
    ]) {
      expect(YouTubeVideo.of(Uri.parse(link)), const YouTubeVideo(id), reason: link);
    }
    expect(YouTubeVideo.of(Uri.parse('https://youtu.be/$id?t=1m30s')), const YouTubeVideo(id, start: '1m30s'));
    expect(YouTubeVideo.of(Uri.parse('https://youtu.be/$id?t=90'))!.watch, Uri.parse('https://www.youtube.com/watch?v=$id&t=90'));
    for (final link in [
      'https://www.youtube.com/@channel',
      'https://www.youtube.com/playlist?list=PL123456',
      'https://www.youtube.com/watch',
      'https://youtu.be/',
      'https://notyoutube.com/watch?v=$id',
      'https://youtube.com.evil.example/watch?v=$id',
      "https://youtu.be/a'b;rm",
    ]) {
      expect(YouTubeVideo.of(Uri.parse(link)), isNull, reason: link);
    }
    // A start that is not a time is left out rather than sent on.
    expect(YouTubeVideo.of(Uri.parse('https://youtu.be/$id?t=soon'))!.start, isNull);
  });
}
