import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:nsd/nsd.dart' as nsd;

/// Starts browsing for services of [type], each with the address the rest of Orbit needs.
///
/// Android's NsdManager gives a service's address when asked for it ([AdvertAddresses]). Apple's Bonjour gives only a host
/// name ("Android-2.local."), so on an iPhone the plugin looks its IPv4 address up as well ([ios] and [addresses] are for
/// tests).
Future<nsd.Discovery> browseServices(String type, {bool? ios, AdvertAddresses? addresses}) async {
  // `_androidtvremote2` is one letter longer than the standard allows, and Google's TVs advertise it all the same. Both
  // phones browse it; only the plugin's own check refused it, so that a Google TV was never found by it.
  nsd.disableServiceTypeValidation(true);
  if (ios ?? Platform.isIOS) return nsd.startDiscovery(type, ipLookupType: nsd.IpLookupType.v4);
  final adverts = await nsd.startDiscovery(type, autoResolve: false);
  final ask = addresses ?? _addresses;
  // The same browse (stopping goes by its id) with the services whose address is known, as the plugin gives them.
  final found = nsd.Discovery(adverts.id);
  void report(nsd.Service advert, nsd.ServiceStatus status) {
    if (status == nsd.ServiceStatus.lost) return found.remove(advert);
    unawaited(
      ask.of(advert).then(found.add, onError: (Object e) => debugPrint('orbit: no address for a $type advert: $e')),
    );
  }

  adverts.addServiceListener(report);
  for (final advert in adverts.services) {
    report(advert, nsd.ServiceStatus.found);
  }
  return found;
}

final AdvertAddresses _addresses = AdvertAddresses();

/// The address behind an advert, on Android.
///
/// An advert can outlive its device: that of a TV whose plug was pulled stays in the phone's memory for a while, and Android
/// may then say nothing at all, not even that it failed. package:nsd asks for one address at a time and waits for the answer
/// without end, so one such advert and mDNS found nothing any more until the app was closed. Here an advert holds up the
/// others for [patience] at most. After one that did, AdvertResolver.kt asks for the rest, each on its own, until
/// package:nsd has its answer after all.
class AdvertAddresses {
  AdvertAddresses({this.patience = const Duration(seconds: 2)});

  static const MethodChannel _channel = MethodChannel('dev.shiv.orbit/adverts');

  /// A device that is there answers in a fraction of a second.
  final Duration patience;

  /// Done when the next advert may be asked for: package:nsd has its answer, or [patience] is over.
  Future<void>? _turn;

  /// package:nsd still waits for an answer that took longer than [patience].
  bool _stuck = false;

  /// [advert] with its address, whenever that comes; it throws when there is none.
  Future<nsd.Service> of(nsd.Service advert) async {
    while (_turn != null) {
      await _turn;
    }
    if (_stuck) return _askAndroid(advert);
    final answer = nsd.resolve(advert);
    final settled = answer.then<void>((_) {}, onError: (Object _) {}).whenComplete(() => _stuck = false);
    _turn = settled.timeout(patience, onTimeout: () => _stuck = true).whenComplete(() => _turn = null);
    return answer;
  }

  Future<nsd.Service> _askAndroid(nsd.Service advert) async {
    final said = await _channel.invokeMapMethod<String, Object?>('resolve', {'name': advert.name, 'type': advert.type});
    if (said == null) throw TimeoutException('it did not answer');
    final txt = said['txt'];
    return nsd.Service(
      name: advert.name,
      type: advert.type,
      host: said['host'] as String?,
      port: said['port'] as int?,
      txt: txt is Map ? txt.cast<String, Uint8List?>() : null,
    );
  }
}

/// The service's IPv4 address, or null when it only has an IPv6 one or a name.
String? ipv4Of(nsd.Service service) {
  for (final address in service.addresses ?? const <InternetAddress>[]) {
    if (address.type == InternetAddressType.IPv4) return address.address;
  }
  final host = service.host;
  if (host != null && InternetAddress.tryParse(host)?.type == InternetAddressType.IPv4) return host;
  return null;
}
