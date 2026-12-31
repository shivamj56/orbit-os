import 'dart:async';

import 'package:http/http.dart' as http;

/// Whether Orbit Home is in Google Play, the app store Google TVs have (docs/play-tv.md). Asked of its public page, which is
/// there once it is published: from then on the phone offers to set a TV up without developer mode, with no update of its own.
/// The request carries nothing about the phone, the TV or the person.
class StoreCheck {
  StoreCheck({this._client});

  static final Uri page = Uri.parse('https://play.google.com/store/apps/details?id=dev.shiv.orbit.home');

  final http.Client? _client;
  bool _there = false;

  /// False too when nobody can say: offline, or a Google Play that does not answer. Asked again the next time then.
  Future<bool> there() async {
    if (_there) return true;
    final client = _client ?? http.Client();
    try {
      // Only the page itself counts: an address that sends on to another (a Wi-Fi's sign-in page) says nothing about it.
      final ask = http.Request('HEAD', page)..followRedirects = false;
      final reply = await client.send(ask).timeout(const Duration(seconds: 6));
      unawaited(reply.stream.drain<void>().catchError((Object _) {}));
      _there = reply.statusCode == 200;
    } on Object {
      // Developer mode is always there.
    } finally {
      if (_client == null) client.close();
    }
    return _there;
  }
}
