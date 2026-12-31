import 'dart:async';
import 'dart:collection';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;

import '../app/demo_store.dart';
import '../app/review_prompt.dart';
import '../cloud/drive.dart';
import '../native/native_host.dart';
import '../setup/setup_host.dart';
import '../setup/store_check.dart';
import '../tv/brands/brand.dart';
import '../tv/icon_cache.dart';
import '../tv/links.dart';
import '../tv/models.dart';
import '../tv/remote.dart';
import 'event_queue.dart';
import 'js_message.dart';
import 'request.dart';

/// Runs a script in the page.
typedef ScriptRunner = Future<void> Function(String script);

/// The page's side of Orbit (phone/SPEC.md, "The bridge"): messages from the `OrbitNative` channel in, replies and
/// events out through `window.orbitReceive(...)`.
///
/// A request with a non-zero id gets exactly one reply, `{"id","ok":true,"data"}` or `{"id","ok":false,"error",
/// "status"}`; id 0 gets none. Events are held until the page's `hello` (and again from the moment a new page starts
/// loading), then flushed after hello's reply.
class OrbitBridge {
  OrbitBridge({
    required this.remote,
    required this.native,
    required this.icons,
    SetupHost? setup,
    this.drive,
    this.demoStore,
    this.review,
    Future<String> Function(String key)? loadAsset,
    Future<Uint8List> Function(String key)? loadBytes,
    Future<bool> Function()? storeHasOrbit,
  })  : setup = setup ?? const _NoSetup(),
        _loadAsset = loadAsset ?? rootBundle.loadString,
        _loadBytes = loadBytes ?? _bundleBytes,
        _storeHasOrbit = storeHasOrbit ?? StoreCheck().there {
    _events = EventQueue(_send);
    remote.onStatus = (status) {
      _events.push('status', status.toJson());
      _tellQuick(status);
    };
    remote.onTvState = (state) => _events.push('tvstate', state);
    remote.onConnectedChanged = (_) => _applyVolumeKeys();
    remote.onAccount = (account) => _events.push('account', account);
    remote.help.onFrame = (frame) => _events.push('screen', frame);
    native.onVolumeKey = _onVolumeKey;
    native.onShared = () => unawaited(_takeShared());
    native.onHearing = (words, level) => _events.push('hearing', {'words': words, 'level': level});
    this.setup
      ..onAuthWaiting = (() => _events.push('setupAuth', {'state': 'waiting'}))
      ..onLine = ((line) => _events.push('setupLine', {'line': line}));
  }

  /// The TV over the home Wi-Fi or the cloud.
  final TvRemote remote;
  final NativeHost native;
  final IconCache icons;

  /// Orbit Setup: finding TVs, the TV's debugging connection, moving files (phone/SPEC.md, "Orbit Setup").
  final SetupHost setup;

  /// Backups in the person's own Google Drive (phone/SPEC.md, "Backups in Google Drive"); null in a build without.
  final DriveBackups? drive;

  /// Where demo mode is kept between starts of the app (phone/SPEC.md, "Demo mode").
  final DemoStore? demoStore;

  /// Google Play's review sheet, asked for once after a trial (phone/SPEC.md, "Asking for a review"); null in a build
  /// without.
  final ReviewPrompt? review;

  /// Reads one of the app's assets: the page's translations live in assets/ui/locales/ (phone/SPEC.md, "Languages").
  final Future<String> Function(String key) _loadAsset;

  /// Reads one of the app's assets as bytes: the bundled TV apps (assets/setup/, phone/SPEC.md "Orbit Setup").
  final Future<Uint8List> Function(String key) _loadBytes;

  /// Orbit Home is in the TVs' app store ([StoreCheck]).
  final Future<bool> Function() _storeHasOrbit;

  static Future<Uint8List> _bundleBytes(String key) async {
    final data = await rootBundle.load(key);
    return data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
  }

  /// The page shows the opening intro's first frame (`intro` op): the screen's own copy of the mark can go.
  void Function()? onIntro;

  /// Ops the phone answers itself even in demo mode; every other op is about the real TV, and is refused meanwhile.
  static const Set<String> phoneOps = {'demo', 'intro', 'haptic', 'keepAwake', 'openUrl', 'language', 'phone', 'quickAdd', 'listen',
    'stopListening', 'pickPhoto', 'storeHasOrbit', //
  };

  /// A language file's name: a plain BCP 47 tag ("hi", "pt-BR", "sr-Latn", "es-419"), never a path.
  static final RegExp languageTag = RegExp(r'^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$');

