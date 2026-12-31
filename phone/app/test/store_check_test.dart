// Whether Orbit Home is in the TVs' app store (lib/setup/store_check.dart), and the two questions about a TV that is set up
// on the TV itself, without developer mode.
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:orbit/setup/store_check.dart';

void main() {
  test('the page is there, or it is not', () async {
    final asked = <http.BaseRequest>[];
    var status = 404;
    final check = StoreCheck(
      client: MockClient((request) async {
        asked.add(request);
        return http.Response('', status);
      }),
    );
    expect(await check.there(), isFalse);
    // Published since: found the next time, and then not asked for again.
    status = 200;
    expect(await check.there(), isTrue);
    status = 500;
    expect(await check.there(), isTrue);
    expect(asked, hasLength(2));
    expect(asked.first.method, 'HEAD', reason: 'the page itself is over a megabyte');
    expect('${asked.first.url}', 'https://play.google.com/store/apps/details?id=dev.shiv.orbit.home');
  });

  test('sent on to another page is "not there": a Wi-Fi\'s sign-in page answers 200 too', () async {
    final asked = <http.BaseRequest>[];
    final check = StoreCheck(
      client: MockClient((request) async {
        asked.add(request);
        return http.Response('', 302, headers: {'location': 'https://wifi.example/sign-in'});
      }),
    );
    expect(await check.there(), isFalse);
    expect(asked.single.followRedirects, isFalse);
  });

  test('offline is "not there", never an error', () async {
    final check = StoreCheck(client: MockClient((_) async => throw http.ClientException('no network')));
    expect(await check.there(), isFalse);
  });
}
