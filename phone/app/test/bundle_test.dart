// The TV-side bundle the app carries (assets/setup/, phone/SPEC.md "Bundled files") must be the repository's own scripts:
// Orbit 1.5.2 shipped an older orbit-setup.sh by mistake, and its 15-minute trial then could not start on any TV.
// The assets are git-ignored build inputs (tool/sync_setup.sh), so this only checks a checkout that has them.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  for (final name in ['orbit-setup.sh', 'orbit-undo.sh']) {
    final bundled = File('assets/setup/$name.gzip');
    test('assets/setup/$name.gzip is setup/tv/$name', () {
      final source = File('../../setup/tv/$name');
      expect(source.existsSync(), isTrue, reason: 'setup/tv/$name is part of the repository');
      expect(
        utf8.decode(gzip.decode(bundled.readAsBytesSync())),
        source.readAsStringSync(),
        reason: 'run tool/sync_setup.sh before building the app',
      );
    }, skip: bundled.existsSync() ? false : 'no bundle in this checkout');
  }

  test('Orbit Live TV goes into the Android app only (App Review asks for the right to every channel an app brings)', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    expect(pubspec, contains('- path: assets/setup/orbit-live.apk\n      platforms:\n        - android\n'));
    // The whole folder by name would bring it back.
    expect(pubspec, isNot(contains('- assets/setup/\n')));
  });

  test('no plain script goes into the app: App Store Connect turns an iPhone app with one away', () {
    final assets = Directory('assets');
    final scripts = [
      for (final file in assets.listSync(recursive: true).whereType<File>())
        if (file.path.endsWith('.sh') || (file.statSync().mode & 0x49) != 0) file.path,
    ];
    expect(scripts, isEmpty);
  });
}
