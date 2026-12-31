/// Links sent to the TV (phone/SPEC.md, "Sharing to the TV"): the one inside what another app shared, and the YouTube
/// video a link means, since every make of TV opens a video its own way.
library;

/// The first web link in [text] ("Watch this https://youtu.be/dQw4w9WgXcQ?si=x"), or null. The punctuation a sentence
/// puts after a link does not belong to it.
Uri? linkIn(String text) {
  for (final match in RegExp(r'https?://[^\s<>"]+', caseSensitive: false).allMatches(text)) {
    var link = match.group(0)!;
    while (link.isNotEmpty && '.,;:!?\'"»”’…'.contains(link[link.length - 1])) {
      link = link.substring(0, link.length - 1);
    }
    // A closing bracket belongs to the link only when it opened one ("…/Orbit_(app)").
    while (link.endsWith(')') && ')'.allMatches(link).length > '('.allMatches(link).length) {
      link = link.substring(0, link.length - 1);
    }
    final uri = webLink(link);
    if (uri != null) return uri;
  }
  return null;
}

/// [text] as an http or https link with a host, or null.
Uri? webLink(String text) {
  final uri = Uri.tryParse(text.trim());
  if (uri == null || (uri.scheme != 'http' && uri.scheme != 'https') || uri.host.isEmpty) return null;
  return uri;
}

/// YouTube's results for [words], as a link its apps on Android take. A space is %20, as Orbit Home sends it: `+` is for
/// forms, and not every app reads it as a space.
Uri youTubeResults(String words) =>
    Uri.parse('https://www.youtube.com/results?search_query=${Uri.encodeComponent(words)}');

/// A YouTube video: its id, and where to start, when the link says.
class YouTubeVideo {
  const YouTubeVideo(this.id, {this.start});

  final String id;

  /// As YouTube writes it: "90", "90s" or "1h2m3s".
  final String? start;

  static final RegExp _id = RegExp(r'^[A-Za-z0-9_-]{6,20}$');
  static final RegExp _start = RegExp(r'^[0-9hms]{1,12}$');

  /// The video [link] means (youtu.be/…, youtube.com/watch?v=…, /shorts/…, /live/…, /embed/…, on www, m or music), or
  /// null for any other link.
  static YouTubeVideo? of(Uri link) {
    var host = link.host.toLowerCase();
    for (final front in const ['www.', 'm.', 'music.']) {
      if (host.startsWith(front)) host = host.substring(front.length);
    }
    final path = link.pathSegments.where((p) => p.isNotEmpty).toList();
    final Map<String, String> query;
    try {
      query = link.queryParameters;
    } on FormatException {
      return null;
    }
    String? id;
    if (host == 'youtu.be') {
      if (path.isNotEmpty) id = path.first;
    } else if (host == 'youtube.com') {
      if (path.length == 1 && path.first == 'watch') {
        id = query['v'];
      } else if (path.length >= 2 && const {'shorts', 'live', 'embed'}.contains(path.first)) {
        id = path[1];
      }
    }
    if (id == null || !_id.hasMatch(id)) return null;
    final start = query['t'] ?? query['start'];
    return YouTubeVideo(id, start: start != null && _start.hasMatch(start) ? start : null);
  }

  /// The video's page, the plain form every Android app of YouTube's takes.
  Uri get watch => Uri.https('www.youtube.com', '/watch', {'v': id, 't': ?start});

  @override
  bool operator ==(Object other) => other is YouTubeVideo && other.id == id && other.start == start;

  @override
  int get hashCode => Object.hash(id, start);

  @override
  String toString() => 'YouTubeVideo($id, $start)';
}
