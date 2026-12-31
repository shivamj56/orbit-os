// The classic ADB client (lib/setup/adb.dart) driven against a fake device over an in-memory transport: no sockets,
// no RSA (the crypto is faked), so the CNXN/AUTH handshake, the "waiting for Allow" moment, the failure reasons,
// legacy shell output, line streaming with the exit code, and the sync push are all exercised here. At the end, the
// app's own files on their way to the TV, over a real socket on 127.0.0.1.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/foundation.dart' show FlutterError, listEquals;
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:orbit/setup/adb.dart';
import 'package:orbit/setup/setup_host.dart';
import 'package:orbit/tv/models.dart';

/// A two-way byte pipe: what the client writes reaches [FakeAdbDevice], what the device sends reaches the client.
class Pipe implements AdbTransport {
  final StreamController<Uint8List> _incoming = StreamController<Uint8List>();
  void Function(Uint8List bytes)? toDevice;

  @override
  Stream<Uint8List> get incoming => _incoming.stream;

  @override
  void add(List<int> bytes) => toDevice?.call(Uint8List.fromList(bytes));

  @override
  Future<void> close() async {
    if (!_incoming.isClosed) await _incoming.close();
  }

  void fromDevice(Uint8List bytes) {
    if (!_incoming.isClosed) _incoming.add(bytes);
  }

  void deviceClosed() {
    if (!_incoming.isClosed) _incoming.close();
  }
}

/// The RSA key, faked: fixed bytes, no maths. The fake device does not verify it.
class FakeAdbCrypto implements AdbCrypto {
  int signs = 0;
  int pubKeyReads = 0;

  @override
  Future<Uint8List> signToken(Uint8List token) async {
    signs++;
    return Uint8List(256)..fillRange(0, 256, 0x5a);
  }

  @override
  Future<String> publicKey() async {
    pubKeyReads++;
    return 'QAAAAfakepublickey orbit@phone\u0000';
  }
}

/// The device half of the classic ADB protocol, enough to answer the client.
class FakeAdbDevice {
  FakeAdbDevice(
    this._pipe, {
    this.auth = 'none',
    Map<String, List<String>>? shell,
    this.unfinished = const {},
    this.refusesFile,
    this.goneAfter,
    this.inOnePiece = false,
  }) : _shell = shell ?? const {} {
    _pipe.toDevice = _onHostBytes;
  }

  final Pipe _pipe;

  /// 'none' (no auth), 'acceptSignature', 'allowAfterKey', 'cancelAfterKey', 'hangAfterKey', 'tls'.
  final String auth;

  /// Shell command -> the output chunks to send, each as its own WRTE (so line streaming across chunks is tested).
  final Map<String, List<String>> _shell;

  /// The shell commands still at work once their output is out, until [finish].
  final Set<String> unfinished;

  /// Why a sync push is refused, said while the file is still on its way, as adbd does.
  final String? refusesFile;

  /// The plug is out: the device takes nothing and says nothing any more, and nobody closes the connection. In the middle of
  /// a file with [goneAfter], once it has that many bytes.
  bool gone = false;
  final int? goneAfter;

  /// What the device says to one message of the phone's arrives all at once, as when the phone was busy meanwhile.
  final bool inOnePiece;
  BytesBuilder? _piece;

  /// Messages from the phone that belong to no stream.
  int nudges = 0;

  /// What a sync push delivered.
  final BytesBuilder pushed = BytesBuilder(copy: false);
  String? pushPath;
  int? pushMode;

  final BytesBuilder _buffer = BytesBuilder(copy: false);
  int _nextRemote = 100;
  int? _syncHostId;
  int? _syncRemote;

  static const int _cnxn = 0x4e584e43;
  static const int _auth = 0x48545541;
  static const int _open = 0x4e45504f;
  static const int _okay = 0x59414b4f;
  static const int _wrte = 0x45545257;
  static const int _clse = 0x45534c43;

