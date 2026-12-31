#!/system/bin/sh
# Orbit Setup's changes to a TV (phone/SPEC.md, "Orbit Setup"). The TV's own shell runs this, sent by the Orbit phone
# app over the TV's debugging connection; a computer can run it the same way through tools/tv.py.
#
#   sh /data/local/tmp/orbit/orbit-setup.sh install       switch off the chosen apps, install Orbit Home and Orbit Live
#                                                         TV, make Orbit Home the home screen, turn its helper on, and
#                                                         hand over the name and the phone's token
#   sh /data/local/tmp/orbit/orbit-setup.sh name          hand over a new name.txt and restart Home so the greeting
#                                                         shows it
#   sh /data/local/tmp/orbit/orbit-setup.sh switch stock  the TV's own home screen is Home again; Orbit Home, its helper
#                                                         and everything else stay
#   sh /data/local/tmp/orbit/orbit-setup.sh switch orbit  Orbit Home is Home again, and the stock home screen goes off
#   sh /data/local/tmp/orbit/orbit-setup.sh apps          any time later: switches off the apps off.txt names and turns
#                                                         on again those on.txt names, when Orbit had switched them off
#   sh /data/local/tmp/orbit/orbit-setup.sh update        Orbit's two apps as this phone brings them, over the ones on
#                                                         the TV; nothing else changes
#   sh /data/local/tmp/orbit/orbit-setup.sh trial 900     a look before setting up: Orbit Home installed as an ordinary
#                                                         app and started for that many seconds, the TV's own home
#                                                         screen still Home, nothing switched off or turned on;
#                                                         orbit-undo.sh takes it away again
#
# It reads plan.txt, disable.txt, name.txt, token.txt, phone.txt, off.txt, on.txt and the two APKs from
# /data/local/tmp/orbit. Lines
# starting "@orbit" are for the phone; the rest is log. Every change goes into undo.txt before it is made (and out as
# "@orbit undo"), which orbit-undo.sh reads to put it all back. It never uninstalls a factory app (only an earlier build
# of Orbit's own two apps, once the new one is in its place), never switches off a core package or one of Orbit's own
# apps, and gives Home back to the stock launcher when the home step fails. Where Orbit Home could not stay the home
# screen, or the TV would lose its Wi-Fi over it, install stops in its check, before anything changes.
#
# Written for Android's mksh and toybox: no bash, and every pm, cmd and am reads /dev/null, never the list a loop reads.

D=${ORBIT_DIR:-/data/local/tmp/orbit}
PKG=dev.shiv.orbit.home
LIVE=dev.shiv.orbit.live
# The Java package Orbit Home's classes keep from their first version. It is not the app's id, so every component is written
# in full: $PKG/.HomeKeyService would name dev.shiv.orbit.home.HomeKeyService, which does not exist.
CLS=com.gathin.tvhome
# Orbit's two apps before 11 Nov, under their first ids. Install puts the new ones in their place
# (phone/SPEC.md, "From the earlier ids"; old_orbit tells them from CleanYourTV's). OLD_RE is OLD_PKG as a sed pattern.
OLD_PKG=com.gathin.tvhome
OLD_LIVE=com.gathin.livetv
OLD_RE='com\.gathin\.tvhome'
FILES=${ORBIT_FILES:-/sdcard/Android/data/$PKG/files}
OLD_FILES=${ORBIT_OLD_FILES:-/sdcard/Android/data/$OLD_PKG/files}
URI=content://$PKG.theme
OLD_URI=content://$OLD_PKG.theme
UNDO=$D/undo.txt
HOME_ACT=$PKG/$CLS.MainActivity
# Orbit Home's extras for a trial (TrialMode.java). A start of the setup itself says SET_UP, which ends a trial for good.
TRIAL_SECONDS=dev.shiv.orbit.home.extra.TRIAL_SECONDS
TRIAL_ID=dev.shiv.orbit.home.extra.TRIAL_ID
SET_UP=dev.shiv.orbit.home.extra.SET_UP
HELPER=$PKG/$CLS.HomeKeyService
LISTENER=$PKG/$CLS.GuardRevival
DREAM=$PKG/$CLS.ClockDream
# Kept in step with tools/disable.sh (CORE_RE, CORE_OK) and phone/ui/src/setup/catalog.json.
CORE_RE='^(android|android\.ext\.(services|shared)|com\.android\.sdksandbox|com\.android\.location\.fused|com\.android\.systemui|com\.android\.shell|com\.android\.phone|com\.android\.settings|com\.android\.tv\.settings|com\.(google\.)?android\.(permissioncontroller|packageinstaller|ext\.services|ext\.shared|modulemetadata)|com\.google\.android\.overlay\.modules.*|com\.android\.providers\..*|com\.cltv\.mal|com\.mediatek\.(tis|tv\.service|tv\.agent))$'
CORE_OK='^com\.android\.providers\.(calendar|contacts|userdictionary|blockednumber)$'
# The stock home screen and what must go with it: switched off only once Orbit Home has started and is Home.
LATE_RE='^(com\.google\.android\.apps\.tv\.launcherx(\.overlay)?|com\.google\.android\.tungsten\.setupwraith|com\.google\.android\.apps\.tv\.dreamx)$'
# Google TV's home screen, and Google's setup app. That one answers Home too, ahead of every app that was installed: on
# while the home screen is off, it finds nothing to set up, and the TV stays black or starts over and over. So it goes
# off before the home screen, and comes back after it.
GTV=com.google.android.apps.tv.launcherx
WRAITH=com.google.android.tungsten.setupwraith

