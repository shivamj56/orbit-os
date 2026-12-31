import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../cloud/account.dart';
import '../cloud/backend.dart';
import '../cloud/cloud_tv.dart';
import '../cloud/drive.dart';
import 'brands/brand.dart';
import 'brands/direct_link.dart';
import 'help_mode.dart';
import 'models.dart';
import 'tv_link.dart';

/// The TV as the page sees it: the home Wi-Fi door when it answers, otherwise the cloud (phone/SPEC.md, "From anywhere:
/// Firebase"), behind one set of ops and one status.
///
/// Which way, in this order:
/// 1. Wi-Fi `connected`;
/// 2. Wi-Fi `needsPairing`/`pairing`: a TV the person chose answers on the Wi-Fi, so it is paired there;
/// 3. the cloud: signed in, a TV linked and `tv/online` within 3 minutes, the phone online:
///    `{"state":"connected","via":"cloud","tv":{"name":…,"address":"cloud","port":0,"udp":null}}`;
/// 4. Wi-Fi `found`;
/// 5. signed in with a TV linked but not online: `{"state":"offline","via":"cloud","tv":{…"address":"cloud"…},
///    "error":"Family room is not online. Is it on?"}` (or "No internet on the phone.");
/// 6. the Wi-Fi status as it is.
///
/// A TV of another make (Samsung, LG, Roku, Google TV without Orbit OS, Fire TV; phone/SPEC.md, "Every TV") is driven
/// through [direct] instead: once one is chosen, its status is the status, every TV op goes to it, and the Orbit TV's
/// link rests (its pairing stays for later). While no TV is chosen, the TVs of other makes the search finds join the
/// `found` list beside the Orbit TVs.
class TvRemote {
  TvRemote({required this.wifi, this.direct, this._helpTimings = const HelpTimings()}) {
    wifi.onStatus = (_) => _refresh();
    wifi.onTvState = (state) {
      if (!onCloud && !directActive) onTvState?.call(state);
    };
    wifi.onConnectedChanged = (_) => _refresh();
    final direct = this.direct;
    if (direct != null) {
      direct.onStatus = (_) => _refresh();
      direct.onTvState = (state) {
        if (directActive) onTvState?.call(state);
      };
      direct.onConnectedChanged = (_) => _refresh();
      direct.onFound = (_) => _refresh();
    }
  }

  final TvLink wifi;

  /// TVs of other makes; null in a build (or a test) without them.
  final DirectLink? direct;

  /// A TV of another make is the chosen one.
  bool get directActive => direct?.active ?? false;
  CloudAccount? _account;
  CloudTv? _cloud;
  final Completer<void> _cloudSettled = Completer<void>();
  final HelpTimings _helpTimings;

  /// Help mode (the `help` op): the TV's screen on the phone while the page's Help page is open.
  late final HelpMode help = HelpMode(this, timings: _helpTimings);

  /// Each change of [status].
  void Function(LinkStatus status)? onStatus;

  /// Each TV state, from whichever way is in use.
  void Function(Map<String, Object?> state)? onTvState;

  /// [isConnected] changed (the phone's volume keys follow it).
  void Function(bool connected)? onConnectedChanged;

  /// Each change of [accountJson].
  void Function(Map<String, Object?> account)? onAccount;

  String? _statusText;
  String? _accountText;
  bool _connectedSent = false;
  bool _inFront = true;
  bool _demo = false;
  bool _helloSeen = false;

  /// Completes once Firebase has started or failed (the account ops wait for it).
  Future<void> get cloudReady => _cloudSettled.future;

  /// Firebase started: the account and its TV join.
  void attachCloud(CloudAccount account, CloudTv cloud) {
    _account = account;
    _cloud = cloud;
    account.onChange = () {
      cloud.follow(account.uid);
      _refresh();
    };
    cloud
      ..onChange = _refresh
      ..onTvState = (state) {
        if (onCloud) onTvState?.call(state);
      }
      ..inFront = _inFront && !_demo;
    account.start();
    cloud.start();
    if (!_cloudSettled.isCompleted) _cloudSettled.complete();
    _refresh();
  }

  /// Firebase did not start: the Wi-Fi path only (the page hears `available` false and offers no account).
  void cloudUnavailable() {
    if (!_cloudSettled.isCompleted) _cloudSettled.complete();
    _refresh();
  }

  bool get cloudAvailable => _cloud != null;

  /// The cloud path, once Firebase has started.
  CloudTv? get cloud => _cloud;