  void _onHostBytes(Uint8List chunk) {
    if (gone) return;
    final piece = _piece = inOnePiece ? BytesBuilder() : null;
    _answer(chunk);
    _piece = null;
    if (piece != null && piece.isNotEmpty) _pipe.fromDevice(piece.takeBytes());
  }

  void _answer(Uint8List chunk) {
    _buffer.add(chunk);
    final data = _buffer.takeBytes();
    var offset = 0;
    while (data.length - offset >= 24) {
      final view = ByteData.sublistView(data, offset);
      final command = view.getUint32(0, Endian.little);
      final arg0 = view.getUint32(4, Endian.little);
      final arg1 = view.getUint32(8, Endian.little);
      final length = view.getUint32(12, Endian.little);
      if (data.length - offset - 24 < length) break;
      final payload = Uint8List.sublistView(data, offset + 24, offset + 24 + length);
      offset += 24 + length;
      _handle(command, arg0, arg1, payload);
    }
    if (offset > 0) _buffer.add(Uint8List.sublistView(data, offset));
  }

  void _send(int command, int arg0, int arg1, [Uint8List? payload]) {
    final bytes = AdbMessage(command, arg0, arg1, payload ?? Uint8List(0)).toBytes();
    final piece = _piece;
    piece == null ? _pipe.fromDevice(bytes) : piece.add(bytes);
  }

  void _sendCnxn() =>
      _send(_cnxn, 0x01000000, 256 * 1024, Uint8List.fromList(utf8.encode('device::fake\u0000')));

  void _sendToken() => _send(_auth, 1, 0, Uint8List(20)..fillRange(0, 20, 0x11));

  /// The person presses Allow, for 'hangAfterKey'.
  void allow() => _sendCnxn();

  void _handle(int command, int arg0, int arg1, Uint8List payload) {
    switch (command) {
      case _cnxn:
        if (auth == 'tls') {
          _pipe.fromDevice(Uint8List.fromList([0x16, 0x03, 0x01, 0x00, 0x05, 1, 2, 3, 4, 5]));
        } else if (auth == 'none') {
          _sendCnxn();
        } else {
          _sendToken();
        }
      case _auth:
        if (arg0 == 2) {
          // The host signed the token. Accept it, or reject and ask again (then the host sends its public key).
          if (auth == 'acceptSignature') {
            _sendCnxn();
          } else {
            _sendToken();
          }
        } else if (arg0 == 3) {
          // The host sent its public key: this is the "Allow USB debugging?" moment.
          switch (auth) {
            case 'allowAfterKey':
              _sendCnxn();
            case 'cancelAfterKey':
              _pipe.deviceClosed();
            case 'hangAfterKey':
              break; // never answer
          }
        }
      case _open:
        final service = utf8.decode(payload).replaceAll('\u0000', '');
        final remote = _nextRemote++;
        _send(_okay, remote, arg0);
        if (service.startsWith('shell:')) {
          _runShell(service.substring('shell:'.length), remote, arg0);
        } else if (service.startsWith('sync:')) {
          _syncHostId = arg0;
          _syncRemote = remote;
        }
      case _wrte:
        // Flow-control OKAY back to the host (arg0 = device remote, arg1 = host local).
        _send(_okay, arg1, arg0);
        if (_syncHostId == arg0) _onSync(payload);
      case _clse:
        // The host closed its stream; nothing more to do.
        if (arg1 == 0) nudges++;
    }
  }

  void _runShell(String cmd, int remote, int hostLocal) {
    final chunks = _shell[cmd] ?? const [''];
    for (final chunk in chunks) {
      _send(_wrte, remote, hostLocal, Uint8List.fromList(utf8.encode(chunk)));
    }
    if (unfinished.contains(cmd)) {
      _working = (remote, hostLocal);
    } else {
      _send(_clse, remote, hostLocal);
    }
  }

  (int, int)? _working;

  /// The command in [unfinished] says [last] and ends.
  void finish(String last) {
    final (remote, hostLocal) = _working!;
    _send(_wrte, remote, hostLocal, Uint8List.fromList(utf8.encode(last)));
    _send(_clse, remote, hostLocal);
  }