  /// Where `openUrl` may go: Orbit's public pages (privacy policy, account deletion, issues), nowhere else.
  static bool isPublicLink(String url) {
    final uri = Uri.tryParse(url.trim());
    if (uri == null || uri.scheme != 'https' || uri.hasPort || uri.userInfo.isNotEmpty) return false;
    final path = uri.path;
    return (uri.host == 'shivamj56.github.io' && path.startsWith('/orbit-os-site/')) ||
        (uri.host == 'github.com' && (path == '/shivamj56/orbit-os-site' || path.startsWith('/shivamj56/orbit-os-site/')));
  }
  late final EventQueue _events;
  ScriptRunner? _run;
  bool _keepAwake = false;
  bool _inFront = true;
  final _Serial _volume = _Serial();
  final _Slots _iconSlots = _Slots(2);

  /// Run just before hello's reply goes out (the screen sets the page's inset variables there).
  void Function()? beforeHelloReply;

  /// The events not yet delivered (until hello).
  EventQueue get events => _events;

  /// Where replies and events go. Until this is set they are dropped (events are held until hello anyway).
  void attach(ScriptRunner run) => _run = run;

  /// One message from `OrbitNative.postMessage`.
  void handleMessage(String raw) => unawaited(handle(raw));

  /// [handleMessage], for tests: completes when the reply (if any) has been sent.
  Future<void> handle(String raw) async {
    final request = BridgeRequest.parse(raw);
    if (request == null) {
      debugPrint('orbit: a message from the page could not be read');
      return;
    }
    Map<String, Object?> reply;
    try {
      final data = await _dispatch(request.op, request.args);
      reply = {'id': request.id, 'ok': true, 'data': data ?? const <String, Object?>{}};
    } on SetupError catch (e) {
      // phone/SPEC.md's setup failures carry a `reason`, not a `status`.
      reply = {'id': request.id, 'ok': false, 'reason': e.reason, 'error': e.message};
    } on DriveError catch (e) {
      // Drive's too: the page chooses its way out (sign in, try again) by it.
      reply = {'id': request.id, 'ok': false, 'reason': e.reason, 'error': e.message, 'status': _driveStatus(e.reason)};
    } on OpError catch (e) {
      reply = {'id': request.id, 'ok': false, 'error': e.message, 'status': e.status};
    } on Object catch (e, stack) {
      debugPrint('orbit: ${request.op} failed: $e\n$stack');
      reply = {'id': request.id, 'ok': false, 'error': 'Something went wrong in Orbit.', 'status': 0};
    }
    final hello = request.op == 'hello';
    if (hello) beforeHelloReply?.call();
    if (request.id != 0) _send(reply);
    if (hello) _events.open();
  }

  /// A new page started loading: hold events for it, starting with where things stand now. Help mode ends (the new
  /// page starts on the remote, not on its Help page).
  void pageStarted() {
    remote.help.stop();
    _events.close();
    _events.push('status', remote.status.toJson());
    _events.push('account', remote.accountJson);
    final state = remote.tvState;
    if (state != null) _events.push('tvstate', state);
  }

  /// The app came to the front (resumed) or left it (paused).
  void lifecycle({required bool resumed}) {
    if (_inFront == resumed) return;
    _inFront = resumed;
    remote.setForeground(resumed);
    unawaited(native.setKeepAwake(_keepAwake && resumed));
    _events.push('lifecycle', {'state': resumed ? 'resumed' : 'paused'});
    if (resumed) _applyVolumeKeys();
  }