say() { echo "@orbit $*"; }
step() { say step "$@"; }
stop_fail() { say done fail "$*"; exit 1; }
plan() { sed -n "s/^$1=//p" "$D/plan.txt" 2>/dev/null | head -n 1 | tr -d '\r '; }
has() { pm list packages "$1" </dev/null 2>/dev/null | tr -d '\r' | grep -qx "package:$1"; }
is_off() { pm list packages -d "$1" </dev/null 2>/dev/null | tr -d '\r' | grep -qx "package:$1"; }
home_now() {
  cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME </dev/null 2>/dev/null |
    tr -d '\r' | tail -n 1
}
# Whether $1 (package/activity) is a home screen somebody can use: not Orbit's own, and none of those that only stand in
# for one (Android's question which one to use, Google's setup app, a FallbackHome, a factory test).
is_real() {
  case "$1" in
    $PKG/*|android/*|$WRAITH/*|*/*FallbackHome*|*[Ff]actory*) return 1 ;;
    com.android.provision/*|com.android.settings/*|com.android.tv.settings/*) return 1 ;;
    $OLD_PKG/*) [ "$old" != 1 ] ;;
    */*) return 0 ;;
    *) return 1 ;;
  esac
}
setting() { v=$(settings get "$1" "$2" </dev/null 2>/dev/null | tr -d '\r'); [ "$v" = null ] && v=; echo "$v"; }
prop() { getprop "$1" </dev/null 2>/dev/null | tr -d '\r'; }
# One line of the undo record, written once. True only when it is there: a storage that is full takes no more.
note() {
  grep -qxF "$*" "$UNDO" 2>/dev/null && return 0
  echo "$*" 2>/dev/null >> "$UNDO"
  grep -qxF "$*" "$UNDO" 2>/dev/null
}
# The same, and said to the phone, which keeps every line it is sent.
remember() { note "$*" && say undo "$*"; }
# Takes a line off again. The new record has to be whole, all but that line, before it takes the old one's place.
forget() {
  grep -vxF "$*" "$UNDO" > "$UNDO.new" 2>/dev/null
  was=$(wc -c < "$UNDO"); is=$(wc -c < "$UNDO.new"); line=$*
  [ $((is)) = $((was - ${#line} - 1)) ] && mv "$UNDO.new" "$UNDO"
  rm -f "$UNDO.new"
}
# Nothing may change that the record has no room for. It is short: 64 KB is more than it ever needs.
need_room() {
  touch "$UNDO" 2>/dev/null && dd if=/dev/zero of="$D/room" bs=4096 count=16 </dev/null >/dev/null 2>&1
  rc=$?; rm -f "$D/room"
  [ $rc = 0 ] || stop_fail "The TV's storage is nearly full. Apps stop updating then: remove one you do not use, in the TV's Settings."
}
# The packages a list names, one per line: comments, blank lines and stray spaces dropped.
names() { sed 's/#.*//' "$1" 2>/dev/null | tr -d '\r\t ' | grep -v '^$'; }
# The record's lines of one kind ("home", "enable"), without the kind.
recorded() { sed -n "s/^$1 //p" "$UNDO" 2>/dev/null | tr -d '\r'; }

is_core() { echo "$1" | grep -Eq "$CORE_RE" && ! echo "$1" | grep -Eq "$CORE_OK"; }
# Orbit's own apps, under either id.
is_orbit() { case "$1" in "$PKG"|"$LIVE"|"$OLD_PKG"|"$OLD_LIVE") return 0 ;; esac; return 1; }
# com.gathin.tvhome is also the id of CleanYourTV's launcher, which Orbit Home started from. That one is somebody's own
# home screen: it stays, and Undo gives it back. It is an earlier Orbit Home only with the earlier Live TV beside it,
# which CleanYourTV never had, or when the record says so. $old keeps the answer.
old_orbit() { has $OLD_LIVE || grep -qE "^(uninstall $OLD_PKG|replaced $OLD_LIVE .*)\$" "$UNDO" 2>/dev/null; }

# A setting's value with an earlier Orbit Home's components written as the new app's, which takes its place.
renamed() {
  if [ "$old" = 1 ]; then echo "$1" | sed -e "s#$OLD_RE/\.#$PKG/$CLS.#g" -e "s#$OLD_RE/$OLD_RE\.#$PKG/$CLS.#g"; else echo "$1"; fi
}
# A colon list (the accessibility services) without the entries of the packages named after it.
without() {
  w=$1; shift
  for wp; do w=$(echo "$w" | tr ':' '\n' | grep -v "^$wp/" | tr '\n' ':'); done
  echo "$w" | sed 's/::*/:/g; s/^://; s/:$//'
}

switch_off() {
  case "$1" in ''|*[!A-Za-z0-9_.]*) echo "skip $1: not a package name"; return 0 ;; esac
  if is_core "$1"; then echo "skip $1: a core package"; return 0; fi
  if is_orbit "$1"; then echo "skip $1: one of Orbit's own apps"; return 0; fi
  has "$1" || { echo "skip $1: not on this TV"; return 0; }
  is_off "$1" && { echo "skip $1: already off"; return 0; }
  # Its line comes first: the connection can go at any moment, and an app that is off without a line stays off for good.
  new=1; grep -qxF "enable $1" "$UNDO" 2>/dev/null && new=0
  note "enable $1" || { echo "no room to note $1: it stays on"; return 1; }
  out=$(pm disable-user --user 0 "$1" </dev/null 2>&1 | tr -d '\r')
  case "$out" in
    *"new state: disabled-user"*) say undo "enable $1"; echo "off $1" ;;
    *) [ $new = 1 ] && forget "enable $1"; echo "could not switch off $1: $out"; return 1 ;;
  esac
}