  void _onSync(Uint8List payload) {
    if (payload.length < 8) return;
    final id = ascii.decode(payload.sublist(0, 4));
    final len = ByteData.sublistView(payload, 4, 8).getUint32(0, Endian.little);
    switch (id) {
      case 'SEND':
        final target = utf8.decode(payload.sublist(8, 8 + len));
        final comma = target.lastIndexOf(',');
        pushPath = target.substring(0, comma);
        pushMode = int.tryParse(target.substring(comma + 1));
        final why = refusesFile;
        if (why != null) {
          final fail = BytesBuilder()
            ..add(ascii.encode('FAIL'))
            ..add(Uint8List(4)..buffer.asByteData().setUint32(0, why.length, Endian.little))
            ..add(ascii.encode(why));
          _send(_wrte, _syncRemote!, _syncHostId!, fail.toBytes());
        }
      case 'DATA':
        pushed.add(payload.sublist(8, 8 + len));
        gone = pushed.length >= (goneAfter ?? pushed.length + 1);
      case 'DONE' when refusesFile != null:
        _send(_clse, _syncRemote!, _syncHostId!);
      case 'DONE':
        final okay = BytesBuilder()
          ..add(ascii.encode('OKAY'))
          ..add(Uint8List(4));
        _send(_wrte, _syncRemote!, _syncHostId!, okay.toBytes());
    }
  }
}

/// The app's assets, from memory.
class _Assets extends CachingAssetBundle {
  _Assets(this.files);

  final Map<String, List<int>> files;

  @override
  Future<ByteData> load(String key) async {
    final bytes = files[key];
    if (bytes == null) throw FlutterError('no asset $key');
    return ByteData.sublistView(Uint8List.fromList(bytes));
  }
}

/// The connection went, in the words the page knows (phone/ui/src/setup/flow.ts).
final Matcher lost = isA<AdbFailure>()
    .having((e) => e.reason, 'reason', 'unreachable')
    .having((e) => e.message, 'message', 'The connection to the TV closed.');