  Future<Object?> _dispatch(String op, Args a) async {
    final link = remote.wifi;
    // Demo mode: the page talks to its pretend TV, and nothing of the page's reaches a real one.
    if (remote.demo && !phoneOps.contains(op)) {
      throw const OpError(409, 'Orbit is showing its demo. Leave the demo to use your TV.');
    }
    // A TV of another make (phone/SPEC.md, "Every TV"): the TV ops go to its own link.
    if (remote.directActive && directOps.contains(op)) return _direct(op, a);
    switch (op) {
      case 'hello':
        // Orbit may have been started by a share: it waits in the phone's own side until the page is there.
        unawaited(_takeShared());
        return (await remote.hello()).toJson();
      case 'status':
        await link.ready;
        return remote.status.toJson();
      case 'discover':
        return {
          'found': [for (final tv in await remote.discover()) tv.toJson()],
        };
      case 'connect':
        return (await remote.connect(
          checkedHost(a.text('address', max: 253)),
          a.port('port'),
          kind: a.has('kind') ? a.text('kind', max: 16).trim() : null,
          name: a.has('name') ? a.text('name', max: 128, allowEmpty: true) : null,
          model: a.has('model') ? a.text('model', max: 128, allowEmpty: true) : null,
        )).toJson();
      case 'manualAddress':
        final (host, port) = parseTypedAddress(a.text('address', max: 300));
        return (await remote.connectTyped(host, port)).toJson();
      case 'askCode':
        await remote.askCode();
        return const <String, Object?>{};
      case 'again':
        return (await remote.again()).toJson();
      case 'wake' || 'installLive' || 'screen':
        throw const OpError(501, 'This works only with a TV of another make.');
      case 'pair':
        return (await remote.pair(remote.directActive ? _hexCode(a) : _code(a))).toJson();
      case 'forget':
        return (await remote.forget()).toJson();
      case 'state':
        return remote.fetchState();
      case 'apps':
        return remote.getJson('/api/apps');
      case 'icon':
        return _icon(a.text('pkg', max: 255).trim());
      case 'key':
        await remote.postJson('/api/key', {'key': a.word('key')});
        remote.pollSoon();
        return const <String, Object?>{};
      case 'media':
        await remote.postJson('/api/media', {'action': a.word('action')});
        remote.pollSoon();
        return const <String, Object?>{};
      case 'volume':
        final level = a.number('level');
        final answer = await remote.postJson('/api/volume', {'level': level});
        remote.pollSoon();
        final volume = answer is Map ? answer['volume'] : null;
        final max = answer is Map ? answer['max'] : null;
        return {'volume': volume is num ? volume : level, 'max': max is num ? max : 100};
      case 'volumeStep':
        await _volumeStep(_dir(a));
        return const <String, Object?>{};
      case 'type':
        return remote.postJson('/api/type', {
          'text': a.text('text', max: 4000, allowEmpty: true),
          'submit': a.flag('submit', fallback: false),
        });
      case 'open':
        return remote.postJson('/api/open', {'url': '${_webLink(a)}'});
      case 'search':
        // YouTube's own results, or the TV's search over all its apps: with no box open, Orbit Home opens it.
        final words = _searchWords(a);
        return a.flag('youTube', fallback: false)
            ? remote.postJson('/api/open', {'url': '${youTubeResults(words)}'})
            : remote.postJson('/api/type', {'text': words, 'submit': true});
      // What only a TV with Orbit Home 3.6 has (GET /api/state, "can"): the page offers it when the TV says so.
      case 'message':
        return remote.postJson('/api/message', {'text': _messageText(a), 'from': _messageFrom(a)});
      case 'timer':
        return remote.postJson('/api/timer', {'minutes': a.number('minutes').round()});
      case 'inputs':
        final answer = await remote.postJson('/api/inputs', const <String, Object?>{});
        final inputs = answer is Map ? answer['inputs'] : null;
        return inputs is List ? inputs : const <Object?>[];
      case 'input':
        await remote.postJson('/api/inputs', {'id': a.text('id', max: 256).trim()});
        return const <String, Object?>{};
      case 'care':
        return remote.postJson('/api/care', {if (a.flag('clear', fallback: false)) 'clear': true});
      case 'kids':
        return remote.postJson('/api/kids', _kids(a));
      case 'cricket':
        final teams = a.raw('teams');
        return remote.postJson('/api/cricket', {
          if (teams is List)
            'teams': [
              for (final team in teams.take(12))
                if (team is String && team.trim().isNotEmpty && team.length <= 40) team.trim(),
            ],
        });
      case 'self':
        // A TV that was set up on the TV itself (phone/SPEC.md, "Without developer mode").
        return remote.postJson('/api/self', {
          if (a.has('home')) 'home': a.word('home'),
          if (a.flag('leave', fallback: false)) 'leave': true,
          if (a.flag('update', fallback: false)) 'update': true,
        });
      case 'look':
        return remote.postJson('/api/look', {
          if (a.has('layout')) 'layout': a.word('layout'),
          if (a.has('dim')) 'dim': a.number('dim').round(),
          if (a.has('wallpaper')) 'wallpaper': a.flag('wallpaper'),
          if (a.has('name')) 'name': a.text('name', max: 80, allowEmpty: true).trim(),
          if (a.flag('thumb', fallback: false)) 'thumb': true,
        });
      case 'wallpaper':
        return _wallpaper(a);
      case 'launch':
        final pkg = a.text('pkg', max: 255).trim();
        if (!IconCache.packageName.hasMatch(pkg)) throw const OpError(400, 'That is not an app.');
        final answer = await remote.postJson('/api/launch', {'pkg': pkg});
        remote.pollSoon();
        return answer;
      case 'sleep':
        await remote.postJson('/api/sleep', const <String, Object?>{});
        return const <String, Object?>{};
      case 'pointer':
        return _pointer(a);
      case 'help':
        return remote.help.set(a.flag('on'));
      case 'tapAt':
        return remote.postJson('/api/pointer', {
          'action': 'tap',
          'x': _tvPixel(a, 'x', 1280),
          'y': _tvPixel(a, 'y', 720),
        });
      case 'haptic':
        final kind = a.text('kind', max: 16).trim();
        if (!NativeHost.hapticKinds.contains(kind)) throw OpError(400, 'No haptic called "$kind".');
        unawaited(native.haptic(kind));
        return null;
      case 'keepAwake':
        _keepAwake = a.flag('on');
        unawaited(native.setKeepAwake(_keepAwake && _inFront));
        return const <String, Object?>{};
      case 'settings':
        if (a.has('volumeKeys')) {
          final on = a.flag('volumeKeys');
          // After the saved settings are read, so the page's word is the one that stays.
          await link.ready;
          link.setVolumeKeys(on);
          _applyVolumeKeys();
        }
        return const <String, Object?>{};
      case 'account':
        return remote.account();
      case 'signIn':
        final way = a.has('with') ? a.text('with', max: 16).trim() : 'google';
        if (way != 'google' && way != 'apple') throw OpError(400, 'No sign-in called "$way".');
        return remote.signIn(apple: way == 'apple');
      case 'signOut':
        return remote.signOut();
      case 'linkTv':
        return remote.linkTv(_linkCode(a));
      case 'unlinkTv':
        return remote.unlinkTv();
      case 'deleteAccount':
        return remote.deleteAccount(backups: a.flag('backups', fallback: true), drive: drive);
      case 'backupSave':
        final email = await remote.backupEmail();
        final upload = BackupUpload.fromPage(
          text: a.text('text', max: BackupUpload.maxBytes),
          tv: a.text('tv', max: 256, allowEmpty: true),
          address: a.text('address', max: 256, allowEmpty: true),
          model: a.has('model') ? a.text('model', max: 256, allowEmpty: true) : null,
          at: a.has('at') ? a.number('at').round() : DateTime.now().millisecondsSinceEpoch,
        );
        return _drive().save(email, upload);
      case 'backupList':
        final email = await remote.backupEmail();
        return {'backups': await _drive().list(email), 'email': email};
      case 'backupLoad':
        final email = await remote.backupEmail();
        return {'text': await _drive().load(email, a.text('id', max: 256).trim())};
      case 'backupDelete':
        final email = await remote.backupEmail();
        await _drive().delete(email, a.text('id', max: 256).trim());
        return const <String, Object?>{};
      case 'demo':
        if (a.has('on')) {
          final on = a.flag('on');
          remote.setDemo(on);
          unawaited(demoStore?.save(on));
          _applyVolumeKeys();
        }
        return {'on': remote.demo};
      case 'intro':
        onIntro?.call();
        return null;
      case 'askReview':
        // After a trial of a real TV only: in demo mode this op is refused above, like every op about a TV.
        return {'asked': await review?.ask() ?? false};
      case 'language':
        return {'texts': await _languageTexts(a.text('code', max: 24).trim())};
      case 'phone':
        return {
          'platform': native.platform,
          'volumeKeys': native.hasVolumeKeys,
          'signIn': native.signInWays,
          'quick': await native.quickAdds(),
          'voice': await native.voice(),
          'liveTv': native.carriesLiveTv,
        };
      case 'listen':
        final language = a.text('language', max: 24).trim();
        if (!languageTag.hasMatch(language)) throw const OpError(400, 'That is not a language.');
        try {
          return {
            'texts': await native.listen(
              language,
              prompt: a.has('prompt') ? a.text('prompt', max: 200, allowEmpty: true) : null,
            ),
          };
        } on ListenFailure catch (e) {
          throw e.denied
              ? const OpError(403, 'Orbit may not use the microphone. Allow it in the phone\'s settings for Orbit.')
              : const OpError(501, 'This phone cannot listen right now.');
        }
      case 'stopListening':
        await native.stopListening();
        return const <String, Object?>{};
      case 'pickPhoto':
        try {
          final picture = await native.pickPhoto();
          return {'src': picture == null ? null : 'data:image/jpeg;base64,${base64Encode(picture)}'};
        } on PhotoFailure {
          throw const OpError(422, 'Orbit cannot read that picture. Try another one.');
        }
      case 'quickAdd':
        final what = a.text('what', max: 16).trim();
        if (what != 'tile' && what != 'widget') throw const OpError(400, 'Orbit has nothing like that to add.');
        return {'added': await native.addQuick(what)};
      case 'storeHasOrbit':
        return {'there': await _storeHasOrbit()};
      case 'openUrl':
        final url = a.text('url', max: 512).trim();
        if (!isPublicLink(url)) throw const OpError(400, 'Orbit only opens its own pages.');
        return {'opened': await native.openUrl(url)};
      case 'setupScan':
        return _setupScan(_seconds(a));
      case 'setupMake':
        return {'other': (await remote.remoteOnlyAt(checkedHost(a.text('address', max: 253))))?.toJson()};
      case 'setupProbe':
        return setup.probe(checkedHost(a.text('address', max: 253)), _setupPort(a));
      case 'setupConnect':
        return setup.connect(checkedHost(a.text('address', max: 253)), _setupPort(a));
      case 'setupShell':
        return setup.shell(a.text('cmd', max: 8192), _timeout(a));
      case 'setupPush':
        return _setupPush(a);
      case 'setupRun':
        return setup.run(a.text('cmd', max: 8192));
      case 'setupClose':
        return setup.close();
      case 'setupRecord':
        return _setupRecord(a);
      case 'setupAdopt':
        return (await remote.adopt(
          checkedHost(a.text('address', max: 253)),
          a.port('port'),
          _setupToken(a),
          a.text('name', max: 128, allowEmpty: true),
        )).toJson();
      default:
        throw OpError(400, op.isEmpty ? 'The message has no op.' : 'Orbit has no "$op".');
    }
  }

