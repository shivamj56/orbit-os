import 'package:flutter/services.dart';
import 'package:flutter/widgets.dart';

import 'app/demo_store.dart';
import 'app/orbit_app.dart';
import 'app/theme.dart';
import 'cloud/firebase_backend.dart';
import 'quick/quick_remote.dart';
import 'tv/brands/direct_link.dart';
import 'tv/brands/makers.dart';
import 'tv/tv_client.dart';
import 'tv/tv_store.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Firebase (options from google-services.json) starts alongside the page; if it fails, the Wi-Fi path still works.
  final firebase = FirebaseBackend.start();
  // Demo mode is known before anything talks to a TV (a small file; a few milliseconds).
  final demoStore = FileDemoStore();
  final demo = await demoStore.load();
  await SystemChrome.setPreferredOrientations(const [DeviceOrientation.portraitUp]);
  await SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  SystemChrome.setSystemUIOverlayStyle(OrbitColors.systemBars);
  runApp(OrbitApp(firebase: firebase, demoStore: demoStore, demo: demo));
}

/// Where the widget's own engine starts (QuickRemote.kt), without a screen: one press, then it waits a while for the next.
@pragma('vm:entry-point')
void quickMain() {
  WidgetsFlutterBinding.ensureInitialized();
  serveQuickRemote(
    QuickRemote(
      store: SecureTvStore(),
      client: TvClient(),
      direct: DirectLink(store: SecureDirectStore(), make: makeBrandTv, finder: makeBrandFinder()),
    ),
  );
}
