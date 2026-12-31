// The remote outside the app (quick/quick_remote.dart): a press from the widget reaches the TV the app chose, whichever
// make it is, and says plainly why when it does not.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:orbit/quick/quick_remote.dart';
import 'package:orbit/tv/brands/brand.dart';
import 'package:orbit/tv/brands/direct_link.dart';
import 'package:orbit/tv/models.dart';
import 'package:orbit/tv/tv_client.dart';
import 'package:orbit/tv/tv_store.dart';

import 'brands/direct_link_test.dart' show FakeBrandTv, FakeFinder, fast;
import 'mock_tv.dart';

void main() {
  const token = '0123456789abcdef0123456789abcdef';
  late MemoryTvStore orbit;
  late MemoryDirectStore other;
  late List<FakeBrandTv> made;
  late FakeFinder finder;
  void Function(FakeBrandTv tv)? prepare;

  QuickRemote remote({Duration wait = const Duration(milliseconds: 400)}) {
    final quick = QuickRemote(
      store: orbit,
      client: TvClient(timeout: const Duration(milliseconds: 500)),
      direct: DirectLink(
        store: other,
        make: (tv, secret) {
          final fake = FakeBrandTv(tv.kind, tv.address, secret);
          prepare?.call(fake);
          made.add(fake);
          return fake;
        },
        finder: finder,
        waker: (_, _) async => true,
        timings: fast,
      ),
      wait: wait,
    );
    addTearDown(quick.dispose);
    return quick;
  }

  setUp(() {
    orbit = MemoryTvStore();
    other = MemoryDirectStore();
    made = [];
    finder = FakeFinder();
    prepare = null;
  });

  group('a TV with Orbit OS', () {
    late MockTv tv;
    setUp(() async {
      tv = await MockTv.start();
      tv.tokens.add(token);
      orbit
        ..tv = SavedTv(name: 'Family room', address: '127.0.0.1', port: tv.port, udp: null)
        ..token = token;
    });
    tearDown(() => tv.close());

    test('volume and mute are keys, play and sleep have their own routes', () async {
      final quick = remote();
      for (final what in ['volup', 'voldown', 'mute', 'play_pause', 'sleep']) {
        expect(await quick.press(what), QuickAnswer.done, reason: what);
      }
      expect(tv.keys, ['volup', 'voldown', 'mute']);
      expect(tv.to('/api/media').single.body, '{"action":"play_pause"}');
      expect(tv.to('/api/sleep'), hasLength(1));
      expect(tv.requests.every((r) => r.headers['x-portal-token'] == token), isTrue);
      expect(made, isEmpty);
    });

    test('a TV that is off, and one that forgot this phone, are told apart', () async {
      final quick = remote();
      tv.revokeAll();
      expect(await quick.press('mute'), QuickAnswer.noTv);
      tv.unreachable = true;
      expect(await quick.press('mute'), QuickAnswer.away);
    });
  });

  group('a TV of another make', () {
    setUp(() {
      other.value = const StoredDirect(
        tv: DirectTv(kind: TvKind.lg, name: 'LG', address: '10.0.0.9'),
        secret: 'key',
        active: true,
      );
    });

    test('connects with the kept secret, and later presses go down the same connection', () async {
      final quick = remote();
      expect(await quick.press('volup'), QuickAnswer.done);
      expect(await quick.press('volup'), QuickAnswer.done);
      expect(await quick.press('sleep'), QuickAnswer.done);
      expect(made.single.secretIn, 'key');
      expect(made.single.keys, ['volup', 'volup', 'sleep']);
      expect(made.single.connects, 1);
    });

    test('one that does not answer is "away", and is tried again at the next press', () async {
      prepare = (tv) => tv.connectFails = const BrandUnreachable();
      final quick = remote(wait: const Duration(milliseconds: 60));
      expect(await quick.press('mute'), QuickAnswer.away);
      made.single.connectFails = null;
      expect(await quick.press('mute'), QuickAnswer.done);
    });

    test('between presses nothing is asked of a TV that is away, and it is not looked for', () async {
      prepare = (tv) => tv.connectFails = const BrandUnreachable();
      final quick = remote(wait: const Duration(milliseconds: 60));
      expect(await quick.press('mute'), QuickAnswer.away);
      final tries = made.single.connects;
      await Future<void>.delayed(const Duration(milliseconds: 300));
      expect(made.single.connects, tries);
      expect(finder.runs, 0);
    });
  });

  test('Android 7 is not asked to offer the widget: that is Android 8\'s, and would end the app at every start', () {
    final kotlin = File('android/app/src/main/kotlin/dev/shiv/orbit/MainActivity.kt').readAsStringSync();
    for (final call in ['isRequestPinAppWidgetSupported', 'requestPinAppWidget(']) {
      final parts = kotlin.split(call);
      expect(parts, hasLength(2), reason: '$call, once');
      final before = parts.first.substring(parts.first.length - 200);
      expect(before, contains('Build.VERSION.SDK_INT >= Build.VERSION_CODES.O'), reason: call);
    }
  });

  test('no TV chosen yet; and nothing but the widget\'s own presses', () async {
    final quick = remote();
    expect(await quick.press('volup'), QuickAnswer.noTv);
    expect(await quick.press('home'), QuickAnswer.cannot);
  });
}