  /// The TV ops a TV of another make answers itself ([_direct]).
  static const Set<String> directOps = {
    'state', 'apps', 'icon', 'key', 'media', 'volume', 'volumeStep', 'type', 'open', 'launch', 'sleep', 'pointer',
    'help', 'tapAt', 'wake', 'installLive', 'inputs', 'input', 'screen',
    'search', 'message',
  };

  /// An app's id on a TV of another make: Samsung "3201907018807", LG "youtube.leanback.v4", Roku "12", a package.
  static final RegExp appId = RegExp(r'^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$');

  /// A TV op for the chosen TV of another make.
  Future<Object?> _direct(String op, Args a) async {
    final direct = remote.direct!;
    switch (op) {
      case 'state':
        return direct.fetchState();
      case 'apps':
        return direct.apps();
      case 'icon':
        final id = a.text('pkg', max: 128).trim();
        if (!appId.hasMatch(id)) throw const OpError(400, 'That is not an app.');
        final (type, bytes) = await _iconSlots.use(() => direct.icon(id));
        if (!IconCache.isSupported(type) || bytes.isEmpty) throw const OpError(502, 'The TV did not send a picture.');
        return {'src': 'data:$type;base64,${base64Encode(bytes)}'};
      case 'key':
        final key = a.word('key');
        if (!RemoteKey.all.contains(key)) throw OpError(400, '"$key" is not something the TV takes.');
        await direct.key(key);
        return const <String, Object?>{};
      case 'media':
        final action = a.word('action');
        if (!RemoteKey.all.contains(action)) throw OpError(400, '"$action" is not something the TV takes.');
        await direct.media(action);
        return const <String, Object?>{};
      case 'volume':
        return direct.volume(a.number('level').round().clamp(0, 100));
      case 'volumeStep':
        await _volumeStep(_dir(a));
        return const <String, Object?>{};
      case 'type':
        return direct.type(a.text('text', max: 4000, allowEmpty: true), submit: a.flag('submit', fallback: false));
      case 'launch':
        final id = a.text('pkg', max: 128).trim();
        if (!appId.hasMatch(id)) throw const OpError(400, 'That is not an app.');
        return direct.launch(id);
      case 'open':
        return direct.open(_webLink(a));
      case 'search':
        return direct.search(_searchWords(a), youTube: a.flag('youTube', fallback: false));
      case 'message':
        return direct.message(_messageText(a), from: _messageFrom(a));
      case 'inputs':
        return direct.inputs();
      case 'input':
        final id = a.text('id', max: 128).trim();
        if (!appId.hasMatch(id)) throw const OpError(400, 'That is not an input.');
        await direct.input(id);
        return const <String, Object?>{};
      case 'screen':
        await direct.screen(a.flag('on'));
        return const <String, Object?>{};
      case 'sleep':
        await direct.sleep();
        return const <String, Object?>{};
      case 'pointer':
        final type = a.text('type', max: 16).trim();
        switch (type) {
          case 'move' || 'scroll':
            direct.pointer(type == 'move' ? 'm' : 's', a.delta('dx'), a.delta('dy'));
            return null;
          case 'click':
            await direct.click();
            return const <String, Object?>{};
          case 'longpress' || 'hide':
            return const <String, Object?>{};
          default:
            throw OpError(400, 'No pointer action called "$type".');
        }
      case 'wake':
        return direct.wake();
      case 'installLive':
        // Orbit Live TV on a Fire TV, as an app (Amazon keeps its own home screen).
        final Uint8List apk;
        try {
          apk = await _loadBytes('assets/setup/orbit-live.apk');
        } catch (_) {
          throw const OpError(501, 'This build of Orbit does not carry Orbit Live TV.');
        }
        await direct.install(apk, 'orbit-live.apk');
        return const <String, Object?>{};
      default:
        // help, tapAt: the TV's screen needs Orbit OS on the TV.
        throw const OpError(501, 'This needs Orbit OS on the TV.');
    }
  }

