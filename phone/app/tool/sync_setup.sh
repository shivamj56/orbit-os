#!/bin/sh
# Puts the TV-side install bundle into the app, under phone/app/assets/setup/ (phone/SPEC.md, "Bundled files"):
#
#   launcher/app/build/outputs/apk/release/app-release.apk        -> orbit-home.apk
#   launcher/livetv/build/outputs/apk/release/livetv-release.apk  -> orbit-live.apk
#   setup/tv/orbit-setup.sh                                       -> orbit-setup.sh.gzip
#   setup/tv/orbit-undo.sh                                        -> orbit-undo.sh.gzip
#
# The scripts go in gzipped (setup_host.dart unpacks them on their way to the TV): App Store Connect turns away an iPhone
# app with a plain .sh in it, "not signed at all". (Not named .gz: Android's build unpacks those by itself.)
#
# Run it before `flutter build apk`. Every source must be there already; a missing one is an error (build the
# launcher APKs with launcher/gradlew, and the two scripts come from the main agent's setup/tv/).
set -eu

app_dir=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
repo_dir=$(CDPATH='' cd -- "$app_dir/../.." && pwd)
dest="$app_dir/assets/setup"

# source -> bundled name
set -- \
  "$repo_dir/launcher/app/build/outputs/apk/release/app-release.apk:orbit-home.apk" \
  "$repo_dir/launcher/livetv/build/outputs/apk/release/livetv-release.apk:orbit-live.apk" \
  "$repo_dir/setup/tv/orbit-setup.sh:orbit-setup.sh.gzip" \
  "$repo_dir/setup/tv/orbit-undo.sh:orbit-undo.sh.gzip"

missing=''
for pair do
  src=${pair%:*}
  if [ ! -f "$src" ]; then
    missing="$missing\n  $src"
  fi
done
if [ -n "$missing" ]; then
  printf 'sync_setup: these source files are missing, so the bundle is not complete:%b\n' "$missing" >&2
  printf 'sync_setup: build the launcher APKs (launcher/gradlew :app:assembleRelease :livetv:assembleRelease)\n' >&2
  printf 'sync_setup: and make sure setup/tv/orbit-setup.sh and orbit-undo.sh exist.\n' >&2
  exit 1
fi

mkdir -p "$dest"
rm -f "$dest"/orbit-setup.sh "$dest"/orbit-setup.sh.gz "$dest"/orbit-undo.sh "$dest"/orbit-undo.sh.gz # earlier names
for pair do
  src=${pair%:*}
  name=${pair#*:}
  case "$name" in
    *.gzip) gzip -9 -n -c -- "$src" > "$dest/$name.part" ;;
    *) cp -- "$src" "$dest/$name.part" ;;
  esac
  mv -- "$dest/$name.part" "$dest/$name"
  bytes=$(wc -c < "$dest/$name" | tr -d ' ')
  echo "sync_setup: $src -> $dest/$name ($bytes bytes)"
done