# One app on again, for good: only one the record says Orbit switched off (how it was before is known for no other), and
# never the stock home screen, which comes back with "switch stock" or Undo. Its line stays on the record: Undo finds
# the app on already.
switch_on() {
  case "$1" in ''|*[!A-Za-z0-9_.]*) echo "skip $1: not a package name"; return 0 ;; esac
  if echo "$1" | grep -Eq "$LATE_RE"; then echo "skip $1: the TV's own home screen"; return 0; fi
  recorded enable | grep -qxF "$1" || { echo "skip $1: Orbit did not switch it off"; return 0; }
  has "$1" || { echo "skip $1: not on this TV"; return 0; }
  is_off "$1" || { echo "skip $1: already on"; return 0; }
  out=$(pm enable --user 0 "$1" </dev/null 2>&1 | tr -d '\r')
  is_off "$1" || { came=$((came + 1)); echo "on $1"; return 0; }
  echo "could not switch on $1: $out"; return 1
}

# The TV's own app store installed it. Orbit Home from there has the store's key, so no other build goes over it, and none
# needs to: the store keeps it up to date (phone/SPEC.md, "Without developer mode").
from_store() {
  pm list packages -i "$1" </dev/null 2>/dev/null | tr -d '\r' | grep -qE "^package:$1 +installer=com\.(android\.vending|amazon\.venezia)\$"
}

# Installs an APK over the same app or new. A new app goes on the undo record, so Undo can take it away again. One
# that takes the place of an earlier Orbit build ($3) counts as there before, unless setup had installed that one.
install_apk() {
  [ -s "$1" ] || { echo "missing $1"; return 1; }
  if from_store "$2"; then echo "kept $2: the TV's app store looks after it"; return 0; fi
  had=0; has "$2" && had=1
  if [ $had = 0 ] && [ -n "$3" ] && has "$3" && ! grep -qxF "uninstall $3" "$UNDO" 2>/dev/null; then had=1; fi
  # Its line first here too: Android finishes an install that the connection has left.
  new=0; [ $had = 0 ] && ! grep -qxF "uninstall $2" "$UNDO" 2>/dev/null && new=1
  if [ $had = 0 ]; then note "uninstall $2" || { echo "no room to note $2"; return 1; }; fi
  out=$(pm install -r -g "$1" </dev/null 2>&1 | tr -d '\r')
  case "$out" in
    *Success*) [ $had = 0 ] && say undo "uninstall $2"; return 0 ;;
    *) [ $new = 1 ] && ! has "$2" && forget "uninstall $2"; echo "pm install $2: $out"; return 1 ;;
  esac
}

# Gives a file to Orbit Home, at $2 under its theme folder (config.json, setup/name.txt): in through its own provider
# first, so the file belongs to Orbit Home. A file the shell makes in Android/data is the shell's, and Orbit Home
# cannot open it (tools/theme.sh found this). cp is the fallback, for firmware without the provider.
give() {
  rm -f "$FILES/$2" 2>/dev/null
  out=$(content write --uri "$URI/$2" < "$1" 2>&1)
  rc=$?
  case "$rc:$out" in
    0:*'Unsupported operation'*|0:*'Error while accessing provider'*|[1-9]*) ;;
    *) echo "handed over ${2##*/}"; return 0 ;;
  esac
  case "$2" in */*) mkdir -p "$FILES/${2%/*}" 2>/dev/null ;; *) mkdir -p "$FILES" 2>/dev/null ;; esac
  cat "$1" > "$FILES/$2" 2>/dev/null && { echo "copied ${2##*/}"; return 0; }
  echo "could not hand over ${2##*/}"; return 1
}

handover() { [ -f "$D/$1" ] || return 0; give "$D/$1" "setup/$1"; }

# One file out of a theme provider into $2. False when the provider, the file or `content read` is missing: content
# says so on stderr, or prints its usage when it does not know the word.
read_out() {
  err=$(content read --uri "$1" </dev/null 2>&1 >"$2")
  [ -z "$err" ] && [ -s "$2" ] && ! head -n 1 "$2" | grep -q '^usage:' && return 0
  rm -f "$2"; return 1
}

# The look of an earlier Orbit Home goes into the new one before the earlier app is removed, which takes its files
# with it. Through the earlier app's own provider first (some firmware locks the shell out of Android/data), else its
# file. A look the new app already has (tools/theme.sh) stays.
carry_look() {
  look=$D/look.json
  if read_out "$URI/config.json" "$look" || [ -s "$FILES/config.json" ]; then
    rm -f "$look"; echo "kept the look Orbit Home already has"; return 0
  fi
  read_out "$OLD_URI/config.json" "$look" || cat "$OLD_FILES/config.json" > "$look" 2>/dev/null
  if [ ! -s "$look" ]; then rm -f "$look"; echo "no look to carry over from $OLD_PKG"; return 0; fi
  if give "$look" config.json >/dev/null; then echo "carried over the look of $OLD_PKG"; else echo "could not carry over the look of $OLD_PKG"; fi
  rm -f "$look"
}