  DriveBackups _drive() =>
      drive ?? (throw const DriveError('auth', 'Google Drive backups are not available in this build of Orbit.'));

  /// A Drive failure's HTTP-like status, for pages that read `status` only.
  static int _driveStatus(String reason) => switch (reason) {
    'noAccount' => 401,
    'refused' || 'notAllowed' => 403,
    'notFound' => 404,
    'full' => 507,
    'offline' => 0,
    'bad' => 400,
    _ => 502,
  };

  /// The TV's link code: eight digits ("1234 5678" and "1234-5678" are fine).
  static String _linkCode(Args a) {
    final value = a.raw('code');
    final text = switch (value) {
      final String s when s.length <= 32 => s,
      final int n when n >= 0 && n <= 99999999 => '$n'.padLeft(8, '0'),
      _ => '',
    };
    final code = text.replaceAll(RegExp(r'[\s-]'), '');
    if (!RegExp(r'^[0-9]{8}$').hasMatch(code)) throw const OpError(400, 'Type the 8 digits shown on the TV.');
    return code;
  }

  /// Six digits; spaces and dashes are let go ("123 456"), and a number keeps its leading zeros.
  static String _code(Args a) {
    final value = a.raw('code');
    final text = switch (value) {
      final String s when s.length <= 32 => s,
      final int n when n >= 0 && n <= 999999 => '$n'.padLeft(6, '0'),
      _ => '',
    };
    final code = text.replaceAll(RegExp(r'[\s-]'), '');
    if (!RegExp(r'^[0-9]{6}$').hasMatch(code)) throw const OpError(400, 'Type the 6 digits shown on the TV.');
    return code;
  }

