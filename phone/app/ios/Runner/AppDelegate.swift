import Flutter
import UIKit

/// Orbit on the iPhone. Besides the plugins, the app itself answers the channels Dart asks the phone on, as MainActivity
/// does on Android: `dev.shiv.orbit/native` (NativeChannel.swift), Orbit Setup's RSA key and signing,
/// `dev.shiv.orbit/adbkey` (AdbKey.swift), and the certificate a Google TV without Orbit OS knows the phone by,
/// `dev.shiv.orbit/atvidentity` (AtvIdentity.swift).
@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  private var native: NativeChannel?
  private let adbKey = AdbKey()
  private var adbKeyChannel: FlutterMethodChannel?
  private let atvIdentity = AtvIdentity()
  private var atvIdentityChannel: FlutterMethodChannel?

  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    let messenger = engineBridge.applicationRegistrar.messenger()
    native = NativeChannel(messenger: messenger)
    adbKeyChannel = adbKey.register(with: messenger)
    atvIdentityChannel = atvIdentity.register(with: messenger)
  }
}