  /// The TV is reached through the cloud now.
  bool get onCloud {
    final cloud = _cloud;
    if (cloud == null || directActive || wifi.isConnected || _wifiAnswersUnpaired) return false;
    return cloud.usable && _cloudIsChosen;
  }

  /// The TV the account is linked to is the one chosen on this phone. The cloud may stand in for no other: in a home with
  /// two TVs, a press meant for the one that is asleep would work the other. A TV tells the same name of its own both ways,
  /// so that is what is compared. Where it says nothing (the TV has none, or two here have the same), the cloud stands in
  /// only while this phone knows of no other TV with Orbit OS.
  bool get _cloudIsChosen {
    final chosen = wifi.status.tv;
    if (chosen == null) return true;
    final linked = _cloud?.name;
    final others = [
      for (final tv in wifi.status.found)
        if (tv.address != chosen.address) tv.name,
    ];
    if (linked == null || linked == 'TV' || chosen.name == 'TV' || others.contains(linked)) return others.isEmpty;
    return linked == chosen.name;
  }

  bool get _wifiAnswersUnpaired {
    final state = wifi.status.state;
    return state == LinkState.needsPairing || state == LinkState.pairing;
  }

  bool get isConnected => directActive ? direct!.isConnected : (wifi.isConnected || onCloud);

  LinkStatus get status {
    final direct = this.direct;
    if (direct != null && direct.active) {
      final d = direct.status;
      return LinkStatus(state: d.state, tv: d.tv, found: _allFound(), error: d.error, pairing: d.pairing);
    }
    final orbit = _orbitStatus;
    final others = _otherFound();
    if (others.isEmpty) return orbit;
    final found = [...orbit.found, ...others];
    // Nothing with Orbit OS found yet, but TVs of other makes are here: the page lists them.
    if (orbit.state == LinkState.searching && orbit.tv == null) {
      return LinkStatus(state: LinkState.found, found: found, via: orbit.via);
    }
    return LinkStatus(
      state: orbit.state,
      tv: orbit.tv,
      found: found,
      error: orbit.error,
      via: orbit.via,
      pairing: orbit.pairing,
    );
  }

  /// The TVs of other makes the search found, as `found` entries; an address with an Orbit TV is the Orbit TV.
  List<FoundTv> _otherFound() {
    final direct = this.direct;
    if (direct == null) return const [];
    final orbitAddresses = {
      for (final tv in wifi.status.found) tv.address,
      if (wifi.status.tv != null) wifi.status.tv!.address,
    };
    return [
      for (final f in direct.found)
        if (!orbitAddresses.contains(f.address)) _asFound(f),
    ];
  }

  static FoundTv _asFound(BrandFound f) => FoundTv(
    name: f.name,
    address: f.address,
    port: f.effectivePort,
    named: true,
    kind: f.kind.wire,
    model: f.model,
    software: f.software,
    inches: f.inches,
  );

  List<FoundTv> _allFound() => [...wifi.status.found, ..._otherFound()];

  /// The Orbit TV's status: the Wi-Fi door, or the cloud.
  LinkStatus get _orbitStatus {
    final w = wifi.status;
    final cloud = _cloud;
    final account = _account;
    if (wifi.isConnected || _wifiAnswersUnpaired || cloud == null || account == null || !account.signedIn) return w;
    if (!cloud.linked || !_cloudIsChosen) return w;
    final tv = SavedTv(name: cloud.name ?? 'TV', address: 'cloud', port: 0, udp: null);
    if (cloud.usable) return LinkStatus(state: LinkState.connected, tv: tv, found: w.found, via: 'cloud');
    if (w.state == LinkState.found) return w;
    return LinkStatus(
      state: LinkState.offline,
      tv: tv,
      found: w.found,
      via: 'cloud',
      error: cloud.connected
          ? '${tv.name == 'TV' ? 'The TV' : tv.name} is not online. Is it on?'
          : 'No internet on the phone.',
    );
  }

  /// `account`: `{"available","signedIn","provider","email","tvLinked","tvOnline","tvName"}`. Without Firebase all
  /// false/null; `available` false once it is known that Firebase did not start (no account can work in this run).
  Map<String, Object?> get accountJson =>
      _cloud?.accountJson() ??
      {
        'available': !_cloudSettled.isCompleted,
        'signedIn': false,
        'provider': null,
        'email': null,
        'tvLinked': false,
        'tvOnline': false,
        'tvName': null,
      };