  /// The 6 characters an Android TV shows to pair (0-9 and A-F); spaces and dashes are let go, letters may be small.
  static String _hexCode(Args a) {
    final value = a.raw('code');
    final text = value is String && value.length <= 32 ? value : '';
    final code = text.replaceAll(RegExp(r'[\s-]'), '').toUpperCase();
    if (!RegExp(r'^[0-9A-F]{6}$').hasMatch(code)) throw const OpError(400, 'Type the 6 characters shown on the TV.');
    return code;
  }

  /// A spot on the TV's screen in its pixels (1280 x 720), rounded and kept on the screen.
  static int _tvPixel(Args a, String key, int size) => a.number(key).round().clamp(0, size - 1);

  static String _dir(Args a) {
    final dir = a.text('dir', max: 8).trim();
    if (dir != 'up' && dir != 'down') throw const OpError(400, 'The direction is "up" or "down".');
    return dir;
  }

  /// `setupScan`: the TVs Orbit OS can go on (`tvs`) and the ones it cannot (`others`), looked for side by side.
  ///
  /// The setup's own scan also takes Google Cast devices, for Android TVs that advertise nothing else, and LG's TVs
  /// have Google Cast too (webOS 24, and 2023's by an update). An address the makes' search knows is no Android TV
  /// leaves `tvs`; what stays says in `android` whether anything showed it is one, or only a Google Cast advert.
  Future<Map<String, Object?>> _setupScan(Duration window) async {
    final search = remote.findMakes();
    final tvs = (await setup.scan(window))['tvs'];
    final makes = await search;
    final others = makes.where(TvRemote.remoteOnly).toList();
    final known = {for (final tv in others) tv.address};
    final android = {for (final tv in makes) tv.address}.difference(known);
    return {
      'tvs': [
        if (tvs is List)
          for (final tv in tvs)
            if (tv is Map && !known.contains(tv['address']))
              {...tv, 'android': tv['android'] == true || android.contains(tv['address'])},
      ],
      'others': [for (final tv in others) tv.toJson()],
    };
  }

  /// `setupScan` window: 1 to 20 seconds, 4 by default.
  static Duration _seconds(Args a) {
    final value = a.raw('seconds');
    final seconds = value is num && value.isFinite ? value.round().clamp(1, 20) : 4;
    return Duration(seconds: seconds);
  }

  /// The TV's debugging port, 5555 by default (unlike the door's 8090).
  static int _setupPort(Args a) => a.has('port') ? a.port('port') : 5555;

  /// `setupShell` timeout: 1 to 120 seconds, 20 by default.
  static Duration _timeout(Args a) {
    final value = a.raw('timeoutMs');
    final ms = value is num && value.isFinite ? value.round().clamp(1000, 120000) : 20000;
    return Duration(milliseconds: ms);
  }

  /// The 32 hex characters of `token.txt`, which the TV's door takes as an already paired phone.
  static String _setupToken(Args a) {
    final token = a.text('token', max: 64).trim();
    if (!RegExp(r'^[0-9a-fA-F]{32}$').hasMatch(token)) throw const OpError(400, 'That is not a 32-character key.');
    return token.toLowerCase();
  }

  /// A device path for `setupPush`: absolute, one line, nothing surprising.
  static String _setupTo(Args a) {
    final to = a.text('to', max: 512).trim();
    if (!RegExp(r'^/[^\n\r\x00]+$').hasMatch(to)) throw const OpError(400, 'That is not a place on the TV.');
    return to;
  }

  Future<Object?> _setupPush(Args a) {
    final to = _setupTo(a);
    if (a.has('asset')) return setup.pushAsset(a.text('asset', max: 64).trim(), to);
    if (a.has('text')) return setup.pushText(a.text('text', max: 256 * 1024, allowEmpty: true), to);
    throw const OpError(400, 'Nothing to push: give "asset" or "text".');
  }

