import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../tv/brands/brand.dart';
import '../tv/brands/direct_link.dart';
import '../tv/models.dart' show OpError;
import '../tv/tv_client.dart';
import '../tv/tv_store.dart';

/// How a press from outside the app went.
enum QuickAnswer {
  done,

  /// No TV was chosen on this phone yet, or it is not paired any more: that takes the app.
  noTv,

  /// The TV did not answer (off, or the phone is away from the home Wi-Fi).
  away,

  /// The TV has no such key (a Roku player's volume).
  cannot,
}

/// The remote outside the app (phone/SPEC.md, "The remote outside the app"): one press at a time, for the widget on the
/// phone's home screen. It runs in an engine of its own without the page (QuickRemote.kt starts it and lets it go), so it
/// reads which TV was chosen from the same store the app keeps it in, and only over the home Wi-Fi.
class QuickRemote {
  QuickRemote({
    required this._store,
    required this._client,
    required this._direct,
    this.wait = const Duration(seconds: 8),
  }) {
    // Not in front: it connects at a press, and asks and searches nothing by itself in between.
    _direct.setForeground(false);
  }

  final TvStore _store;
  final TvClient _client;
  final DirectLink _direct;

  /// How long a TV of another make has to take the connection.
  final Duration wait;

  /// What a widget may ask for, nothing else: each is a key or a media word of the bridge's, or `sleep`.
  static const Set<String> presses = {
    RemoteKey.volumeUp, RemoteKey.volumeDown, RemoteKey.mute, RemoteKey.playPause, 'sleep', //
  };

  Future<QuickAnswer> press(String what) async {
    if (!presses.contains(what)) return QuickAnswer.cannot;
    await _direct.ready;
    try {
      return _direct.active ? await _pressOther(what) : await _pressOrbit(what);
    } on OpError catch (e) {
      return switch (e.status) {
        401 || 403 => QuickAnswer.noTv,
        501 => QuickAnswer.cannot,
        _ => QuickAnswer.away,
      };
    } on Object catch (e) {
      debugPrint('orbit: a press from the widget failed: $e');
      return QuickAnswer.away;
    }
  }

  /// A TV with Orbit OS: straight to its door, as the app does it.
  Future<QuickAnswer> _pressOrbit(String what) async {
    final kept = await _store.load();
    final tv = kept.tv;
    final token = kept.token;
    if (tv == null || token == null) return QuickAnswer.noTv;
    final (path, body) = switch (what) {
      RemoteKey.playPause => ('/api/media', {'action': what}),
      'sleep' => ('/api/sleep', const <String, Object?>{}),
      _ => ('/api/key', {'key': what}),
    };
    try {
      await _client.postJson(tv.address, tv.port, path, body, token: token);
      return QuickAnswer.done;
    } on TvUnreachableException {
      return QuickAnswer.away;
    } on TvHttpException catch (e) {
      return e.status == 401 ? QuickAnswer.noTv : QuickAnswer.away;
    }
  }

  /// A TV of another make: its link connects by itself once read; the key goes when it has.
  Future<QuickAnswer> _pressOther(String what) async {
    if (!await _connected()) return QuickAnswer.away;
    if (what == 'sleep') {
      await _direct.sleep();
    } else {
      await _direct.key(what);
    }
    return QuickAnswer.done;
  }

  Future<bool> _connected() async {
    if (_direct.isConnected) return true;
    final up = Completer<bool>();
    _direct.onConnectedChanged = (on) {
      if (on && !up.isCompleted) up.complete(true);
    };
    try {
      // One that lost its connection meanwhile (the phone slept) tries again now, not at the link's next turn.
      if (!_direct.connecting) unawaited(_direct.again().then<void>((_) {}, onError: (Object _) {}));
      return _direct.isConnected || await up.future.timeout(wait, onTimeout: () => false);
    } finally {
      _direct.onConnectedChanged = null;
    }
  }

  void dispose() {
    _direct.dispose();
    _client.close();
  }
}

/// Answers QuickRemote.kt on `dev.shiv.orbit/quick`: `press(String)` -> a [QuickAnswer]'s name. `ready` goes out once it
/// listens.
void serveQuickRemote(QuickRemote remote) {
  const channel = MethodChannel('dev.shiv.orbit/quick');
  channel.setMethodCallHandler((call) async {
    if (call.method != 'press') return null;
    final what = call.arguments;
    return (what is String ? await remote.press(what) : QuickAnswer.cannot).name;
  });
  unawaited(channel.invokeMethod<void>('ready').catchError((Object _) {}));
}
