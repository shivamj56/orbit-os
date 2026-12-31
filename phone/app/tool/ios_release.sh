#!/bin/sh
# Orbit for iPhone, signed for the App Store, on a Mac with Xcode (docs/ios.md). Signing goes through the App Store
# Connect API key, so nobody has to sign in to Xcode: Xcode makes or fetches the certificate and the provisioning
# profile itself (-allowProvisioningUpdates), when the IPA is exported.
#
#   tool/ios_release.sh --archive  # build/ios/archive/Orbit.xcarchive, checked: no key, and nothing asked of Apple
#   tool/ios_release.sh            # the same, then build/ios/ipa/Orbit.ipa, signed for the App Store and checked
#   tool/ios_release.sh --upload   # the same, then sent to App Store Connect (TestFlight); never to App Review
#   ... --again                    # with either of the last two: from the archive made last, without building it anew
#
# A key that may not use Apple's cloud certificates (docs/ios.md, "Signing") signs with a certificate made by hand:
# ORBIT_PROFILE is the name of the App Store profile, ORBIT_KEYCHAIN the keychain with the certificate's private key and
# ORBIT_KEYCHAIN_PASSWORD_FILE the file with that keychain's password.
#
# Needs: Xcode (xcode-select pointing at it) and Flutter 3.47.9 on PATH; for the IPA also the key file AuthKey_<id>.p8
# in ~/.appstoreconnect/private_keys/, and ASC_KEY_ID and ASC_ISSUER_ID in the environment. Before it: the page in
# assets/ui (tool/sync_ui.sh), the TV bundle in assets/setup (tool/sync_setup.sh, after the launcher APKs), and
# Firebase's plist (tool/ios_firebase.sh). Nothing here prints the key.
set -eu

app=$(cd "$(dirname "$0")/.." && pwd)
upload=false
sign=true
again=false
for arg in "$@"; do
  case "$arg" in
    --archive) sign=false ;;
    --upload) upload=true ;;
    --again) again=true ;;
    *) echo "usage: tool/ios_release.sh [--archive | [--upload] [--again]]" >&2; exit 2 ;;
  esac
done

fail() { echo "ios_release: $*" >&2; exit 1; }

if $sign; then
  : "${ASC_KEY_ID:?ios_release: set ASC_KEY_ID (the App Store Connect API key id)}"
  : "${ASC_ISSUER_ID:?ios_release: set ASC_ISSUER_ID (the issuer id of that key)}"
  key="${ASC_KEY_PATH:-$HOME/.appstoreconnect/private_keys/AuthKey_$ASC_KEY_ID.p8}"
  [ -f "$key" ] || fail "no API key file at $key"
  auth="-allowProvisioningUpdates -authenticationKeyPath $key -authenticationKeyID $ASC_KEY_ID -authenticationKeyIssuerID $ASC_ISSUER_ID"
fi

xcodebuild -version >/dev/null 2>&1 || fail "Xcode is not selected: sudo xcode-select -s /Applications/Xcode.app"
want_flutter=3.47.9
have_flutter=$(flutter --version 2>/dev/null | sed -n 's/^Flutter \([0-9.]*\).*/\1/p')
[ "$have_flutter" = "$want_flutter" ] || fail "Flutter is ${have_flutter:-missing}, not $want_flutter (pubspec.lock was made with it)"

[ -s "$app/assets/ui/index.html" ] || fail "assets/ui/index.html is missing: build phone/ui, then tool/sync_ui.sh"
for f in orbit-home.apk orbit-setup.sh.gzip orbit-undo.sh.gzip; do
  [ -s "$app/assets/setup/$f" ] || fail "assets/setup/$f is missing: build the launcher APKs, then tool/sync_setup.sh"
done
grep -q "Orbit's placeholder page" "$app/assets/ui/index.html" && fail "assets/ui holds the placeholder page, not the real one"
[ -f "$app/ios/Runner/GoogleService-Info.plist" ] && [ -f "$app/ios/Flutter/Firebase.xcconfig" ] ||
  fail "Firebase's iPhone settings are missing: tool/ios_firebase.sh path/to/GoogleService-Info.plist"

version=$(sed -n 's/^version: *\([0-9][0-9.]*+[0-9][0-9]*\).*$/\1/p' "$app/pubspec.yaml")
echo "ios_release: Orbit $version"

# What went into an app: bundle id, version, the Firebase plist, and the Sign in with Apple entitlement.
check_app() {
  bundle=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$1/Info.plist")
  short=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$1/Info.plist")
  build=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$1/Info.plist")
  [ "$bundle" = dev.shiv.orbit ] || fail "the app is $bundle, not dev.shiv.orbit"
  [ "$short+$build" = "$version" ] || fail "the app says $short+$build, pubspec.yaml $version"
  [ -f "$1/GoogleService-Info.plist" ] || fail "the app has no GoogleService-Info.plist"
  codesign -d --entitlements :- "$1" 2>/dev/null | grep -q com.apple.developer.applesignin ||
    fail "the app is not signed with the Sign in with Apple entitlement"
  # pubspec.yaml keeps Orbit Live TV to Android: App Review asks for the right to every channel an app brings.
  [ -s "$1/Frameworks/App.framework/flutter_assets/assets/setup/orbit-home.apk" ] || fail "the app does not carry Orbit Home"
  [ ! -e "$1/Frameworks/App.framework/flutter_assets/assets/setup/orbit-live.apk" ] || fail "the app carries Orbit Live TV"
}