# An earlier build of one of Orbit's own apps ($1) goes once the new one ($2) is in its place. The record notes it for
# the phone; undo never puts it back.
retire() {
  has "$1" || return 0
  out=$(pm uninstall "$1" </dev/null 2>&1 | tr -d '\r')
  case "$out" in
    *Success*) remember "replaced $1 $2"; echo "removed $1"; return 0 ;;
    *) echo "could not remove $1: $out"; return 1 ;;
  esac
}

# The accessibility services as $1 says, with Orbit's helper off the list for $2 seconds before: Android binds a helper
# that it had refused, or let go, only when it comes onto the list. The others stay on it meanwhile. Somebody may need
# one of them to use the TV at all, and a connection that goes in this moment would take them all along.
rebind() {
  others=$(without "$1" $PKG)
  settings put secure enabled_accessibility_services "$others" </dev/null
  [ -n "$others" ] || settings put secure accessibility_enabled 0 </dev/null
  sleep "$2"
  settings put secure enabled_accessibility_services "$1" </dev/null
  settings put secure accessibility_enabled 1 </dev/null
}

# Turns the helper on, keeping every other accessibility service, but for the helper of an earlier Orbit Home, whose
# place the new one takes, or of CleanYourTV's launcher: two would answer the same keys. That one is on the record.
helper_on() {
  cmd appops set $PKG AUTO_START allow </dev/null >/dev/null 2>&1
  cmd appops set $PKG APP_AUTO_START allow </dev/null >/dev/null 2>&1
  appops write-settings </dev/null >/dev/null 2>&1
  rest=$(without "$(setting secure enabled_accessibility_services)" $PKG $OLD_PKG)
  rebind "${rest:+$rest:}$HELPER" 1
  case "$(setting secure enabled_accessibility_services)" in *"$HELPER"*) return 0 ;; *) return 1 ;; esac
}

# A force stop takes the helper off Android's bound services; it binds again only when the list changes.
restart_home() {
  s=$(setting secure enabled_accessibility_services)
  am force-stop $PKG </dev/null
  am start -W -a android.intent.action.MAIN -c android.intent.category.HOME -n $HOME_ACT --ez $SET_UP true </dev/null >/dev/null 2>&1
  case "$s" in *"$PKG/"*) rebind "$s" 2 ;; esac
}

# Back to the TV's own home screen, for "switch stock" and for a home step that failed half way: what the record says is
# off comes on, and so does the app that was Home, line or no line. A TV whose Home was an earlier Orbit Home (still
# installed at that point) and that has no stock one on the record gets that one back.
give_back_home() {
  c=$(recorded home | head -n 1)
  [ -n "$c" ] || c=$was_home
  for p in $({ echo "${c%%/*}"; recorded enable | grep -E "$LATE_RE"; } | grep -vxF $WRAITH | sort -u); do
    pm enable --user 0 "$p" </dev/null >/dev/null 2>&1 && echo "on $p"
  done
  [ -n "$c" ] && cmd package set-home-activity --user 0 "$c" </dev/null >/dev/null 2>&1
  # Google's setup app last, and only beside a home screen. Android forgets who is Home when another home app comes on.
  if recorded enable | grep -qxF $WRAITH && is_real "$(home_now)"; then
    pm enable --user 0 $WRAITH </dev/null >/dev/null 2>&1 && echo "on $WRAITH"
    [ -n "$c" ] && cmd package set-home-activity --user 0 "$c" </dev/null >/dev/null 2>&1
  fi
  am start -a android.intent.action.MAIN -c android.intent.category.HOME </dev/null >/dev/null 2>&1
}

# The home screen's packages ($late) off, Google's setup app first. When that one will not go, the home screen stays.
home_off() {
  if echo "$late" | grep -qxF $WRAITH; then switch_off $WRAITH || return 1; fi
  for p in $(echo "$late" | grep -vxF $WRAITH); do switch_off "$p"; done
  # Onto the disk with the record: a TV that loses its power now has to know them when it is back.
  sync
}

# Orbit Home started on its own, before the stock home screen is touched, as launcher/build-and-install.sh does:
# "Status: ok" means the activity really came up. SET_UP tells an Orbit Home that was only being tried that it stays.
# Twice, because Android says "timeout" when a slow TV takes longer than ten seconds: the second time it is up.
start_orbit_home() {
  for try in 1 2; do
    out=$(am start -W -a android.intent.action.MAIN -c android.intent.category.HOME -n $HOME_ACT --ez $SET_UP true </dev/null 2>&1 | tr -d '\r')
    case "$out" in *Error*) ;; *"Status: ok"*) return 0 ;; esac
  done
  return 1
}