  Future<Object?> _setupRecord(Args a) {
    final key = a.text('key', max: 253).trim();
    if (!a.has('record')) return setup.recordLoad(key);
    final record = a.raw('record');
    if (record is! Map) throw const OpError(400, 'The record must be an object.');
    return setup.recordSave(key, {for (final e in record.entries) '${e.key}': e.value});
  }

  Future<Object?> _pointer(Args a) async {
    final type = a.text('type', max: 16).trim();
    switch (type) {
      case 'move' || 'scroll':
        remote.pointer(type == 'move' ? 'm' : 's', a.delta('dx'), a.delta('dy'));
        return null;
      case 'click' || 'longpress' || 'hide':
        return remote.postJson('/api/pointer', {'action': type});
      default:
        throw OpError(400, 'No pointer action called "$type".');
    }
  }

  /// `icon`: memory, then disk, then the TV (two at a time, so a grid of 40 never queues past the 4 s timeout).
  Future<Object?> _icon(String pkg) async {
    if (!IconCache.packageName.hasMatch(pkg)) throw const OpError(400, 'That is not an app.');
    final inMemory = icons.fromMemory(pkg);
    if (inMemory != null) return {'src': inMemory};
    final onDisk = await icons.fromDisk(pkg);
    if (onDisk != null && !onDisk.stale) return {'src': onDisk.src};
    try {
      final (type, bytes) = await _iconSlots.use(() => remote.icon(pkg));
      if (!IconCache.isSupported(type) || bytes.isEmpty) throw const OpError(502, 'The TV did not send a picture.');
      return {'src': await icons.store(pkg, type, bytes)};
    } on OpError {
      if (onDisk != null) return {'src': onDisk.src};
      rethrow;
    }
  }

  String? _quickTv;
  bool _quickTold = false;

  /// The widget and the tile say which TV they work: the chosen one, whichever way it is reached.
  void _tellQuick(LinkStatus status) {
    if (remote.demo) return;
    final name = status.tv?.name;
    if (_quickTold && name == _quickTv) return;
    _quickTold = true;
    _quickTv = name;
    unawaited(native.setQuickTv(name));
  }

  /// What another app shared to Orbit goes to the page as a `shared` event: `{"text","title","url","video"}`, with the
  /// link in the text and whether it is a YouTube video. The page opens it on the TV, or waits for one.
  Future<void> _takeShared() async {
    final shared = await native.takeShared();
    if (shared == null) return;
    final text = shared.text.trim();
    if (text.isEmpty) return;
    final link = linkIn(text);
    _events.push('shared', {
      'text': text.length > 4000 ? text.substring(0, 4000) : text,
      'title': shared.title,
      'url': link == null ? null : '$link',
      'video': link != null && YouTubeVideo.of(link) != null,
    });
  }

  static final RegExp _pin = RegExp(r'^[0-9]{4}$');

  /// `kids`: what the page asks of Kids' time, each part checked (phone/SPEC.md); the TV checks the PIN.
  static Map<String, Object?> _kids(Args a) {
    final out = <String, Object?>{};
    for (final key in const ['pin', 'newPin']) {
      if (!a.has(key)) continue;
      final pin = a.text(key, max: 16);
      if (!_pin.hasMatch(pin)) throw const OpError(400, 'A PIN is four digits.');
      out[key] = pin;
    }
    for (final key in const ['start', 'more']) {
      if (a.has(key)) out[key] = a.number(key).round();
    }
    for (final key in const ['stop', 'free', 'end', 'off', 'forget']) {
      if (a.flag(key, fallback: false)) out[key] = true;
    }
    final daily = a.raw('daily'), night = a.raw('night'), apps = a.raw('apps');
    if (daily is Map) {
      out['daily'] = {
        if (daily['on'] is bool) 'on': daily['on'],
        if (daily['minutes'] is num) 'minutes': (daily['minutes'] as num).round(),
      };
    }
    if (night is Map) {
      out['night'] = {
        if (night['on'] is bool) 'on': night['on'],
        for (final key in const ['from', 'to'])
          if (night[key] is String) key: night[key],
      };
    }
    if (apps is List) {
      out['apps'] = [
        for (final pkg in apps.take(200))
          if (pkg is String && IconCache.packageName.hasMatch(pkg)) pkg,
      ];
    }
    return out;
  }

  static final RegExp _pictureId = RegExp(r'^[a-z0-9]{4,32}$');

  /// `wallpaper`: one part of a picture for the TV's Home. A picture goes to the TV over the Wi-Fi they share, never
  /// through the cloud.
  Future<Object?> _wallpaper(Args a) async {
    final id = a.text('id', max: 32);
    final part = a.number('part'), of = a.number('of');
    if (!_pictureId.hasMatch(id) || part is! int || of is! int || part < 0 || of < 1 || part >= of) {
      throw const OpError(400, 'That is not a part of a picture.');
    }
    if (remote.status.via == 'cloud') throw const OpError(403, 'A picture goes over the home Wi-Fi.');
    return remote.postJson('/api/wallpaper', {'id': id, 'part': part, 'of': of, 'data': a.text('data', max: 64 * 1024)});
  }