  /// The last TV state from the way in use (for a page that loads again).
  Map<String, Object?>? get tvState => directActive ? direct!.tvState : (onCloud ? _cloud?.lastState : wifi.tvState);

  // ---- what the page asks for ----

  Future<LinkStatus> hello() async {
    await direct?.ready;
    _helloSeen = true;
    _applyFront();
    await wifi.hello();
    if (!directActive && wifi.status.tv == null) unawaited(direct?.discover());
    _refresh();
    return status;
  }

  /// `discover`: one search for Orbit TVs and, side by side, for TVs of other makes; the merged list.
  Future<List<FoundTv>> discover() async {
    await Future.wait<void>([wifi.discover(), if (direct != null) direct!.discover()]);
    _refresh();
    return status.found;
  }

  /// A TV Orbit OS cannot go on: every other make but Android TV. Orbit Setup offers it as a remote, so nobody is sent
  /// to look for Android's developer options on a TV that has none.
  static bool remoteOnly(FoundTv tv) => tv.kind != kOrbitKind && tv.kind != TvKind.androidtv.wire;

  /// For `setupScan`: the TVs of every other make on this Wi-Fi, after one search for them.
  Future<List<FoundTv>> findMakes() async {
    await direct?.discover();
    return _otherFound();
  }

  /// `setupMake`: the TV at [address] when Orbit OS cannot go on it. Null for an Android TV, and when nothing there
  /// says what it is.
  Future<FoundTv?> remoteOnlyAt(String address) async {
    for (final tv in _otherFound()) {
      if (tv.address == address) return remoteOnly(tv) ? tv : null;
    }
    final found = await direct?.probe(address);
    if (found == null) return null;
    final tv = _asFound(found);
    return remoteOnly(tv) ? tv : null;
  }

  /// `connect`: the TV at [address] becomes the chosen one. With [kind] of another make (a `found` entry's `kind`), the
  /// phone drives it as that make; without one (or "orbit"), it is a TV with Orbit OS, as always.
  Future<LinkStatus> connect(String address, int port, {String? kind, String? name, String? model, String? mac}) async {
    final make = TvKind.parse(kind);
    final direct = this.direct;
    if (make != null) {
      if (direct == null) throw const OpError(501, 'This build of Orbit drives only TVs with Orbit OS.');
      await direct.choose(
        make,
        address,
        port: port <= 0 || port == kDoorPort ? null : port,
        name: name,
        model: model,
        mac: mac,
      );
      _applyFront();
      _refresh();
      return status;
    }
    if (direct != null && direct.active) {
      await direct.release();
      _applyFront();
    }
    await wifi.connect(address, port);
    _refresh();
    return status;
  }

  /// `manualAddress`: an address the person typed. A TV with Orbit OS answers at its door; otherwise the search asks
  /// which make answers there; with neither, the address is kept as an Orbit TV that is off, as before.
  Future<LinkStatus> connectTyped(String address, int port) async {
    final direct = this.direct;
    if (direct == null || port != kDoorPort || await wifi.answersAsDoor(address, port)) {
      return connect(address, port);
    }
    final found = await direct.probe(address);
    if (found == null) return connect(address, port);
    return connect(
      address,
      found.effectivePort,
      kind: found.kind.wire,
      name: found.name,
      model: found.model,
      mac: found.mac,
    );
  }

  /// `askCode`: the Orbit TV's 6 digits, or the code of a TV of another make (or its prompt again).
  Future<void> askCode() async {
    if (directActive) {
      await direct!.askCode();
    } else {
      await wifi.askCode();
    }
    _refresh();
  }

  Future<LinkStatus> pair(String code) async {
    if (directActive) {
      await direct!.pair(code);
    } else {
      await wifi.pair(code);
    }
    _refresh();
    return status;
  }

  /// `again`: try the chosen TV of another make again now (after its prompt was refused or a setting changed).
  Future<LinkStatus> again() async {
    if (!directActive) throw const OpError(409, 'There is nothing to try again.');
    await direct!.again();
    _refresh();
    return status;
  }

  Future<LinkStatus> forget() async {
    if (directActive) {
      await direct!.forget();
      _applyFront();
    } else {
      await wifi.forget();
    }
    _refresh();
    return status;
  }

  /// `setupAdopt`: take the TV and token the setup script just paired, over the Wi-Fi door.
  Future<LinkStatus> adopt(String address, int port, String token, String name) async {
    await wifi.adopt(address, port, token, name);
    // It is the chosen TV now, also when the phone drove it as a remote until this setup, or another TV beside it.
    final direct = this.direct;
    if (direct != null && direct.active) {
      await direct.release();
      _applyFront();
    }
    _refresh();
    return status;
  }

