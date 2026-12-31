// Fakes and helpers shared by the tests: no platform channels, real sockets on 127.0.0.1 only.
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:orbit/native/native_host.dart';
import 'package:orbit/tv/discovery.dart';
import 'package:orbit/tv/models.dart';
import 'package:orbit/tv/remote.dart';
import 'package:orbit/tv/subnet_scan.dart';
import 'package:orbit/tv/tv_client.dart';
import 'package:orbit/tv/tv_link.dart';
import 'package:orbit/tv/tv_store.dart';

import 'mock_tv.dart';

/// Short timings so a whole pairing, a 401 and an outage fit in a second or two.
const LinkTimings fastTimings = LinkTimings(
  poll: Duration(milliseconds: 60),
  retry: Duration(milliseconds: 60),
  codeShown: Duration(seconds: 2),
  searchAgain: [Duration(milliseconds: 150)],
  afterAction: Duration(milliseconds: 10),
  relocate: Duration(milliseconds: 200),
);

/// An mDNS that "sees" [tvs] at once.
class FakeNsd implements NsdBrowser {
  FakeNsd([this.tvs = const [], this.namesOnly = const []]);

  List<FoundTv> tvs;
  List<String> namesOnly;
  int runs = 0;

  @override
  Future<void> browse(Duration window, void Function(FoundTv tv) onFound, void Function(String name) onNameOnly) async {
    runs++;
    tvs.forEach(onFound);
    namesOnly.forEach(onNameOnly);
    await Future<void>.delayed(window);
  }
}

class FakeNative implements NativeHost {
  FakeNative({this.platform = 'android'})
    : hasVolumeKeys = platform == 'android',
      carriesLiveTv = platform == 'android',
      signInWays = platform == 'ios' ? const ['apple', 'google'] : const ['google'],
      quick = platform == 'ios' ? const [] : const ['tile', 'widget'];

  @override
  final String platform;

  @override
  final bool hasVolumeKeys;

  @override
  final bool carriesLiveTv;

  @override
  final List<String> signInWays;

  void Function(String dir)? volumeKeyHandler;
  final List<bool> volumeKeys = [];
  final List<bool> keepAwake = [];
  final List<String> haptics = [];
  int movedToBack = 0;
  Directory? cache;

  @override
  set onVolumeKey(void Function(String dir)? handler) => volumeKeyHandler = handler;

  @override
  Future<void> setVolumeKeys(bool on) async => volumeKeys.add(on);

  /// What the phone can do about listening, what the next listen hears, and the ones asked for.
  String? voiceKind = 'system';
  List<String> hears = const [];
  Object? listenFails;
  final List<String> listened = [];
  int listeningStopped = 0;
  void Function(String words, double level)? hearingHandler;

  @override
  Future<String?> voice() async => voiceKind;

  @override
  Future<List<String>> listen(String language, {String? prompt}) async {
    listened.add('$language|${prompt ?? ''}');
    final fails = listenFails;
    if (fails != null) throw fails;
    return hears;
  }

  @override
  Future<void> stopListening() async => listeningStopped++;

  @override
  set onHearing(void Function(String words, double level)? handler) => hearingHandler = handler;

  /// The picture the next pick gives (null: none chosen), or the failure it ends with.
  Uint8List? photo;
  PhotoFailure? photoFails;

  @override
  Future<Uint8List?> pickPhoto() async {
    final fails = photoFails;
    if (fails != null) throw fails;
    return photo;
  }

  final List<String> quick;
  final List<String> quickAdded = [];
  final List<String?> quickTvs = [];

  @override
  Future<List<String>> quickAdds() async => quick;

  @override
  Future<bool> addQuick(String what) async {
    quickAdded.add(what);
    return true;
  }

  @override
  Future<void> setQuickTv(String? name) async => quickTvs.add(name);

  void Function()? sharedHandler;
  Shared? shared;

  @override
  set onShared(void Function()? handler) => sharedHandler = handler;

  @override
  Future<Shared?> takeShared() async {
    final given = shared;
    shared = null;
    return given;
  }

  @override
  Future<void> setKeepAwake(bool on) async => keepAwake.add(on);

  @override
  Future<void> haptic(String kind) async => haptics.add(kind);

  @override
  Future<void> moveToBack() async => movedToBack++;

  @override
  Future<Directory?> cacheDirectory() async => cache;

  final List<String> opened = [];

  @override
  Future<bool> openUrl(String url) async {
    opened.add(url);
    return true;
  }
}

/// A link whose discovery scans only 127.0.0.1 at [tv]'s port, with [nsd] for mDNS.
TvLink linkFor(
  MockTv? tv, {
  MemoryTvStore? store,
  FakeNsd? nsd,
  LinkTimings timings = fastTimings,
  Duration clientTimeout = const Duration(seconds: 2),
}) {
  return TvLink(
    store: store ?? MemoryTvStore(),
    client: TvClient(timeout: clientTimeout),
    discovery: TvDiscovery(
      nsd: nsd ?? FakeNsd(),
      scanner: SubnetScanner(port: tv?.port ?? 9, targets: () async => tv == null ? <String>[] : ['127.0.0.1']),
      nsdWindow: const Duration(milliseconds: 30),
    ),
    timings: timings,
  );
}

/// A remote with only the Wi-Fi path (no Firebase), as when Firebase does not start.
TvRemote wifiOnly(TvLink link) => TvRemote(wifi: link)..cloudUnavailable();

/// The message inside a script from receiveScript: `...f(JSON.parse("<literal>"));})();`.
Map<String, Object?> messageOf(String script) {
  const head = 'f(JSON.parse(';
  final start = script.indexOf(head);
  final end = script.lastIndexOf('));})();');
  if (start < 0 || end < 0) throw FormatException('not a receive script', script);
  final literal = script.substring(start + head.length, end);
  final text = jsonDecode(literal) as String;
  return (jsonDecode(text) as Map).cast<String, Object?>();
}
