import 'dart:async';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nsd/nsd.dart' as nsd;
import 'package:orbit/setup/setup_scan.dart';
import 'package:orbit/tv/bonjour.dart';
import 'package:orbit/tv/brands/brand_discovery.dart';
import 'package:orbit/tv/discovery.dart';

/// Every service type Orbit looks for.
final _types = {kServiceType, ...kSetupServiceTypes.keys, ...kBrandServiceTypes.keys, kAirPlayType};

/// Browsing the home network by service type, on Android's NsdManager and the iPhone's Bonjour.
void main() {
  final binding = TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('com.haberey/nsd');
  const adverts = MethodChannel('dev.shiv.orbit/adverts');

  /// The phone's side of the plugin: every browse starts, and finds one service for each of [names], which resolves to
  /// [host]. One in [gone] is only remembered: Android says nothing about it until that completes, and the plugin asks for no
  /// other address meanwhile.
  List<String> phone({
    required String host,
    List<String> names = const ['Hall'],
    Map<String, Completer<void>> gone = const {},
  }) {
    final browsed = <String>[];
    var turn = Future<void>.value();
    Future<void> tell(String method, Map<String, Object?> arguments) async {
      final data = channel.codec.encodeMethodCall(MethodCall(method, arguments));
      await binding.defaultBinaryMessenger.handlePlatformMessage(channel.name, data, (_) {});
    }

    binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, (call) async {
      final about = Map<String, Object?>.from(call.arguments as Map);
      final handle = {'handle': about['handle']};
      switch (call.method) {
        case 'startDiscovery':
          final type = about['service.type']! as String;
          browsed.add(type);
          scheduleMicrotask(() async {
            await tell('onDiscoveryStartSuccessful', handle);
            for (final name in names) {
              await tell('onServiceDiscovered', {...handle, 'service.name': name, 'service.type': type});
            }
          });
        case 'resolve':
          turn = turn.then((_) async {
            await gone[about['service.name']]?.future;
            await tell('onResolveSuccessful', {...about, 'service.host': host, 'service.port': 6466});
          });
      }
      return null;
    });
    addTearDown(() => binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, null));
    return browsed;
  }

  /// AdvertResolver.kt: answers for the adverts in [hosts], and with nothing for the others. What it was asked for.
  List<String> resolver(Map<String, String> hosts) {
    final asked = <String>[];
    binding.defaultBinaryMessenger.setMockMethodCallHandler(adverts, (call) async {
      final name = (call.arguments as Map)['name'] as String;
      asked.add(name);
      final host = hosts[name];
      if (host == null) return null;
      return {
        'host': host,
        'port': 6466,
        'txt': {'bt': Uint8List.fromList('AA:BB'.codeUnits), 'empty': null},
      };
    });
    addTearDown(() => binding.defaultBinaryMessenger.setMockMethodCallHandler(adverts, null));
    return asked;
  }

  test('every type is browsed, Google\'s overlong one too', () async {
    final browsed = phone(host: '192.168.1.8');
    for (final type in _types) {
      await browseServices(type, ios: false);
    }
    expect(browsed, _types);
    expect(browsed, contains('_androidtvremote2._tcp'));
  });

  test('on Android the host is the address; on an iPhone it is a name, looked up', () async {
    phone(host: '192.168.1.8');
    final android = await browseServices(kServiceType, ios: false);
    await pumpEventQueue();
    expect(ipv4Of(android.services.single), '192.168.1.8');

    phone(host: 'localhost');
    final named = await browseServices(kServiceType, ios: false);
    await pumpEventQueue();
    expect(ipv4Of(named.services.single), isNull);
    final iPhone = await browseServices(kServiceType, ios: true);
    for (var i = 0; i < 50 && iPhone.services.isEmpty; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 20));
    }
    expect(ipv4Of(iPhone.services.single), '127.0.0.1');
  });

  group('an advert whose device is gone', () {
    const soon = Duration(milliseconds: 60);

    test('holds up the others for a moment only, in this browse and in every later one', () async {
      phone(host: '192.168.1.8', names: ['Attic', 'Hall', 'Den'], gone: {'Attic': Completer<void>()});
      final asked = resolver({'Hall': '192.168.1.8', 'Den': '192.168.1.9'});
      final addresses = AdvertAddresses(patience: soon);
      final browse = await browseServices(kServiceType, ios: false, addresses: addresses);
      final told = <String?>[];
      browse.addServiceListener((service, status) => told.add(service.name));
      await Future<void>.delayed(const Duration(milliseconds: 250));
      expect({for (final s in browse.services) s.name: ipv4Of(s)}, {'Hall': '192.168.1.8', 'Den': '192.168.1.9'});
      expect(browse.services.first.port, 6466);
      expect(browse.services.first.txt!['bt'], 'AA:BB'.codeUnits);
      expect(told, ['Hall', 'Den']);
      expect(asked, ['Hall', 'Den'], reason: 'the one that said nothing is not asked for twice in one browse');

      final again = await browseServices(kServiceType, ios: false, addresses: addresses);
      await pumpEventQueue();
      expect(again.services.map((s) => s.name), ['Hall', 'Den'], reason: 'no waiting this time');
    });

    test('is found after all when it answers late, and the plugin is asked again from then on', () async {
      final back = Completer<void>();
      phone(host: '192.168.1.8', names: ['Attic', 'Hall'], gone: {'Attic': back});
      final asked = resolver({'Hall': '192.168.1.8'});
      final addresses = AdvertAddresses(patience: soon);
      final browse = await browseServices(kServiceType, ios: false, addresses: addresses);
      await Future<void>.delayed(const Duration(milliseconds: 250));
      expect(browse.services.map((s) => s.name), ['Hall']);
      back.complete();
      await pumpEventQueue();
      expect(browse.services.map((s) => s.name), ['Hall', 'Attic']);

      asked.clear();
      final again = await browseServices(kServiceType, ios: false, addresses: addresses);
      await pumpEventQueue();
      expect(again.services.map((s) => s.name), ['Attic', 'Hall']);
      expect(asked, isEmpty);
    });

    test('and nobody to ask instead: nothing is thrown, the browse only finds nothing more', () async {
      phone(host: '192.168.1.8', names: ['Attic', 'Hall'], gone: {'Attic': Completer<void>()});
      final browse = await browseServices(kServiceType, ios: false, addresses: AdvertAddresses(patience: soon));
      await Future<void>.delayed(const Duration(milliseconds: 250));
      expect(browse.services, isEmpty);
    });
  });

  test('a service that leaves the network leaves the list', () async {
    phone(host: '192.168.1.8');
    final browse = await browseServices(kServiceType, ios: false);
    await pumpEventQueue();
    expect(browse.services, hasLength(1));
    final data = channel.codec.encodeMethodCall(
      MethodCall('onServiceLost', {'handle': browse.id, 'service.name': 'Hall', 'service.type': kServiceType}),
    );
    await binding.defaultBinaryMessenger.handlePlatformMessage(channel.name, data, (_) {});
    expect(browse.services, isEmpty);
  });

  test('an IPv6 address is no use, an IPv4 one beside it is', () {
    nsd.Service at(List<InternetAddress>? addresses) =>
        nsd.Service(name: 'TV', type: kServiceType, host: 'Android-2.local.', addresses: addresses);
    expect(ipv4Of(at(null)), isNull);
    expect(ipv4Of(at([InternetAddress('fe80::1')])), isNull);
    expect(ipv4Of(at([InternetAddress('fe80::1'), InternetAddress('192.168.1.7')])), '192.168.1.7');
  });

  test('iOS lets the app browse every type it looks for', () {
    final plist = File('ios/Runner/Info.plist').readAsStringSync();
    final allowed = RegExp(r'<key>NSBonjourServices</key>\s*<array>([\s\S]*?)</array>').firstMatch(plist)!.group(1)!;
    for (final type in _types) {
      expect(allowed, contains('<string>$type</string>'));
    }
  });
}
