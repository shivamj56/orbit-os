import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

/// What only the phone itself can do for the page: haptics, the hardware volume keys, keeping the screen on,
/// leaving to the background on Back.
abstract interface class NativeHost {
  /// The `haptic` op's kinds.
  static const Set<String> hapticKinds = {'tick', 'light', 'medium', 'heavy', 'success', 'error'};

  /// "android" or "ios".
  String get platform;

  /// The phone's own volume keys can turn the TV up and down (Android); iOS lets no app take them.
  bool get hasVolumeKeys;

  /// The app carries Orbit Live TV to put on a TV (assets/setup/orbit-live.apk, pubspec.yaml). The iPhone app does not:
  /// App Review asks for the right to every channel an app brings.
  bool get carriesLiveTv;

  /// The ways this phone signs in, in the order the page shows them: Google; on an iPhone Apple first, then Google.
  List<String> get signInWays;

  /// Called with "up" or "down" for each press (and auto-repeat) of a volume key while [setVolumeKeys] is on.
  set onVolumeKey(void Function(String dir)? handler);

  /// On: the phone's volume keys are taken (both down and up are consumed) and reported; off: they set the phone's own
  /// volume as usual.
  Future<void> setVolumeKeys(bool on);

  /// How this phone listens, for speaking to the TV (phone/SPEC.md): "system" when the phone shows a window of its own
  /// for it (Android), "page" when the page shows it ([onHearing] says how it goes: an iPhone), null when it cannot.
  Future<String?> voice();

  /// Listens once in [language] ("hi-IN") and gives what was heard, the best guess first; empty when nothing was.
  /// [prompt] stands in the phone's own window.
  Future<List<String>> listen(String language, {String? prompt});

  /// Ends a [listen] the page shows: what was heard so far is the answer.
  Future<void> stopListening();

  /// While the page shows it: the words so far, and how loud it is (0 to 1).
  set onHearing(void Function(String words, double level)? handler);

  /// One picture from the phone's own picker, as a JPEG no larger than a TV needs; null when none was chosen. Throws a
  /// [PhotoFailure] for one that cannot be read. No permission is asked for: the picker gives Orbit that one alone.
  Future<Uint8List?> pickPhoto();

  /// What Android lets Orbit offer to add with one tap (phone/SPEC.md, "The remote outside the app"): "tile", the
  /// remote's button in the notification panel, and "widget", on the home screen. Empty on an iPhone.
  Future<List<String>> quickAdds();

  /// Android's own question whether to add "tile" or "widget"; true when the person said yes (or it was there already).
  Future<bool> addQuick(String what);

  /// The TV these work, by name; null when none is chosen.
  Future<void> setQuickTv(String? name);

  /// Called when another app shares something to Orbit while it runs ([takeShared] then gives it).
  set onShared(void Function()? handler);

  /// What another app shared to Orbit and nobody took yet, or null. Each share is given once.
  Future<Shared?> takeShared();

  Future<void> setKeepAwake(bool on);

  Future<void> haptic(String kind);

  /// Back with nowhere to go back to: the app goes behind, like Home, so opening it again is instant.
  Future<void> moveToBack();

  /// The app's cache directory (icons), or null.
  Future<Directory?> cacheDirectory();

  /// Opens [url] in the phone's browser (Orbit's public pages); false when nothing could open it.
  Future<bool> openUrl(String url);
}

/// [NativeHost.listen] could not start: the person said no to the microphone ([denied]), or the phone cannot listen now.
class ListenFailure implements Exception {
  const ListenFailure(this.denied);

  final bool denied;

  @override
  String toString() => 'ListenFailure(denied: $denied)';
}

/// [NativeHost.pickPhoto]: the picture could not be read, or the phone has no picker.
class PhotoFailure implements Exception {
  const PhotoFailure(this.reason);

  final String reason;

  @override
  String toString() => 'PhotoFailure($reason)';
}

/// What another app shared to Orbit: its text (a link, most often with words round it), and the title it gave.
class Shared {
  const Shared(this.text, {this.title});

  final String text;
  final String? title;
}

/// [NativeHost] on the phone: MainActivity.kt answers `dev.shiv.orbit/native` on Android, NativeChannel.swift on an
/// iPhone, where Back and the volume keys do not exist for an app.
class PlatformNativeHost implements NativeHost {
  PlatformNativeHost() {
    _channel.setMethodCallHandler(_onCall);
  }

  static final bool _ios = Platform.isIOS;

  @override
  String get platform => _ios ? 'ios' : 'android';

  @override
  bool get hasVolumeKeys => !_ios;

  @override
  bool get carriesLiveTv => !_ios;

  @override
  List<String> get signInWays => _ios ? const ['apple', 'google'] : const ['google'];

  static const MethodChannel _channel = MethodChannel('dev.shiv.orbit/native');

  void Function(String dir)? _onVolumeKey;
  void Function()? _onShared;
  void Function(String words, double level)? _onHearing;
  bool? _volumeKeysSent;
  bool? _awakeSent;

  @override
  set onVolumeKey(void Function(String dir)? handler) => _onVolumeKey = handler;

  @override
  set onShared(void Function()? handler) => _onShared = handler;

