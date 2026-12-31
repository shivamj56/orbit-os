# Orbit for iPhone

The same Orbit as on Android: the page from `phone/ui` in a full-screen WebView, and Flutter for everything a page
cannot do. The iPhone's own code is in `phone/app/ios` (Swift where Android has Kotlin). What differs from Android, and
why, is in [phone/SPEC.md](../phone/SPEC.md), "Orbit on iPhone" and "Sign in with Apple".

| | |
|---|---|
| Bundle id | `dev.shiv.orbit` (the same as the Android package) |
| Devices | iPhone only, portrait, iOS 15 or later |
| Apple team | `Z8Q945V7W2`, the company's Apple Developer account: the App Store shows the company's legal name as the seller |
| Version | `version:` in `phone/app/pubspec.yaml`, `1.8.0+14` = CFBundleShortVersionString 1.8.0, CFBundleVersion 14 (in the store's review: 1.7.0, 13) |
| Sign-in | Sign in with Apple and Google, the same size, Apple first (App Store Guideline 4.8) |

## Where it stands (30 December 2026)

| Step | State |
|---|---|
| The app, its Swift code and its tests | done, and in step with Android from 1.7.0 on (one code base, no branch of its own) |
| Firebase: the iOS app `dev.shiv.orbit` in `orbit-family-room`, Apple sign-in on, the new link rule published | done (14 Nov) |
| Apple's agreements | accepted (checked 30 Dec: the API answers) |
| Xcode on the Mac | installed |
| The bundle id `dev.shiv.orbit` | registered (30 Dec) |
| The app's record in App Store Connect | made (30 Dec): "Orbit OS: Smart TV Remote", Apple ID 6854091018; [below](#the-app-record) |
| The Sign in with Apple key, for deleting accounts | **made by the owner** in the developer site; [below](#sign-in-with-apple) |
| The release archive, 1.7.0 (13) | built and checked with `phone/app/tool/ios_release.sh` (30 Dec) |
| Signing for the App Store | done (30 Dec): a distribution certificate and the profile "Orbit App Store"; [below](#signing). The IPA of 1.7.0 (13) is signed and checked |
| Upload, TestFlight | 1.7.0 (13) sent with `phone/app/tool/ios_release.sh --upload` (30 Dec) |
| App Review | 1.7.0 (13) sent on 30 Dec 2026; it goes on sale by itself once Apple approves it |
| Listing, screenshots, review notes, age rating, price | sent through App Store Connect's API (30 Dec). The privacy answers are typed in the web page (the API has no call for them) |

What an iPhone does not have: the tile and the widget, a share extension (a link is pasted under Keyboard), the cricket
score ([phone/SPEC.md](../phone/SPEC.md), "Cricket score"), and Orbit Live TV (the owner's choice of 30 December 2026: App
Review asks for the right to every channel an app brings). `ios_release.sh` stops if `orbit-live.apk` gets into the app; a
TV set up from an iPhone gets Orbit Home alone. It asks for the local network on the first search, and for the
microphone and speech recognition when somebody first speaks to the TV. The photo for the TV's home screen comes from the
iPhone's own picker, which needs no permission.

## One-time setup on the Mac

1. Install **Xcode** from the Mac App Store, open it once and let it install its components. Then, in Terminal:
   ```bash
   sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
   ```
   ```bash
   xcodebuild -downloadPlatform iOS
   ```
   The second one fetches the iPhone simulator and SDK (several GB).
2. **Firebase's iPhone settings**, kept out of git like `google-services.json`: download `GoogleService-Info.plist` from
   Firebase › Project settings › Your apps, then
   ```bash
   phone/app/tool/ios_firebase.sh path/to/GoogleService-Info.plist
   ```
   It copies the plist to `ios/Runner/` and writes `ios/Flutter/Firebase.xcconfig` (Google Sign-In's URL scheme). A
   build without them still works, with the cloud path off: the page then offers no sign-in at all.
3. **An App Store Connect API key** (Users and Access › Integrations), in `~/.appstoreconnect/private_keys/`, where Apple's
   tools look for it. Signing and uploading go through this key, so nobody signs in to Xcode. Never paste the key anywhere.

## Build and send to TestFlight

From the repository folder, the TV apps first (the iPhone app carries them for Orbit Setup, signed with the TV key):

```bash
(cd launcher && ANDROID_USER_HOME=<folder with the TV key> ./gradlew :app:assembleRelease :livetv:assembleRelease)
```
```bash
(cd phone/ui && npm ci && npm run build) && phone/app/tool/sync_ui.sh && phone/app/tool/sync_setup.sh
```
```bash
ASC_KEY_ID=<key id> ASC_ISSUER_ID=<issuer id> phone/app/tool/ios_release.sh --upload
```

`ios_release.sh` refuses to start without the real page, the TV bundle or Firebase's settings, then archives with
Xcode, exports `phone/app/build/ios/ipa/Orbit.ipa`, checks its bundle id, its version against `pubspec.yaml`,
Firebase's plist and the Sign in with Apple entitlement, and with `--upload` sends it to App Store Connect. Without
`--upload` it only makes and checks the IPA; with `--archive` it stops before the IPA, needs no key and asks Apple
nothing, which is the way to see that a release still builds. Apple takes 5 to 30 minutes to process a build; then it is
in TestFlight, where testers (people added in App Store Connect › TestFlight) install it with Apple's TestFlight app.

Apple also reads what the app carries. The first upload came back with "Invalid Signature. Code object is not signed at
all" (30 December 2026): a plain `.sh` inside an iPhone app counts as a program that nobody signed. So `sync_setup.sh`
puts the two TV scripts in gzipped, and Orbit unpacks them on their way to the TV; `test/bundle_test.dart` keeps plain
scripts out.

Every upload needs a higher build number: raise `+N` in `pubspec.yaml` (Android's versionCode is the same number,
so the two stores stay in step).

### Signing

The archive is made unsigned, and the export signs it for the App Store. (Xcode's own way signs an archive for
development first, and that stops with "Your team has no devices from which to generate a provisioning profile" on an
account without a registered iPhone.)

With a key that may use Apple's cloud certificates the export does all of it by itself. A key that may not ("Cloud signing
permission error") needs both made by hand in the developer site: an Apple Distribution certificate, its private key in a
keychain of its own, and an App Store profile for `dev.shiv.orbit`. They last a year. The script is told of them with three
variables:

```bash
export ORBIT_PROFILE="<the profile's name>" ORBIT_KEYCHAIN="<the keychain>" ORBIT_KEYCHAIN_PASSWORD_FILE="<a file only you can read>"
```

Then `ios_release.sh` as above; with `--again` it signs the archive that is there, if it still holds the newest page and TV
apps. If that keychain is ever lost, take the certificate back in the developer site and make a new one: apps in the store
are not affected.

## Try it in the iPhone simulator

```bash
cd phone/app && flutter run -d "iPhone 17"
```

Everything but the TV's own network works there, and demo mode ("Try Orbit without a TV") shows every screen. The
simulator allows one thing that an iPhone does not, sending multicast: that a TV of another make is found is only proved
on a real iPhone. The simulator cannot do Sign in with Apple unless it is signed in to an Apple Account, and a debug build
has no App Store profile, so try Apple's sheet on a TestFlight build. The Swift tests run with:

```bash
xcodebuild test -workspace ios/Runner.xcworkspace -scheme Runner -destination 'platform=iOS Simulator,name=iPhone 17'
```

## The app record

App Store Connect › Apps › + › New App, signed in as the Account Holder or an Admin:

| Field | Value |
|---|---|
| Platforms | iOS |
| Name | Orbit OS: Smart TV Remote (if taken: Orbit OS: TV Remote & Setup) |
| Primary language | English (U.K.), as on Google Play |
| Bundle ID | dev.shiv.orbit (registered by the first build; or Certificates, Identifiers & Profiles › Identifiers › +) |
| SKU | orbit-os-ios |
| User access | Full access |

Then, in the record:

- **Pricing and availability:** free, all countries. Under "iPhone and iPad apps on Apple silicon Mac" and Vision
  Pro, turn availability off: Orbit needs the home Wi-Fi of a phone.
- **App Privacy** (the web page only). Apple counts what the libraries in the app collect as well, so the answers are
  Orbit's own and everything Google's parts declare in their privacy manifests (`PrivacyInfo.xcprivacy` in the archive;
  Xcode's Organizer › Generate Privacy Report shows them together). Nothing is used for tracking:

  | Data | Whose | Purpose | Linked to the user |
  |---|---|---|---|
  | Contact info › Name, Email address | Orbit (optional sign-in), Google's sign-in | App Functionality | yes |
  | Contact info › Phone number | Google's sign-in | App Functionality | yes |
  | Location › Coarse location | Google's sign-in (from the IP address, against fraud) | App Functionality | yes |
  | Identifiers › User ID | Orbit, Firebase, Google's sign-in | App Functionality, Analytics (Google's) | yes |
  | Identifiers › Device ID | Google's sign-in | Analytics (Google's) | yes |
  | Usage data › Product interaction | Orbit: the TV's commands and what it plays, kept while a TV is linked | App Functionality | yes |
  | Usage data › Other usage data | Google's sign-in | Analytics (Google's) | yes |
  | Diagnostics › Other diagnostic data | Firebase | Analytics (Google's) | no |
  | Other data › Other data types | Google's sign-in | App Functionality, Analytics (Google's) | yes |

  Help mode's pictures of the TV screen pass through and are deleted, so they are not "collected" in Apple's sense. Nor
  are the sound of somebody speaking to the TV (Apple's own recognition gets it, Orbit keeps none) and the photo for the
  TV's home screen (it goes from the iPhone to the TV over the home Wi-Fi). Privacy policy
  URL: https://shivamj56.github.io/orbit-os-site/privacy.html.
- **Age rating:** none of the content questions apply: 4+.
- **App Review information:** notes for the reviewer (demo mode "Try Orbit without a TV", why Orbit
  carries two Android TV apps, how sign-in is used), a contact phone number and email of the owner's choosing.
- **Export compliance** is answered in the app itself (`ITSAppUsesNonExemptEncryption` NO: only Apple's and Google's
  HTTPS, the Keychain, and the RSA signature that authenticates the phone to the TV).

Name, subtitle, keywords, description, promotional text, URLs and screenshots can go in through the API once the record
exists.

## Sign in with Apple

Firebase has Apple switched on (Authentication › Sign-in method). Apple asks apps to revoke Sign in with Apple when an
account is deleted; Orbit does it through Firebase, which needs a Sign in with Apple key once:

1. developer.apple.com › Certificates, Identifiers & Profiles › Keys › +: name "Orbit Sign in with Apple", tick
   **Sign in with Apple**, Configure › primary App ID `dev.shiv.orbit`, Save, Register, and **Download** the `.p8`
   (Apple lets you download it once).
2. Firebase › Authentication › Sign-in method › Apple › OAuth code flow configuration: Apple team ID `Z8Q945V7W2`,
   the key's id, and the key's text.

Until then deleting an Apple account still deletes everything; only the revoke is skipped, and the person can remove
Orbit under Settings › Apple Account › Sign in with Apple on the iPhone.

A TV links to an Apple account only with Orbit Home 3.4 or later (Orbit 1.5 carries it): Orbit Setup puts it on the TV.