  /// GET /api/state, or the `/api/state` command; the state also goes out as a `tvstate` event.
  Future<Object?> fetchState() async {
    if (directActive) return direct!.fetchState();
    if (_useCloud()) {
      final state = await _cloud!.command('/api/state', const {});
      if (state is Map<String, Object?>) onTvState?.call(state);
      return state;
    }
    return wifi.fetchState();
  }

  /// A read route (`/api/apps`).
  Future<Object?> getJson(String path) async {
    _refuseDirect();
    return _useCloud() ? await _cloud!.command(path, const {}) : await wifi.getJson(path);
  }

  /// A POST route of the door.
  Future<Object?> postJson(String path, Map<String, Object?> body) async {
    _refuseDirect();
    return _useCloud() ? await _cloud!.command(path, body) : await wifi.postJson(path, body);
  }

  /// The door's routes exist only on a TV with Orbit OS (help, the pointer's taps, opening a link…).
  void _refuseDirect() {
    if (directActive) throw const OpError(501, 'This needs Orbit OS on the TV.');
  }

  /// An app's picture: (media type, bytes). Over the cloud the TV answers `{"png":"<base64>"}`.
  Future<(String, Uint8List)> icon(String pkg) async {
    if (directActive) return direct!.icon(pkg);
    if (_useCloud()) {
      final answer = await _cloud!.command('/api/icon', {'pkg': pkg});
      final png = answer is Map ? answer['png'] : null;
      if (png is! String || png.isEmpty) throw const OpError(502, 'The TV did not send a picture.');
      try {
        return ('image/png', base64Decode(png));
      } on FormatException {
        throw const OpError(502, 'The TV did not send a picture.');
      }
    }
    final reply = await wifi.getRaw('/api/icon', query: {'pkg': pkg});
    return (reply.contentType, reply.bytes);
  }

  /// A pointer move ('m') or scroll ('s'): a datagram on the Wi-Fi, a summed command (≤ 10 a second) over the cloud.
  void pointer(String kind, double dx, double dy) {
    if (directActive) {
      direct!.pointer(kind, dx, dy);
    } else if (onCloud) {
      _cloud!.pointer(kind == 'm' ? 'move' : 'scroll', dx, dy);
    } else {
      wifi.pointer(kind, dx, dy);
    }
  }

  /// A fresh state soon after an action (over the cloud the TV writes one after each command by itself).
  void pollSoon() {
    if (directActive) {
      direct!.pollSoon();
    } else if (!onCloud) {
      wifi.pollSoon();
    }
  }

  /// The app came to the front or left it: polls, the heartbeat and help mode follow (help ends in the background).
  void setForeground(bool inFront) {
    _inFront = inFront;
    _applyFront();
  }

  /// Demo mode (phone/SPEC.md, "Demo mode"): the page plays with its pretend TV, so the real one is left alone, as if
  /// the app were in the background: no polls, no search of the Wi-Fi, no `watch` heartbeat, help off. The bridge
  /// refuses every TV op meanwhile.
  bool get demo => _demo;

  void setDemo(bool on) {
    if (_demo == on) return;
    _demo = on;
    _applyFront();
    // A start of the app in demo mode left the saved TV unread; now it is read and checked.
    if (!on) {
      unawaited(wifi.start());
      unawaited(direct?.start());
    }
  }

  void _applyFront() {
    final front = _inFront && !_demo;
    final mine = directActive;
    // The Orbit TV's link rests while a TV of another make is the chosen one (no polls, no search, no cloud).
    wifi.setForeground(front && !mine);
    direct?.setForeground(front);
    _cloud?.inFront = front && !mine;
    _refresh();
    help.inFront = front;
  }

  // ---- the account ----

  Future<Map<String, Object?>> account() async {
    await cloudReady;
    return accountJson;
  }

  /// `signIn` with Google, or with [apple] Sign in with Apple (an iPhone only).
  Future<Map<String, Object?>> signIn({bool apple = false}) async {
    final account = await _cloudAccount();
    if (apple && !account.offersApple) throw const OpError(400, 'Sign in with Apple is only on iPhone.');
    try {
      await account.signIn(apple: apple);
    } on SignInFailed catch (e) {
      throw OpError(e.cancelled ? 499 : (e.offline ? 0 : 401), e.words);
    } on Object catch (e) {
      debugPrint('orbit: sign-in: $e');
      throw OpError(401, '${apple ? 'Apple' : 'Google'} could not sign you in. Try again.');
    }
    _refresh();
    return accountJson;
  }