archive="$app/build/ios/archive/Orbit.xcarchive"
built="$archive/Products/Applications/Runner.app"
out="$app/build/ios/ipa"
rm -rf "$out"
cd "$app"

if $again; then
  [ -d "$built" ] || fail "there is no archive to use again"
  # Not an archive of another page or other TV apps than the ones here now.
  inside="$built/Frameworks/App.framework/flutter_assets/assets"
  for f in ui/index.html setup/orbit-home.apk setup/orbit-setup.sh.gzip setup/orbit-undo.sh.gzip; do
    cmp -s "assets/$f" "$inside/$f" || fail "the archive has another $f than assets/$f: build it anew"
  done
else
  rm -rf "$archive"
  flutter pub get --enforce-lockfile >/dev/null
  # The Xcode project's Flutter settings for a release build (Generated.xcconfig: version, build number, Dart defines).
  flutter build ios --release --config-only --no-codesign
  # Archived unsigned: Xcode's own way signs an archive for development first, which wants a registered iPhone, and an
  # App Store build never uses that profile. The export below signs it for the App Store.
  xcodebuild -workspace ios/Runner.xcworkspace -scheme Runner -configuration Release \
    -destination 'generic/platform=iOS' -archivePath "$archive" CODE_SIGNING_ALLOWED=NO archive | tail -n 25
  [ -d "$built" ] || fail "the archive was not made (the lines above say why)"
  # The export takes the entitlements from the archive's signature, so it gets one, good on this Mac only.
  for f in "$built"/Frameworks/*; do
    [ ! -e "$f" ] || codesign --force --sign - "$f" || fail "$f could not be signed"
  done
  codesign --force --sign - --entitlements ios/Runner/Runner.entitlements "$built" || fail "the archive could not be signed"
fi
check_app "$built"
echo "ios_release: $archive, dev.shiv.orbit $short ($build), checked"
$sign || exit 0

work=$(mktemp -d)
keychains=$(security list-keychains -d user | sed 's/^ *"//; s/"$//')
# The keychain is on the list codesign looks through only while this runs.
restore() {
  rm -rf "$work"
  if [ -n "${ORBIT_KEYCHAIN:-}" ]; then
    echo "$keychains" | tr '\n' '\0' | xargs -0 security list-keychains -d user -s
  fi
}
trap restore EXIT
trap 'exit 1' INT TERM
options="$work/ExportOptions.plist"
cp ios/ExportOptions.plist "$options"
if [ -n "${ORBIT_PROFILE:-}" ]; then
  /usr/libexec/PlistBuddy -c 'Set :signingStyle manual' -c 'Add :signingCertificate string Apple Distribution' \
    -c 'Add :provisioningProfiles dict' -c "Add :provisioningProfiles:dev.shiv.orbit string $ORBIT_PROFILE" "$options"
fi
if [ -n "${ORBIT_KEYCHAIN:-}" ]; then
  [ -f "$ORBIT_KEYCHAIN" ] || fail "no keychain at $ORBIT_KEYCHAIN"
  security unlock-keychain -p "$(cat "$ORBIT_KEYCHAIN_PASSWORD_FILE")" "$ORBIT_KEYCHAIN"
  { echo "$keychains"; echo "$ORBIT_KEYCHAIN"; } | tr '\n' '\0' | xargs -0 security list-keychains -d user -s
fi

# shellcheck disable=SC2086 # $auth is a list of flags
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$options" -exportPath "$out" \
  $auth | tail -n 15
ipa=$(ls "$out"/*.ipa 2>/dev/null | head -n 1)
[ -n "$ipa" ] || fail "no IPA was exported"
mv "$ipa" "$out/Orbit.ipa"
ipa="$out/Orbit.ipa"

unzip -q "$ipa" -d "$work/ipa"
check_app "$work/ipa/Payload/Runner.app"
echo "ios_release: $ipa ($(wc -c < "$ipa" | tr -d ' ') bytes), dev.shiv.orbit $short ($build), checked"

if $upload; then
  /usr/libexec/PlistBuddy -c 'Set :destination upload' "$options"
  # shellcheck disable=SC2086
  xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$options" -exportPath "$out/upload" \
    $auth >"$work/upload.log" 2>&1 || { tail -n 25 "$work/upload.log" >&2; fail "App Store Connect did not take it"; }
  tail -n 4 "$work/upload.log"
  echo "ios_release: sent to App Store Connect. TestFlight shows it after Apple's processing (usually 5-30 minutes)."
fi
