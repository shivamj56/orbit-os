import Foundation
import Security

#if canImport(Flutter)
  import Flutter
#endif

/// The phone's identity for Google TV / Android TV remote control, behind the channel `dev.shiv.orbit/atvidentity`
/// (lib/tv/brands/android_tv.dart, `PlatformRemoteIdentity`): the iPhone's side of
/// android/app/src/main/kotlin/dev/shiv/orbit/AtvIdentity.kt, with the same one operation and answer.
///
/// Google's remote protocol knows a phone by its TLS client certificate: the TV pairs with it once (the code on its
/// screen), then takes only that certificate on its remote port. So the certificate must stay the same. On the first
/// `load` an RSA-2048 key and a self-signed X.509 v3 certificate are made and kept together as one Keychain item (this
/// phone only, readable after the first unlock); every `load` answers `{"cert": PEM, "key": PEM}` (the key in PKCS#8,
/// "PRIVATE KEY"), which Dart's TLS presents to the TV.
///
/// Nothing here is logged.
final class AtvIdentity {
  static let channelName = "dev.shiv.orbit/atvidentity"

  /// Both as DER: the certificate, and the key in PKCS#8.
  struct Pair: Codable, Equatable {
    let certificate: Data
    let key: Data
  }

  /// Where the kept pair is: the Keychain in the app ([Keychain]), memory in tests.
  struct Store {
    let read: () throws -> Pair?
    let write: (Pair) throws -> Void
  }

  private let store: Store
  private let lock = NSLock()

  init(store: Store = AtvIdentity.keychain) {
    self.store = store
  }

  /// The kept identity as PEM, made first if there is none (one at a time: two loads never make two keys).
  func load() throws -> [String: String] {
    lock.lock()
    defer { lock.unlock() }
    let pair: Pair
    if let kept = try store.read() {
      pair = kept
    } else {
      pair = try AtvIdentity.make()
      try store.write(pair)
    }
    return [
      "cert": AtvIdentity.pem("CERTIFICATE", pair.certificate),
      "key": AtvIdentity.pem("PRIVATE KEY", pair.key),
    ]
  }

  /// PEM: the base64 of [der] in 64-column lines between the BEGIN and END lines of [label].
  static func pem(_ label: String, _ der: Data) -> String {
    let body = der.base64EncodedString(options: [.lineLength64Characters, .endLineWithLineFeed])
    return "-----BEGIN \(label)-----\n\(body)\n-----END \(label)-----\n"
  }

  // ---- kept in the Keychain ----