# Orbit Home did not come up: the TV gets its own home screen back, which an earlier run may have switched off.
not_started() {
  give_back_home
  step home fail "Orbit Home did not start"
  case "$(home_now)" in $PKG/*) stop_fail "Orbit Home did not start" ;; esac
  stop_fail "Orbit Home did not start; the TV keeps its own home screen"
}

# Firmware that does not leave these apps alone. At the next cold start Google's setup app is on again, the home screen
# is not, and the TV stays black or starts over and over; one of them could only be saved with a new firmware from a USB
# stick. The files named here are CleanYourTV's notes on those TVs.
comes_back() {
  tv="$(prop ro.product.manufacturer | tr 'A-Z' 'a-z') $(prop ro.product.device) $(prop ro.product.name)"
  case "$tv $(prop ro.build.version.incremental)" in
    # MOKA's TVs, sold as Acer, Panasonic, Kalley and PRISM+: their Settings app turns it on at every cold start
    # (docs/devices/acer-r4g.md; examples kalley-43g200, kalley-r10g, acer-ar32hdigu2841at, panasonic-4ktv-3mup).
    moka*|*' R'[0-9]*'_GTV '*|*' R10G '*) return 0 ;;
    # TCL's G05 for the US, up to AR68; AR71 leaves it off (examples/tcl-g05-google-tv).
    *' G05_4K_US AR'[0-6][0-9]) return 0 ;;
    # ZTE's boxes wipe themselves a minute after a start with none of their own home screens on
    # (docs/devices/zte-b866f.md).
    zte*) return 0 ;;
  esac
  build=$(prop ro.build.fingerprint)
  [ -n "$build" ] && [ "$(cat "$D/comes-back.txt" 2>/dev/null)" = "$build" ] && return 0
  # Seen on this very TV: both are on the record, and only the setup app is on. Orbit never leaves them like that. It is
  # noted with the firmware it was seen on: another one may do better.
  recorded enable | grep -qxF $WRAITH && has $WRAITH && ! is_off $WRAITH && is_off $GTV || return 1
  echo "$build" > "$D/comes-back.txt"
  return 0
}

# A Wi-Fi network belongs to the app that saved it, and Android deletes it when that app is switched off. The one from a
# TV's first start is often the setup app's: without it the TV would be off the Wi-Fi, for good and in the middle of the
# setup (tools/disable.sh has the same check). No when the TV does not say whose it is; by cable nothing is lost.
keeps_wifi() {
  case "$(ip route get 1.1.1.1 </dev/null 2>/dev/null)" in *' dev eth'*) return 0 ;; esac
  owners=$(dumpsys wifi </dev/null 2>/dev/null | tr -d '\r' | grep -o 'cname=[^ ]*')
  case "$owners" in ''|*"cname=$WRAITH"*) return 1 ;; esac
  return 0
}

# Whether Orbit Home may take the home screen's place, asked before anything changes. $1 is the step that says no,
# $late what of the home screen is to go off.
may_take_home() {
  if comes_back; then
    # An earlier run may have switched the home screen off here: it comes on before the TV starts again without one.
    recorded enable | grep -qE "$LATE_RE" && give_back_home
    stays=1
  else
    # Android opens the home screen that ranks highest, whatever is chosen: Android TV's own has 2, an installed one 0.
    rank=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME </dev/null 2>/dev/null |
      sed -n 's/^ *priority=\([0-9][0-9]*\) .*/\1/p' | head -n 1)
    stays=0; [ "${rank:-0}" -gt 0 ] && ! echo "$late" | grep -qxF "$(home_now | cut -d/ -f1)" && stays=1
  fi
  if [ $stays = 1 ]; then
    step "$1" fail
    stop_fail "This TV always goes back to its own home screen, so Orbit Home cannot take its place. Choose the TV on Orbit's first screen to use your phone as its remote."
  fi
  if echo "$late" | grep -qxF $WRAITH && has $WRAITH && ! is_off $WRAITH && ! keeps_wifi; then
    step "$1" fail
    stop_fail "The TV could lose its Wi-Fi during this. On the TV, in Settings under Network & Internet, forget the saved Wi-Fi networks and join yours again, or connect the TV by cable. Then try again."
  fi
}

grants() {
  # An Orbit Home from the TV's app store is still there after Undo. What it did not have before is noted in gave.txt,
  # so that Undo takes it back.
  shop=0; held=; heard=
  if from_store $PKG; then
    shop=1; heard=$(setting secure enabled_notification_listeners)
    held=$(dumpsys package $PKG </dev/null 2>/dev/null | tr -d '\r' | grep 'granted=true')
  fi
  for perm in android.permission.WRITE_SECURE_SETTINGS android.permission.BLUETOOTH_CONNECT \
      android.permission.READ_TV_LISTINGS android.permission.ACCESS_FINE_LOCATION; do
    case "$shop$held" in 0*|*"$perm: granted=true"*) ;; *) echo "$perm" >> "$D/gave.txt" ;; esac
    if pm grant $PKG $perm </dev/null >/dev/null 2>&1; then echo "granted $perm"; else echo "not granted $perm"; fi
  done
  case "$shop$heard" in 0*|*"$LISTENER"*) ;; *) echo listener >> "$D/gave.txt" ;; esac
  cmd notification allow_listener $LISTENER </dev/null >/dev/null 2>&1 && echo "notification listener on"
  settings put secure screensaver_components $DREAM </dev/null
}