  static String _messageText(Args a) => a.text('text', max: 1000).trim();

  static String _messageFrom(Args a) => a.has('from') ? a.text('from', max: 80, allowEmpty: true).trim() : '';

  static String _searchWords(Args a) => a.text('text', max: 300).trim();

  /// The `url` of `open`: a web link.
  static Uri _webLink(Args a) =>
      webLink(a.text('url', max: 4096)) ?? (throw const OpError(400, 'Only http and https links can be opened.'));

  void _onVolumeKey(String dir) {
    // In demo mode the keys are not taken (see _applyVolumeKeys); one that slips through never reaches the real TV.
    if (remote.demo) return;
    _events.push('volumeKey', {'dir': dir});
    // Held down, a key repeats faster than the TV answers: past three waiting steps the rest are let go.
    if (_volume.pending >= 3) return;
    unawaited(_volumeStep(dir).then<void>((_) {}, onError: (Object _) {}));
  }

  Future<void> _volumeStep(String dir) async {
    final key = dir == 'up' ? 'volup' : 'voldown';
    if (remote.directActive) {
      await _volume.run(() => remote.direct!.key(key));
    } else {
      await _volume.run(() => remote.postJson('/api/key', {'key': key}));
    }
    remote.pollSoon();
  }

  /// The phone's volume keys work the TV while it is connected and has a volume to turn: with a Roku player they stay the
  /// phone's own.
  void _applyVolumeKeys() {
    final turns = !remote.directActive || remote.direct!.caps.contains(Cap.volume);
    unawaited(native.setVolumeKeys(!remote.demo && remote.wifi.volumeKeys && remote.isConnected && turns));
  }

  void _send(Map<String, Object?> message) {
    final run = _run;
    if (run == null) return;
    unawaited(
      run(receiveScript(message)).catchError((Object e) {
        debugPrint('orbit: the page did not take a message: $e');
      }),
    );
  }

  /// The page's texts in one language (the `language` op): assets/ui/locales/<code>.json, copied there by
  /// tool/sync_ui.sh from phone/ui's build. Only the language the page asks for is read.
  Future<Object?> _languageTexts(String code) async {
    if (!languageTag.hasMatch(code)) throw const OpError(400, 'That is not a language.');
    final String text;
    try {
      text = await _loadAsset('assets/ui/locales/$code.json');
    } catch (_) {
      throw const OpError(404, 'Orbit has no texts for that language yet.');
    }
    final texts = jsonDecode(text);
    if (texts is! Map) throw const OpError(500, 'That language file is broken.');
    return texts;
  }
}

/// One task at a time, in order.
class _Serial {
  Future<void> _tail = Future<void>.value();
  int pending = 0;

  Future<T> run<T>(Future<T> Function() task) {
    pending++;
    final result = _tail.then((_) => task());
    _tail = result.then<void>((_) {}, onError: (Object _) {}).whenComplete(() {
      pending--;
    });
    return result;
  }
}

/// The setup host when none is given (the page never sends a setup op in that build): every setup op says so.
class _NoSetup implements SetupHost {
  const _NoSetup();

  @override
  set onAuthWaiting(void Function()? handler) {}

  @override
  set onLine(void Function(String line)? handler) {}

  Never _off() => throw const OpError(501, 'Orbit Setup is not available in this build.');

  @override
  Future<Map<String, Object?>> scan(Duration window) => _off();

  @override
  Future<Map<String, Object?>> probe(String address, int port) => _off();

  @override
  Future<Map<String, Object?>> connect(String address, int port) => _off();

  @override
  Future<Map<String, Object?>> shell(String cmd, Duration timeout) => _off();

  @override
  Future<Map<String, Object?>> pushAsset(String asset, String to) => _off();

  @override
  Future<Map<String, Object?>> pushText(String text, String to) => _off();

  @override
  Future<Map<String, Object?>> run(String cmd) => _off();

  @override
  Future<Map<String, Object?>> close() => _off();

  @override
  Future<Map<String, Object?>> recordLoad(String key) => _off();

  @override
  Future<Map<String, Object?>> recordSave(String key, Map<String, Object?> record) => _off();
}

/// At most [size] tasks at once; the rest wait their turn.
class _Slots {
  _Slots(this.size);

  final int size;
  int _busy = 0;
  final Queue<Completer<void>> _waiting = Queue();

  Future<T> use<T>(Future<T> Function() task) async {
    if (_busy < size) {
      _busy++;
    } else {
      final turn = Completer<void>();
      _waiting.add(turn);
      await turn.future;
    }
    try {
      return await task();
    } finally {
      if (_waiting.isNotEmpty) {
        _waiting.removeFirst().complete();
      } else {
        _busy--;
      }
    }
  }
}