  private static let item: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "dev.shiv.orbit.atvidentity",
    kSecAttrAccount as String: "phone",
  ]

  static let keychain = Store(
    read: {
      var query = item
      query[kSecReturnData as String] = true
      var found: CFTypeRef?
      let status = SecItemCopyMatching(query as CFDictionary, &found)
      if status == errSecItemNotFound { return nil }
      guard status == errSecSuccess, let data = found as? Data else { throw AtvIdentityError.keychain(status) }
      return try PropertyListDecoder().decode(Pair.self, from: data)
    },
    write: { pair in
      let encoder = PropertyListEncoder()
      encoder.outputFormat = .binary
      var new = item
      new[kSecValueData as String] = try encoder.encode(pair)
      new[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
      let status = SecItemAdd(new as CFDictionary, nil)
      guard status == errSecSuccess else { throw AtvIdentityError.keychain(status) }
    }
  )

  // ---- the key and its certificate ----

  private static let commonName = "Orbit"
  private static let validYears = 30

  static func make(now: Date = Date()) throws -> Pair {
    let attributes: [String: Any] = [
      kSecAttrKeyType as String: kSecAttrKeyTypeRSA,
      kSecAttrKeySizeInBits as String: 2048,
      kSecPrivateKeyAttrs as String: [kSecAttrIsPermanent as String: false] as [String: Any],
    ]
    var error: Unmanaged<CFError>?
    guard let key = SecKeyCreateRandomKey(attributes as CFDictionary, &error),
      let own = SecKeyCopyExternalRepresentation(key, &error) as Data?,
      let publicKey = SecKeyCopyPublicKey(key),
      let shared = SecKeyCopyExternalRepresentation(publicKey, &error) as Data?
    else { throw AtvIdentityError.security(error?.takeRetainedValue()) }

    var serial = [UInt8](repeating: 0, count: 16)
    guard SecRandomCopyBytes(kSecRandomDefault, serial.count, &serial) == errSecSuccess else {
      throw AtvIdentityError.security(nil)
    }
    // Positive, never zero (RFC 5280 4.1.2.2), and already the shortest form DER wants.
    serial[0] = serial[0] & 0x3f | 0x40
    var utc = Calendar(identifier: .gregorian)
    utc.timeZone = TimeZone(identifier: "UTC")!
    guard let until = utc.date(byAdding: .year, value: validYears, to: now) else { throw AtvIdentityError.security(nil) }

    // TBSCertificate ::= SEQUENCE { [0] EXPLICIT version (v3), serialNumber, signature, issuer, validity, subject,
    //                               subjectPublicKeyInfo }, the issuer and the subject both CN=Orbit, no extensions:
    // the TV needs only the key, in a certificate that stays the same.
    let algorithm = der(0x30, sha256WithRsa + null)
    let name = der(0x30, der(0x31, der(0x30, commonNameOid + der(0x0c, Data(commonName.utf8)))))
    let keyInfo = der(0x30, der(0x30, rsaEncryption + null) + der(0x03, [0] + shared))
    let tbs = der(
      0x30,
      der(0xa0, der(0x02, [2])) + der(0x02, Data(serial)) + algorithm + name
        + der(0x30, time(now, utc) + time(until, utc)) + name + keyInfo)
    guard let signature = SecKeyCreateSignature(key, .rsaSignatureMessagePKCS1v15SHA256, tbs as CFData, &error) as Data?
    else { throw AtvIdentityError.security(error?.takeRetainedValue()) }

    // PrivateKeyInfo (PKCS#8) around the RSAPrivateKey (PKCS#1) that Security exports.
    let pkcs8 = der(0x30, der(0x02, [0]) + der(0x30, rsaEncryption + null) + der(0x04, own))
    return Pair(certificate: der(0x30, tbs + algorithm + der(0x03, [0] + signature)), key: pkcs8)
  }

  /// RFC 5280 4.1.2.5: UTCTime for the years 1950 to 2049, GeneralizedTime from 2050 (the end of 30 years).
  private static func time(_ date: Date, _ utc: Calendar) -> Data {
    let short = (1950...2049).contains(utc.component(.year, from: date))
    let format = DateFormatter()
    format.locale = Locale(identifier: "en_US_POSIX")
    format.calendar = utc
    format.timeZone = utc.timeZone
    format.dateFormat = short ? "yyMMddHHmmss'Z'" : "yyyyMMddHHmmss'Z'"
    return der(short ? 0x17 : 0x18, Data(format.string(from: date).utf8))
  }

  /// Tag, length (short form below 128, else long form) and content.
  private static func der(_ tag: UInt8, _ content: Data) -> Data {
    var length: [UInt8] = []
    if content.count < 0x80 {
      length = [UInt8(content.count)]
    } else {
      var rest = content.count
      while rest > 0 {
        length.insert(UInt8(rest & 0xff), at: 0)
        rest >>= 8
      }
      length.insert(0x80 | UInt8(length.count), at: 0)
    }
    return Data([tag] + length) + content
  }

  private static func der(_ tag: UInt8, _ content: [UInt8]) -> Data { der(tag, Data(content)) }

  /// Whole OBJECT IDENTIFIER elements: sha256WithRSAEncryption, rsaEncryption (RFC 8017) and id-at-commonName; and NULL.
  private static let sha256WithRsa = Data([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b])
  private static let rsaEncryption = Data([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01])
  private static let commonNameOid = Data([0x06, 0x03, 0x55, 0x04, 0x03])
  private static let null = Data([0x05, 0x00])
}

enum AtvIdentityError: Error {
  case keychain(OSStatus)
  case security(CFError?)
}

#if canImport(Flutter)
  extension AtvIdentity {
    /// Answers `load` on [channelName]. Making the key the first time takes a moment, so the work runs on a queue of its
    /// own and the answer goes back on the main thread, where Flutter wants it.
    func register(with messenger: FlutterBinaryMessenger) -> FlutterMethodChannel {
      let channel = FlutterMethodChannel(name: AtvIdentity.channelName, binaryMessenger: messenger)
      channel.setMethodCallHandler { [weak self] call, result in
        guard let self, call.method == "load" else { return result(FlutterMethodNotImplemented) }
        AtvIdentity.queue.async {
          let answer: Any
          do {
            answer = try self.load()
          } catch {
            answer = FlutterError(code: "atvidentity", message: "The Android TV identity could not be made", details: nil)
          }
          DispatchQueue.main.async { result(answer) }
        }
      }
      return channel
    }

    private static let queue = DispatchQueue(label: "dev.shiv.orbit.atvidentity")
  }
#endif