cmd_install() {
  [ -f "$D/plan.txt" ] || stop_fail "plan.txt is missing"
  need_room
  # A second run on the same TV keeps the first run's record: it is the one that knows how the TV was.
  while IFS= read -r line; do [ -n "$line" ] && say undo "$line"; done < "$UNDO"
  home=$(plan home); live=$(plan live)

  step check start
  sdk=$(getprop ro.build.version.sdk | tr -dc '0-9')
  if [ "${sdk:-0}" -lt 26 ]; then step check fail "Android 8 or later is needed"; stop_fail "This TV's Android is too old for Orbit OS"; fi
  if [ "$home" = 1 ] && [ ! -s "$D/orbit-home.apk" ]; then step check fail "Orbit Home is missing"; stop_fail "Orbit Home was not sent to the TV"; fi
  if [ "$live" = 1 ] && [ ! -s "$D/orbit-live.apk" ]; then step check fail "Orbit Live TV is missing"; stop_fail "Orbit Live TV was not sent to the TV"; fi
  old=0; old_orbit && old=1
  late=$(names "$D/disable.txt" | grep -E "$LATE_RE")
  [ "$home" = 1 ] && may_take_home check
  step check ok
  say progress 5

  # How the TV is before anything changes. Orbit's own home, under either id, is never the TV's own one, and neither is
  # one that only stands in for it. The helper list and the screensaver are read here, before an earlier Orbit Home goes
  # and takes its entries with it, and its entries are written as the new app's, which takes its place.
  step record start
  now=$(home_now)
  is_real "$now" && ! grep -q '^home ' "$UNDO" && remember "home $now"
  was_home=
  case "$old$now" in 1$OLD_PKG/*) was_home=$now ;; esac
  if [ "$home" = 1 ]; then
    grep -q '^a11y ' "$UNDO" || remember "a11y $(renamed "$(setting secure enabled_accessibility_services)")"
    grep -q '^a11y_on ' "$UNDO" || remember "a11y_on $(setting secure accessibility_enabled)"
    grep -q '^setting secure screensaver_components ' "$UNDO" ||
      remember "setting secure screensaver_components $(renamed "$(setting secure screensaver_components)")"
  fi
  step record ok
  say progress 8

  step disable start
  total=$(names "$D/disable.txt" | grep -c .)
  n=0; off=0; failed=0
  for p in $(names "$D/disable.txt"); do
    n=$((n + 1))
    say progress $((8 + 30 * n / (total > 0 ? total : 1)))
    if echo "$p" | grep -Eq "$LATE_RE"; then
      [ "$home" = 1 ] && echo "later $p" || echo "skip $p: the TV keeps its own home screen without Orbit Home"
      continue
    fi
    if switch_off "$p"; then off=$((off + 1)); else failed=$((failed + 1)); fi
  done
  if [ $failed -gt 0 ]; then step disable ok "$failed could not be switched off"; else step disable ok; fi
  say progress 40

  if [ "$home" = 1 ]; then
    step home start
    before=; [ $old = 1 ] && before=$OLD_PKG
    install_apk "$D/orbit-home.apk" $PKG $before || { step home fail "Orbit Home did not install"; stop_fail "Orbit Home did not install; the TV keeps its own home screen"; }
    say progress 50
    am force-stop $PKG </dev/null
    start_orbit_home || not_started
    home_off
    cmd package set-home-activity --user 0 $HOME_ACT </dev/null >/dev/null 2>&1
    case "$(home_now)" in
      $PKG/*) ;;
      *) give_back_home; step home fail "Android kept its own home screen"; stop_fail "Android kept its own home screen, so the TV was put back the way it was" ;;
    esac
    # Now that the new Orbit Home is Home, an earlier one hands over its look and goes. Its helper would otherwise
    # still hold the remote's keys and the phone's door.
    [ $old = 1 ] && has $OLD_PKG && carry_look
    if [ $old = 0 ] || retire $OLD_PKG $PKG; then step home ok; else step home ok "The earlier Orbit Home could not be removed"; fi
    say progress 60

    step helper start
    if helper_on; then step helper ok; else step helper fail "The remote helper did not turn on"; fi
    say progress 66

    step grants start
    grants
    # Opening Home quickly from the first press: Android compiles it in the background otherwise.
    cmd package compile -m speed -f $PKG </dev/null >/dev/null 2>&1
    step grants ok
    say progress 78
  else
    step home skip; step helper skip; step grants skip
  fi

  if [ "$live" = 1 ]; then
    step live start
    if ! install_apk "$D/orbit-live.apk" $LIVE $OLD_LIVE; then step live fail "Orbit Live TV did not install"
    elif retire $OLD_LIVE $LIVE; then step live ok
    else step live ok "The earlier Live TV could not be removed"; fi
  else
    step live skip
  fi
  say progress 88

  if [ "$home" = 1 ]; then
    step name start
    if [ -s "$D/name.txt" ]; then handover name.txt >/dev/null; step name ok; else step name skip; fi
    step pair start
    # Orbit Home opens its door to a phone from Android 13 on (HomeKeyService): before it, nothing there would answer.
    if [ "$sdk" -lt 33 ]; then step pair skip
    elif [ -s "$D/token.txt" ] && handover token.txt; then handover phone.txt >/dev/null; step pair ok
    else step pair fail "The phone could not be paired"; fi
    restart_home
  else
    step name skip; step pair skip
  fi
  # The token is a key to the TV's door, and the APKs are large: neither stays behind.
  rm -f "$D/token.txt" "$D/orbit-home.apk" "$D/orbit-live.apk"
  say progress 100
  say done ok
}

cmd_name() {
  has $PKG || stop_fail "Orbit Home is not on this TV"
  handover name.txt || stop_fail "The name could not be handed over"
  restart_home
  say done ok
}

# Apps off, or on again, on a TV that is already set up (the phone's "Apps on the TV"): under the same guards and on the
# same record as install, so Undo still puts all of it back.
cmd_apps() {
  need_room
  while IFS= read -r line; do [ -n "$line" ] && say undo "$line"; done < "$UNDO"
  ons=$(names "$D/on.txt" | grep -c .); offs=$(names "$D/off.txt" | grep -c .)
  total=$((ons + offs)); n=0

  step enable start
  failed=0; came=0
  for p in $(names "$D/on.txt"); do
    n=$((n + 1)); switch_on "$p" || failed=$((failed + 1))
    say progress $((95 * n / total))
  done
  if [ "$ons" = 0 ]; then step enable skip
  elif [ $failed -gt 0 ]; then step enable fail "$failed could not be switched on"
  else step enable ok "$came switched on"; fi

  step disable start
  failed=0
  for p in $(names "$D/off.txt"); do
    n=$((n + 1))
    if echo "$p" | grep -Eq "$LATE_RE"; then echo "skip $p: the TV's own home screen"
    else switch_off "$p" || failed=$((failed + 1)); fi
    say progress $((95 * n / total))
  done
  if [ "$offs" = 0 ]; then step disable skip
  elif [ $failed -gt 0 ]; then step disable ok "$failed could not be switched off"
  else step disable ok; fi

  rm -f "$D/off.txt" "$D/on.txt"
  say progress 100
  say done ok
}

# A newer Orbit on a TV that is set up: the two apps over the ones that are there, the permissions a new one asks for, and
# the helper on again if it was on. What was switched off, the home screen, the look, the phones and the record all stay.
cmd_update() {
  step check start
  has $PKG || { step check fail "Orbit Home is not on this TV"; stop_fail "Orbit Home is not on this TV"; }
  [ -s "$D/orbit-home.apk" ] || { step check fail "Orbit Home is missing"; stop_fail "Orbit Home was not sent to the TV"; }
  touch "$UNDO" 2>/dev/null
  case "$(setting secure enabled_accessibility_services)" in *"$PKG/"*) helped=1 ;; *) helped=0 ;; esac
  step check ok
  say progress 5

  step home start
  install_apk "$D/orbit-home.apk" $PKG || { step home fail "Orbit Home did not install"; stop_fail "Orbit Home did not install; the one on the TV stays"; }
  # The home screen that was replaced is gone from the screen. The new one comes up in its place, or the TV gets its own
  # one back. One the app store looks after was not replaced.
  if ! from_store $PKG; then case "$(home_now)" in $PKG/*) start_orbit_home || not_started ;; esac; fi
  step home ok
  say progress 50

  if [ $helped = 1 ]; then
    step helper start
    for perm in android.permission.WRITE_SECURE_SETTINGS android.permission.BLUETOOTH_CONNECT \
        android.permission.READ_TV_LISTINGS android.permission.ACCESS_FINE_LOCATION; do
      pm grant $PKG $perm </dev/null >/dev/null 2>&1 && echo "granted $perm"
    done
    if helper_on; then step helper ok; else step helper fail "The remote helper did not turn on"; fi
  else
    step helper skip
  fi
  say progress 70

  if has $LIVE && [ -s "$D/orbit-live.apk" ]; then
    step live start
    if install_apk "$D/orbit-live.apk" $LIVE; then step live ok; else step live fail "Orbit Live TV did not install"; fi
  else
    step live skip
  fi
  say progress 92
  rm -f "$D/orbit-home.apk" "$D/orbit-live.apk"
  say progress 100
  say done ok
}

# The TV's own home screen, the one the record names, is Home again, as give_back_home does it. Orbit Home stays
# installed, and its helper and everything else stay as they are.
switch_stock() {
  step switch start
  c=$(recorded home | head -n 1)
  if [ -z "$c" ]; then
    step switch fail "There is no record of the TV's own home screen"
    stop_fail "There is no record of the TV's own home screen, so Orbit Home stays Home"
  fi
  give_back_home
  case "$(home_now)" in
    "${c%%/*}"/*) step switch ok; say done ok ;;
    *) step switch fail "Android kept Orbit Home"; stop_fail "Android kept Orbit Home as the home screen" ;;
  esac
}

# Orbit Home is Home again, in install's order: it starts first, then the stock home packages the record names go off
# (recorded as before), then it is made Home, and Android is asked what Home is now.
switch_orbit() {
  step switch start
  has $PKG || { step switch fail "Orbit Home is not on this TV"; stop_fail "Orbit Home is not on this TV"; }
  late=$(recorded enable | grep -E "$LATE_RE")
  may_take_home switch
  start_orbit_home || { step switch fail "Orbit Home did not start"; stop_fail "Orbit Home did not start; the TV keeps its own home screen"; }
  home_off
  cmd package set-home-activity --user 0 $HOME_ACT </dev/null >/dev/null 2>&1
  case "$(home_now)" in
    $PKG/*) step switch ok; say done ok ;;
    *) give_back_home; step switch fail "Android kept its own home screen"; stop_fail "Android kept its own home screen, so the TV was put back the way it was" ;;
  esac
}

# A trial that cannot go on takes Orbit Home off again, when Orbit Setup put it there, and a record the trial began
# goes with it: the TV is as it was.
trial_takeback() {
  if grep -qxF "uninstall $PKG" "$UNDO" 2>/dev/null && has $PKG; then
    case "$(home_now)" in $PKG/*) echo "kept $PKG: it is the home screen" ;; *)
      out=$(pm uninstall $PKG </dev/null 2>&1 | tr -d '\r')
      case "$out" in *Success*) echo "removed $PKG" ;; *) echo "could not remove $PKG: $out" ;; esac ;;
    esac
  fi
  [ "$fresh" = 1 ] && ! has $PKG && rm -f "$UNDO"
}

# A look at Orbit Home before setting it up (phone/SPEC.md, "Trying Orbit before setting it up"). Orbit Home goes on as
# an ordinary app and starts with a time limit ($1 seconds, 60 to 3600; 900 when not given); at the end it opens the
# TV's own home screen and closes. Nothing is switched off, no helper, permission or setting is turned on, and the TV's
# own home screen stays Home: when installing a second home app would make Android ask which one to use, the one it
# had is made Home again, and if Android will not keep it Orbit Home goes again. The record gets only the TV's home
# screen and the install, so orbit-undo.sh takes Orbit Home away, and a setup afterwards keeps the record.
cmd_trial() {
  secs=$(echo "$1" | tr -dc '0-9')
  [ -n "$secs" ] || secs=900
  [ ${#secs} -gt 4 ] && secs=3600
  [ "$secs" -lt 60 ] && secs=60
  [ "$secs" -gt 3600 ] && secs=3600
  fresh=0; [ -s "$UNDO" ] || fresh=1
  [ -f "$UNDO" ] && while IFS= read -r line; do [ -n "$line" ] && say undo "$line"; done < "$UNDO"

  # Nothing is written before the checks pass, so a TV that is refused keeps no trace of the try.
  step check start
  sdk=$(getprop ro.build.version.sdk | tr -dc '0-9')
  if [ "${sdk:-0}" -lt 26 ]; then step check fail "Android 8 or later is needed"; stop_fail "This TV's Android is too old for Orbit OS"; fi
  [ -s "$D/orbit-home.apk" ] || { step check fail "Orbit Home is missing"; stop_fail "Orbit Home was not sent to the TV"; }
  now=$(home_now)
  old=0; old_orbit && old=1
  case "$old $now $(setting secure enabled_accessibility_services)" in
    *"$PKG/"*|1*"$OLD_PKG/"*) step check fail "Orbit OS is already set up on this TV"; stop_fail "Orbit OS is already set up on this TV" ;;
  esac
  if grep -Eq '^(enable|a11y|a11y_on|setting) ' "$UNDO" 2>/dev/null; then
    step check fail "Orbit Setup changed this TV before"
    stop_fail "Orbit Setup changed this TV before: finish setting it up, or use Undo first"
  fi
  if { [ $old = 1 ] && has $OLD_PKG; } || { has $PKG && ! grep -qxF "uninstall $PKG" "$UNDO"; }; then
    step check fail "Orbit Home is already on this TV"; stop_fail "Orbit Home is already on this TV"
  fi
  step check ok
  say progress 10

  step record start
  touch "$UNDO" || { step record fail "Orbit cannot write to $D"; stop_fail "Orbit cannot write to $D"; }
  case "$now" in
    ''|android/*|*/*ResolverActivity) ;;
    *) grep -q '^home ' "$UNDO" || remember "home $now" ;;
  esac
  step record ok
  say progress 15

  step install start
  if ! install_apk "$D/orbit-home.apk" $PKG; then
    trial_takeback
    step install fail "Orbit Home did not install"; stop_fail "Orbit Home did not install, so nothing on the TV changed"
  fi
  step install ok
  say progress 70

  # Android may now ask which home screen to use (two apps can be Home), or even take the new one.
  step keep start
  case "$now" in
    ''|android/*|*/*ResolverActivity) ;;
    *)
      if [ "$(home_now | cut -d/ -f1)" != "${now%%/*}" ]; then
        cmd package set-home-activity --user 0 "$now" </dev/null >/dev/null 2>&1
        echo "made $now Home again"
      fi
      if [ "$(home_now | cut -d/ -f1)" != "${now%%/*}" ]; then
        trial_takeback
        step keep fail "The TV would not keep its own home screen"
        stop_fail "The TV would not keep its own home screen next to Orbit Home, so Orbit Home was taken off again"
      fi ;;
  esac
  step keep ok
  say progress 80

  step open start
  am force-stop $PKG </dev/null
  out=$(am start -W -n $HOME_ACT --es $TRIAL_ID "$(date +%s)" --ei $TRIAL_SECONDS "$secs" </dev/null 2>&1 | tr -d '\r')
  case "$out" in *"Status: ok"*) ;; *) out="Error: $out" ;; esac
  case "$out" in *Error*)
    trial_takeback
    step open fail "Orbit Home did not open"; stop_fail "Orbit Home did not open, so it was taken off again" ;;
  esac
  step open ok
  # The APK is large: it does not stay behind.
  rm -f "$D/orbit-home.apk"
  say progress 100
  say done ok
}

case "$1" in
  install) cmd_install ;;
  name) cmd_name ;;
  apps) cmd_apps ;;
  update) cmd_update ;;
  switch)
    case "$2" in
      stock) switch_stock ;;
      orbit) switch_orbit ;;
      *) echo "usage: sh $0 switch stock|orbit" >&2; exit 2 ;;
    esac ;;
  trial) cmd_trial "$2" ;;
  *) echo "usage: sh $0 install|name|apps|update|switch stock|switch orbit|trial [seconds]" >&2; exit 2 ;;
esac