  @override
  set onHearing(void Function(String words, double level)? handler) => _onHearing = handler;

  @override
  Future<String?> voice() async {
    try {
      return await _channel.invokeMethod<String>('voice');
    } on Object catch (e) {
      debugPrint('orbit: no listening on this phone: $e');
      return null;
    }
  }

  @override
  Future<List<String>> listen(String language, {String? prompt}) async {
    try {
      return await _channel.invokeListMethod<String>('listen', {'language': language, 'prompt': prompt}) ?? const [];
    } on PlatformException catch (e) {
      throw ListenFailure(e.code == 'denied');
    }
  }

  @override
  Future<void> stopListening() async {
    try {
      await _channel.invokeMethod<void>('stopListening');
    } on Object catch (e) {
      debugPrint('orbit: listening not ended: $e');
    }
  }

  @override
  Future<Uint8List?> pickPhoto() async {
    try {
      return await _channel.invokeMethod<Uint8List>('pickPhoto');
    } on PlatformException catch (e) {
      throw PhotoFailure(e.code);
    }
  }

  @override
  Future<List<String>> quickAdds() async {
    if (_ios) return const [];
    try {
      return await _channel.invokeListMethod<String>('quickAdds') ?? const [];
    } on Object catch (e) {
      debugPrint('orbit: no tile or widget to offer: $e');
      return const [];
    }
  }

  @override
  Future<bool> addQuick(String what) async {
    try {
      return await _channel.invokeMethod<bool>('addQuick', what) ?? false;
    } on Object catch (e) {
      debugPrint('orbit: $what not added: $e');
      return false;
    }
  }

  @override
  Future<void> setQuickTv(String? name) async {
    if (_ios) return;
    try {
      await _channel.invokeMethod<void>('setQuickTv', name);
    } on Object catch (e) {
      debugPrint('orbit: the widget was not told its TV: $e');
    }
  }

  @override
  Future<Shared?> takeShared() async {
    try {
      final given = await _channel.invokeMapMethod<String, Object?>('takeShared');
      final text = given?['text'];
      final title = given?['title'];
      return text is String ? Shared(text, title: title is String && title.trim().isNotEmpty ? title.trim() : null) : null;
    } on Object catch (e) {
      debugPrint('orbit: nothing shared could be read: $e');
      return null;
    }
  }

  Future<Object?> _onCall(MethodCall call) async {
    if (call.method == 'shared') _onShared?.call();
    if (call.method == 'hearing') {
      final args = call.arguments;
      if (args is Map) {
        final words = args['words'];
        final level = args['level'];
        _onHearing?.call(words is String ? words : '', level is num ? level.toDouble().clamp(0, 1) : 0);
      }
    }
    if (call.method == 'volumeKey') {
      final args = call.arguments;
      final dir = args is Map ? args['dir'] : null;
      if (dir == 'up' || dir == 'down') _onVolumeKey?.call(dir as String);
    }
    return null;
  }

  @override
  Future<void> setVolumeKeys(bool on) async {
    if (!hasVolumeKeys || _volumeKeysSent == on) return;
    _volumeKeysSent = on;
    try {
      await _channel.invokeMethod<void>('setVolumeKeys', on);
    } on Object catch (e) {
      _volumeKeysSent = null;
      debugPrint('orbit: volume keys not switched: $e');
    }
  }

  @override
  Future<void> setKeepAwake(bool on) async {
    if (_awakeSent == on) return;
    _awakeSent = on;
    try {
      await WakelockPlus.toggle(enable: on);
    } on Object catch (e) {
      _awakeSent = null;
      debugPrint('orbit: keep-awake not switched: $e');
    }
  }

  @override
  Future<void> haptic(String kind) async {
    try {
      switch (kind) {
        case 'tick':
          await HapticFeedback.selectionClick();
        case 'light':
          await HapticFeedback.lightImpact();
        case 'medium' || 'success':
          await HapticFeedback.mediumImpact();
        case 'heavy':
          await HapticFeedback.heavyImpact();
        case 'error':
          await HapticFeedback.heavyImpact();
          await Future<void>.delayed(const Duration(milliseconds: 110));
          await HapticFeedback.heavyImpact();
      }
    } on Object catch (e) {
      debugPrint('orbit: haptic $kind: $e');
    }
  }

  /// An iPhone has no Back with nowhere to go, and an iOS app never closes itself: nothing happens there.
  @override
  Future<void> moveToBack() async {
    if (_ios) return;
    try {
      await _channel.invokeMethod<void>('moveTaskToBack');
    } on Object {
      await SystemNavigator.pop();
    }
  }

  @override
  Future<Directory?> cacheDirectory() async {
    try {
      final path = await _channel.invokeMethod<String>('cacheDir');
      return path == null ? null : Directory(path);
    } on Object catch (e) {
      debugPrint('orbit: no cache directory: $e');
      return null;
    }
  }

  @override
  Future<bool> openUrl(String url) async {
    try {
      return await _channel.invokeMethod<bool>('openUrl', url) ?? false;
    } on Object catch (e) {
      debugPrint('orbit: link not opened: $e');
      return false;
    }
  }
}