  Future<Map<String, Object?>> signOut() async {
    final account = await _cloudAccount();
    await account.signOut();
    _refresh();
    return accountJson;
  }

  Future<Map<String, Object?>> linkTv(String code) async {
    await _cloudAccount();
    try {
      await _cloud!.link(code);
    } on SignInFailed catch (e) {
      throw OpError(e.cancelled ? 499 : (e.offline ? 0 : 401), e.words);
    }
    _refresh();
    return accountJson;
  }

  Future<Map<String, Object?>> unlinkTv() async {
    await _cloudAccount();
    await _cloud!.unlink();
    _refresh();
    return accountJson;
  }

  // ---- backups in Google Drive, and deleting the account ----

  /// The Google account backups go to: the one signed in, or for an Apple account the Google account chosen for them
  /// (Google's sheet asks the first time). Throws [DriveError] `noAccount`.
  Future<String> backupEmail() async {
    await cloudReady;
    final account = _account;
    if (account == null || !account.signedIn) {
      throw DriveError(
        'noAccount',
        account != null && account.offersApple
            ? 'Sign in first. Orbit keeps the backups in a Google Drive of your own.'
            : 'Sign in with Google first. Orbit keeps the backups in that account\'s own Google Drive.',
      );
    }
    final email = await account.driveEmail();
    if (email == null) {
      throw const DriveError('noAccount', 'Choose a Google account in Google\'s sheet: the backups go to its Drive.');
    }
    return email;
  }

  /// `deleteAccount`: the TV backups in Drive when [backups] (before anything else, so a Drive that says no stops it all),
  /// everything the cloud keeps under the account, then the Firebase user itself, and sign-out.
  Future<Map<String, Object?>> deleteAccount({required bool backups, DriveBackups? drive}) async {
    final account = await _cloudAccount();
    if (!account.signedIn) throw OpError(401, account.signInFirst);
    int? removed;
    if (backups) {
      if (drive == null) throw const DriveError('auth', 'Google Drive is not available in this build of Orbit.');
      // An Apple account that never chose a Google account for backups has none in any Drive.
      final email = await account.driveEmail(prompt: false);
      removed = email == null ? 0 : await drive.deleteAll(email);
    }
    final cloud = _cloud!;
    await cloud.eraseAll();
    try {
      await account.deleteUser();
    } on SignInFailed catch (e) {
      cloud.resume();
      throw OpError(e.cancelled ? 499 : (e.offline ? 0 : 401), e.words);
    } on Object {
      cloud.resume();
      rethrow;
    }
    _refresh();
    return {'removed': removed, 'account': accountJson};
  }

  Future<CloudAccount> _cloudAccount() async {
    await cloudReady;
    final account = _account;
    if (account == null) throw const OpError(503, 'Signing in is not available on this phone right now.');
    return account;
  }

  /// Ops go through the cloud when it carries the TV; with no Wi-Fi TV chosen and a linked TV that is not online, the
  /// error says that instead of "Choose your TV first".
  bool _useCloud() {
    if (onCloud) return true;
    final cloud = _cloud;
    if (!wifi.isConnected && wifi.status.tv == null && cloud != null && (_account?.signedIn ?? false) && cloud.linked) {
      throw OpError(0, status.error ?? 'The TV is not online. Is it on?');
    }
    return false;
  }

  void _refresh() {
    final cloud = _cloud;
    final carried = onCloud;
    cloud?.active = carried;
    wifi.quietSearch = carried;
    // TVs of other makes are looked for while the page is looking for a TV.
    direct?.searching = _helloSeen && !directActive && wifi.status.tv == null && !carried;
    final now = status;
    final text = jsonEncode(now.toJson());
    if (text != _statusText) {
      _statusText = text;
      onStatus?.call(now);
    }
    final account = accountJson;
    final accountText = jsonEncode(account);
    if (accountText != _accountText) {
      _accountText = accountText;
      onAccount?.call(account);
    }
    final connected = isConnected;
    if (connected != _connectedSent) {
      _connectedSent = connected;
      onConnectedChanged?.call(connected);
    }
    help.wayChanged();
  }

  void dispose() {
    help.dispose();
    direct?.dispose();
    wifi.dispose();
    _cloud?.dispose();
    _account?.dispose();
    debugPrint('orbit: remote closed');
  }
}