void main() {
  group('AdbConnection handshake', () {
    test('a device that accepts the signature connects with no Allow prompt', () async {
      final pipe = Pipe();
      final crypto = FakeAdbCrypto();
      FakeAdbDevice(pipe, auth: 'acceptSignature');
      var waiting = 0;
      final connection = await AdbConnection.open(pipe, crypto, onAuthWaiting: () => waiting++);
      expect(crypto.signs, 1);
      expect(crypto.pubKeyReads, 0, reason: 'the key was known, so no public key was sent');
      expect(waiting, 0, reason: 'no "Allow USB debugging?" needed');
      await connection.close();
    });

    test('an unknown key sends the public key and fires setupAuth waiting, then Allow connects', () async {
      final pipe = Pipe();
      final crypto = FakeAdbCrypto();
      FakeAdbDevice(pipe, auth: 'allowAfterKey');
      var waiting = 0;
      final connection = await AdbConnection.open(pipe, crypto, onAuthWaiting: () => waiting++);
      expect(crypto.signs, 1);
      expect(crypto.pubKeyReads, 1);
      expect(waiting, 1, reason: 'waiting for Allow was announced exactly once');
      await connection.close();
    });

    test('Cancel on the TV is the reason "refused"', () async {
      final pipe = Pipe();
      FakeAdbDevice(pipe, auth: 'cancelAfterKey');
      await expectLater(
        AdbConnection.open(pipe, FakeAdbCrypto()),
        throwsA(isA<AdbFailure>().having((e) => e.reason, 'reason', 'refused')),
      );
    });

    test('no Allow within the window is the reason "timeout", after waiting was announced', () async {
      final pipe = Pipe();
      var waiting = 0;
      FakeAdbDevice(pipe, auth: 'hangAfterKey');
      await expectLater(
        AdbConnection.open(
          pipe,
          FakeAdbCrypto(),
          onAuthWaiting: () => waiting++,
          allowTimeout: const Duration(milliseconds: 150),
          handshakeTimeout: const Duration(milliseconds: 100),
        ),
        throwsA(isA<AdbFailure>().having((e) => e.reason, 'reason', 'timeout')),
      );
      expect(waiting, 1);
    });

    test('a TLS record (Wireless debugging only) is the reason "tls"', () async {
      final pipe = Pipe();
      FakeAdbDevice(pipe, auth: 'tls');
      await expectLater(
        AdbConnection.open(pipe, FakeAdbCrypto()),
        throwsA(isA<AdbFailure>().having((e) => e.reason, 'reason', 'tls')),
      );
    });
  });

  group('AdbConnection streams', () {
    Future<AdbConnection> connected(FakeAdbDevice Function(Pipe) make) async {
      final pipe = Pipe();
      make(pipe);
      return AdbConnection.open(pipe, FakeAdbCrypto());
    }

    test('shell returns the whole output, stdout and stderr together', () async {
      final connection = await connected(
        (p) => FakeAdbDevice(p, shell: {
          'getprop': ['[ro.product.model]: [MiTV-AXFU0]\n[ro.build.version.sdk]: [34]\n'],
        }),
      );
      final out = await connection.shell('getprop');
      expect(out, contains('MiTV-AXFU0'));
      expect(out, contains('[ro.build.version.sdk]: [34]'));
      await connection.close();
    });

    test('an answer that comes in one piece with its end is not lost, however many parts it has', () async {
      final parts = [for (var i = 0; i < 20; i++) 'package:app$i\n'];
      final connection = await connected(
        (p) => FakeAdbDevice(p, inOnePiece: true, shell: {
          'pm list packages': parts,
          'sh x; echo @orbit-exit \$?': [...parts, '@orbit-exit 3\n'],
        }),
      );
      expect(await connection.shell('pm list packages', timeout: const Duration(seconds: 5)), parts.join());
      final lines = <String>[];
      expect(await connection.run('sh x', lines.add), 3);
      expect(lines, hasLength(20));
      await connection.close();
    });

    test('run streams each line and parses the exit code, without emitting the @orbit-exit sentinel', () async {
      final connection = await connected(
        (p) => FakeAdbDevice(p, shell: {
          // The run command is "<cmd>; echo @orbit-exit \$?"; the device echoes lines then the sentinel.
          'sh orbit-setup.sh; echo @orbit-exit \$?': ['one\ntw', 'o\nthree\n', '@orbit-exit 7\n'],
        }),
      );
      final lines = <String>[];
      final exit = await connection.run('sh orbit-setup.sh', lines.add);
      expect(lines, ['one', 'two', 'three']);
      expect(exit, 7);
      await connection.close();
    });

    test('a switch run reaches the page line by line, however the TV cuts its output, with the exit code', () async {
      const cmd = 'sh /data/local/tmp/orbit/orbit-setup.sh switch stock';
      final connection = await connected(
        (p) => FakeAdbDevice(p, shell: {
          // switch_stock's lines, cut mid-line and with the shell's \r\n, as a real TV's output arrives.
          '$cmd; echo @orbit-exit \$?': [
            '@orbit step switch st',
            'art\r\non com.google.android.apps.tv.launcherx\r\n@orbit step sw',
            'itch ok\r\n@orbit done ok\r\n',
            '@orbit-exit 0\r\n',
          ],
        }),
      );
      final lines = <String>[];
      final exit = await connection.run(cmd, lines.add);
      expect(lines, ['@orbit step switch start', 'on com.google.android.apps.tv.launcherx', '@orbit step switch ok', '@orbit done ok']);
      expect(exit, 0);
      await connection.close();
    });

    test('a switch that stops says its fail lines, and its exit code comes even without a last newline', () async {
      const cmd = 'sh /data/local/tmp/orbit/orbit-setup.sh switch orbit';
      final connection = await connected(
        (p) => FakeAdbDevice(p, shell: {
          '$cmd; echo @orbit-exit \$?': [
            '@orbit step switch start\n@orbit step switch fail Orbit Home is not on this TV\n',
            '@orbit done fail Orbit Home is not on this TV\n@orbit-exit 1',
          ],
        }),
      );
      final lines = <String>[];
      final exit = await connection.run(cmd, lines.add);
      expect(lines, [
        '@orbit step switch start',
        '@orbit step switch fail Orbit Home is not on this TV',
        '@orbit done fail Orbit Home is not on this TV',
      ]);
      expect(exit, 1);
      await connection.close();
    });

    test('push sends the bytes with mode 0644 and reports how many', () async {
      late FakeAdbDevice device;
      final connection = await connected((p) => device = FakeAdbDevice(p));
      final bytes = Uint8List(200000);
      for (var i = 0; i < bytes.length; i++) {
        bytes[i] = i & 0xff;
      }
      final written = await connection.push(bytes, '/data/local/tmp/orbit/orbit-home.apk');
      expect(written, bytes.length);
      expect(device.pushPath, '/data/local/tmp/orbit/orbit-home.apk');
      expect(device.pushMode, 0x1a4, reason: '0644 octal');
      expect(device.pushed.toBytes(), bytes);
      await connection.close();
    });

    // "The connection went" and "the script stopped" are two things: the page offers another way out of each.
    const script = 'sh orbit-setup.sh; echo @orbit-exit \$?';

    test('a connection that drops during a script is no exit code', () async {
      final pipe = Pipe();
      FakeAdbDevice(pipe, shell: {
        script: ['@orbit step home ok\n'],
      }, unfinished: {script});
      final connection = await AdbConnection.open(pipe, FakeAdbCrypto());
      final lines = <String>[];
      final run = connection.run('sh orbit-setup.sh', lines.add);
      final ended = expectLater(run, throwsA(lost));
      await pumpEventQueue();
      expect(lines, ['@orbit step home ok']);
      pipe.deviceClosed();
      await ended;
      await expectLater(connection.shell('echo'), throwsA(lost), reason: 'nothing works on it any more');
    });

    test('a script that is stopped on the TV has no exit line either, but the connection is there', () async {
      final connection = await connected(
        (p) => FakeAdbDevice(p, shell: {
          script: ['@orbit step home start\nKilled\n'],
        }),
      );
      expect(await connection.run('sh orbit-setup.sh', (_) {}), -1);
      await connection.close();
    });

    test('a connection that drops in the middle of an answer gives no half answer', () async {
      final pipe = Pipe();
      FakeAdbDevice(pipe, shell: {
        'pm list packages': ['package:one\npack'],
      }, unfinished: {'pm list packages'});
      final connection = await AdbConnection.open(pipe, FakeAdbCrypto());
      final ended = expectLater(connection.shell('pm list packages'), throwsA(lost));
      await pumpEventQueue();
      pipe.deviceClosed();
      await ended;
    });

    test('a connection that drops in the middle of a file ends the push', () async {
      final pipe = Pipe();
      final device = FakeAdbDevice(pipe, goneAfter: 100000);
      final connection = await AdbConnection.open(pipe, FakeAdbCrypto());
      final ended = expectLater(
        connection.push(Uint8List(300000), '/data/local/tmp/orbit/orbit-home.apk'),
        throwsA(lost),
      );
      await pumpEventQueue();
      expect(device.pushed.length, 2 * 64 * 1024);
      pipe.deviceClosed();
      await ended.timeout(const Duration(seconds: 5));
    });

    test('a file the TV does not take: its own reason, though it came before the file was all sent', () async {
      final connection = await connected((p) => FakeAdbDevice(p, refusesFile: 'No space left on device'));
      await expectLater(
        connection.push(Uint8List(200000), '/data/local/tmp/orbit/orbit-home.apk'),
        throwsA(
          isA<AdbFailure>()
              .having((e) => e.reason, 'reason', 'refused')
              .having((e) => e.message, 'message', 'The TV would not take the file: No space left on device'),
        ),
      );
      await connection.close();
    });

    test('a TV that says nothing at all any more is gone, though nobody closed the connection', () async {
      final pipe = Pipe();
      final device = FakeAdbDevice(pipe);
      final connection = await AdbConnection.open(pipe, FakeAdbCrypto());
      device.gone = true;
      await expectLater(connection.shell('echo orbit', timeout: const Duration(milliseconds: 100)), throwsA(lost));
      await expectLater(connection.shell('echo orbit'), throwsA(lost), reason: 'known now, at once');
    });
  });

  group('PlatformSetupHost sends the bundled files', () {
    late ServerSocket tv;
    late FakeAdbDevice device;

    setUp(() async {
      tv = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
      tv.listen((socket) {
        final pipe = Pipe();
        device = FakeAdbDevice(pipe);
        pipe.incoming.listen(socket.add, onDone: socket.destroy);
        socket.listen((bytes) => pipe.toDevice!(bytes), onError: (Object _) {}, onDone: socket.destroy);
      });
    });
    tearDown(() => tv.close());

    Future<PlatformSetupHost> connected(Map<String, List<int>> files) async {
      final host = PlatformSetupHost(crypto: FakeAdbCrypto(), assets: _Assets(files));
      await host.connect('127.0.0.1', tv.port);
      return host;
    }

    test('a script is gzipped in the app and plain on the TV', () async {
      final script = File('../../setup/tv/orbit-setup.sh').readAsBytesSync();
      final host = await connected({'assets/setup/orbit-setup.sh.gzip': gzip.encode(script)});
      final reply = await host.pushAsset('orbit-setup.sh', '/data/local/tmp/orbit/orbit-setup.sh');
      expect(reply, {'bytes': script.length});
      expect(device.pushPath, '/data/local/tmp/orbit/orbit-setup.sh');
      expect(
        listEquals(device.pushed.toBytes(), script),
        isTrue,
        reason: 'the TV has the script itself, byte for byte',
      );
      await host.close();
    });

    test('an app goes as it is', () async {
      final apk = List<int>.generate(70000, (i) => (i * 7) & 0xff);
      final host = await connected({'assets/setup/orbit-home.apk': apk});
      expect(await host.pushAsset('orbit-home.apk', '/data/local/tmp/orbit/orbit-home.apk'), {'bytes': apk.length});
      expect(listEquals(device.pushed.toBytes(), apk), isTrue);
      await host.close();
    });

    test('a script that is missing or damaged is an error, and the TV gets nothing', () async {
      final host = await connected({'assets/setup/orbit-undo.sh.gzip': utf8.encode('#!/system/bin/sh')});
      for (final name in ['orbit-setup.sh', 'orbit-undo.sh']) {
        await expectLater(
          host.pushAsset(name, '/data/local/tmp/orbit/$name'),
          throwsA(isA<OpError>().having((e) => e.status, 'status', 500)),
        );
      }
      expect(device.pushPath, isNull);
      await host.close();
    });
  });

  group('PlatformSetupHost and a TV that goes away', () {
    /// A TV on 127.0.0.1 that answers [shell] as told; its devices, the first one Orbit's own connection.
    Future<(ServerSocket, List<FakeAdbDevice>)> serve({
      String auth = 'none',
      Map<String, List<String>> shell = const {},
      Set<String> unfinished = const {},
    }) async {
      final devices = <FakeAdbDevice>[];
      final tv = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
      tv.listen((socket) {
        final pipe = Pipe();
        devices.add(FakeAdbDevice(pipe, auth: auth, shell: shell, unfinished: unfinished));
        pipe.incoming.listen(socket.add, onDone: socket.destroy);
        socket.listen((bytes) => pipe.toDevice!(bytes), onError: (Object _) {}, onDone: socket.destroy);
      });
      addTearDown(tv.close);
      return (tv, devices);
    }

    Matcher setupError(String reason, String message) =>
        isA<SetupError>().having((e) => e.reason, 'reason', reason).having((e) => e.message, 'message', message);

    const script = 'sh orbit-setup.sh install; echo @orbit-exit \$?';

    test('a script without a word from a TV that is gone: the port is tried, and the run ends as a lost connection', () async {
      final (tv, _) = await serve(shell: {
        script: ['@orbit step home start\n'],
      }, unfinished: {script});
      final host = PlatformSetupHost(crypto: FakeAdbCrypto(), quiet: const Duration(milliseconds: 100));
      await host.connect('127.0.0.1', tv.port);
      final lines = <String>[];
      host.onLine = lines.add;
      final ended = expectLater(
        host.run('sh orbit-setup.sh install'),
        throwsA(setupError('unreachable', 'The connection to the TV closed.')),
      );
      // The plug is out: nothing answers there any more, and nobody closed the connection.
      await tv.close();
      await ended.timeout(const Duration(seconds: 10));
      expect(lines, ['@orbit step home start']);
      await expectLater(
        host.shell('echo orbit', const Duration(seconds: 1)),
        throwsA(setupError('unreachable', 'The connection to the TV closed.')),
      );
      await host.close();
    });

    test('a script that is only slow is never cut off, however often it is quiet', () async {
      final (tv, devices) = await serve(shell: {
        script: ['@orbit step home start\n'],
      }, unfinished: {script});
      final host = PlatformSetupHost(crypto: FakeAdbCrypto(), quiet: const Duration(milliseconds: 60));
      await host.connect('127.0.0.1', tv.port);
      final run = host.run('sh orbit-setup.sh install');
      // Asked again and again whether it is there, and it is.
      while (devices.first.nudges < 3) {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      }
      devices.first.finish('@orbit done ok\n@orbit-exit 0\n');
      expect(await run, {'exit': 0});
      final asked = devices.length;
      await Future<void>.delayed(const Duration(milliseconds: 200));
      expect(devices, hasLength(asked), reason: 'nobody asks once the script is done');
      await host.close();
    });

    test('a TV left for another one never becomes the one setup works on, whenever it says yes', () async {
      const model = 'getprop ro.product.model';
      final (first, firsts) = await serve(auth: 'hangAfterKey', shell: {
        model: ['First'],
      });
      final (second, _) = await serve(shell: {
        model: ['Second'],
      });
      final host = PlatformSetupHost(crypto: FakeAdbCrypto());
      var waiting = 0;
      host.onAuthWaiting = () => waiting++;
      final left = expectLater(host.connect('127.0.0.1', first.port), throwsA(isA<SetupError>()));
      while (waiting == 0) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
      }
      await host.connect('127.0.0.1', second.port);
      // "Allow" on the first TV after all, while the person is busy with the second.
      firsts.single.allow();
      await left.timeout(const Duration(seconds: 5));
      expect(await host.shell(model, const Duration(seconds: 5)), {'out': 'Second'});

      // Two at once, the first of which would have said yes straight away.
      final (third, _) = await serve(shell: {
        model: ['Third'],
      });
      final hasty = expectLater(host.connect('127.0.0.1', third.port), throwsA(isA<SetupError>()));
      await host.connect('127.0.0.1', second.port);
      await hasty;
      expect(await host.shell(model, const Duration(seconds: 5)), {'out': 'Second'});
      await host.close();
    });

    test('closing setup ends a question that is still open', () async {
      final (tv, _) = await serve(auth: 'hangAfterKey');
      final host = PlatformSetupHost(crypto: FakeAdbCrypto());
      var waiting = 0;
      host.onAuthWaiting = () => waiting++;
      final ended = expectLater(host.connect('127.0.0.1', tv.port), throwsA(isA<SetupError>()));
      while (waiting == 0) {
        await Future<void>.delayed(const Duration(milliseconds: 10));
      }
      await host.close();
      await ended.timeout(const Duration(seconds: 5));
      await expectLater(host.shell('echo', const Duration(seconds: 1)), throwsA(isA<OpError>()));
    });
  });
}
