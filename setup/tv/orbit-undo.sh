#!/system/bin/sh
# Puts back what orbit-setup.sh changed, from its record, /data/local/tmp/orbit/undo.txt (phone/SPEC.md, "Orbit
# Setup"). The phone sends its own copy of the record first when the TV has lost it. The TV's own home screen comes
# back first, so the TV is never left without one, and Google's setup app last of the apps that were switched off.
# Orbit Home goes only when another home screen answers. The record stays until everything on it is back: what could
# not go back can be tried again.
#
#   sh /data/local/tmp/orbit/orbit-undo.sh
#
# The record's lines:  enable <package>           switched off by setup: switch it on again
#                      home <component>           the home screen before setup
#                      a11y <list> / a11y_on <0|1> the accessibility settings before setup
#                      setting <secure|global> <key> <value>   a setting before setup (empty: it was not set)
#                      uninstall <package>        installed by setup: only Orbit's own apps are ever removed
#                      replaced <old> <new>       an earlier build of an Orbit app that setup removed once the new
#                                                 one was in its place: information only, never put back

D=${ORBIT_DIR:-/data/local/tmp/orbit}
UNDO=$D/undo.txt
PKG=dev.shiv.orbit.home
LIVE=dev.shiv.orbit.live
# Orbit's two apps under the ids they had before 11 Nov, from a record an earlier setup wrote.
OLD_PKG=com.gathin.tvhome
OLD_LIVE=com.gathin.livetv
LISTENER=$PKG/$OLD_PKG.GuardRevival
LATE_RE='^(com\.google\.android\.apps\.tv\.launcherx(\.overlay)?|com\.google\.android\.tungsten\.setupwraith|com\.google\.android\.apps\.tv\.dreamx)$'
# Google TV's home screen, and Google's setup app, which answers Home too while the home screen is off, and then leaves
# the TV black or starting over and over (orbit-setup.sh).
GTV=com.google.android.apps.tv.launcherx
WRAITH=com.google.android.tungsten.setupwraith

say() { echo "@orbit $*"; }
step() { say step "$@"; }
field() { sed -n "s/^$1 //p" "$UNDO" | tr -d '\r'; }
noted() { grep -qxF "$*" "$UNDO"; }
has() { pm list packages "$1" </dev/null 2>/dev/null | tr -d '\r' | grep -qx "package:$1"; }
home_now() {
  cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME </dev/null 2>/dev/null |
    tr -d '\r' | tail -n 1
}
# Whether $1 is a home screen somebody can use, as in orbit-setup.sh. com.gathin.tvhome is CleanYourTV's launcher, but for
# a record that says setup had put it there: an earlier Orbit Home.
is_real() {
  case "$1" in
    $PKG/*|android/*|$WRAITH/*|*/*FallbackHome*|*[Ff]actory*) return 1 ;;
    com.android.provision/*|com.android.settings/*|com.android.tv.settings/*) return 1 ;;
    $OLD_PKG/*) ! noted "uninstall $OLD_PKG" ;;
    */*) return 0 ;;
    *) return 1 ;;
  esac
}
real_home() { is_real "$(home_now)"; }
make_home() { cmd package set-home-activity --user 0 "$1" </dev/null >/dev/null 2>&1; }
switch_on() {
  case "$1" in ''|android|*[!A-Za-z0-9_.]*) return 1 ;; esac
  pm enable --user 0 "$1" </dev/null >/dev/null 2>&1 && echo "on $1"
}
# What is off, for the user setup switched it off for: another profile on the TV has a list of its own.
all_off() { pm list packages -d --user 0 </dev/null 2>/dev/null | tr -d '\r'; }
# Android's own list of the home screens that are on, one component a line.
homes() {
  cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.HOME </dev/null 2>/dev/null |
    tr -d '\r' | grep -oE '[A-Za-z0-9_.]+/[A-Za-z0-9_.$]+'
}

[ -s "$UNDO" ] || { say done fail "There is no record of what Orbit Setup changed on this TV"; exit 1; }

# Google's setup app is on again and the home screen is not: this TV's firmware did that. The next setup has to know
# (orbit-setup.sh, comes_back).
off=$(all_off)
if noted "enable $WRAITH" && has $WRAITH && echo "$off" | grep -qx "package:$GTV" && ! echo "$off" | grep -qx "package:$WRAITH"; then
  getprop ro.build.fingerprint </dev/null 2>/dev/null | tr -d '\r' > "$D/comes-back.txt"
fi

step home start
c=$(field home | head -n 1)
# Setup did not put Orbit Home on this TV: it was there before, and stays. It was Home as well when the record names no
# other home screen, and then it stays that too.
stays=1; noted "uninstall $PKG" && stays=0
was_home=0; [ $stays = 1 ] && [ -z "$c" ] && was_home=1
# The app that was Home comes on whether it has a line of its own or not.
for p in $({ echo "${c%%/*}"; field enable | grep -E "$LATE_RE"; } | grep -vxF $WRAITH | sort -u); do switch_on "$p"; done
[ -n "$c" ] && make_home "$c"
if [ $was_home = 0 ] && ! real_home; then
  # The one on the record is gone, or there is none: another home screen that is on, else the one Google TV comes with.
  for h in $(homes); do if is_real "$h"; then c=$h; make_home "$h"; real_home && break; fi; done
  real_home || { has $GTV && switch_on $GTV; }
fi
back=1
if real_home; then
  am start -a android.intent.action.MAIN -c android.intent.category.HOME </dev/null >/dev/null 2>&1
  step home ok
elif [ $was_home = 1 ]; then step home ok
else
  back=0
  case "$(home_now)" in
    $PKG/*|$OLD_PKG/*) step home fail "Orbit Home is still the home screen" ;;
    *) step home fail "The TV's own home screen did not come back" ;;
  esac
fi
say progress 30

step enable start
n=0
for p in $(field enable | grep -vxF $WRAITH); do switch_on "$p" && n=$((n + 1)); done
# Google's setup app last, and only beside a home screen: it would take the place of none, and of a weaker one.
if [ $back = 1 ] && noted "enable $WRAITH" && switch_on $WRAITH; then
  n=$((n + 1))
  [ -n "$c" ] && make_home "$c"
  case "$(home_now)" in $WRAITH/*) pm disable-user --user 0 $WRAITH </dev/null >/dev/null 2>&1; echo "off $WRAITH: it took Home" ;; esac
fi
off=$(all_off)
failed=0
for p in $(field enable); do if echo "$off" | grep -qx "package:$p"; then failed=$((failed + 1)); echo "still off: $p"; fi; done
if [ $failed = 0 ]; then step enable ok "$n switched on"; else back=0; step enable fail "$failed could not be switched on"; fi
say progress 60

step helper start
if grep -q '^a11y ' "$UNDO"; then
  # Only Orbit's part goes back. What else is on the list by now is the person's own doing, and may be what they need to
  # use the TV: it stays. Of the list from before setup come back only the entries setup itself took off or renewed.
  ours="^($PKG|$OLD_PKG)/"
  was=$(field a11y | head -n 1)
  now=$(settings get secure enabled_accessibility_services </dev/null 2>/dev/null | tr -d '\r'); [ "$now" = null ] && now=
  list=$({ echo "$now" | tr ':' '\n' | grep -vE "$ours"; echo "$was" | tr ':' '\n' | grep -E "$ours"; } | grep . | tr '\n' ':')
  list=${list%:}
  settings put secure enabled_accessibility_services "$list" </dev/null
  a=$(field a11y_on | head -n 1)
  [ -n "$list" ] && [ "$list" != "$was" ] && a=1
  [ -n "$a" ] && settings put secure accessibility_enabled "$a" </dev/null
fi
field setting | while read -r ns key value; do
  case "$ns" in secure|global|system) ;; *) continue ;; esac
  if [ -n "$value" ]; then settings put "$ns" "$key" "$value" </dev/null; else settings delete "$ns" "$key" </dev/null >/dev/null 2>&1; fi
done
step helper ok
say progress 75

step apps start
there=0
for p in $(field uninstall); do
  case "$p" in
    # The TV would be left with no home screen at all.
    $PKG|$OLD_PKG) real_home || { echo "kept $p: it is still the home screen"; continue; } ;;
    $LIVE|$OLD_LIVE) ;;
    *) echo "kept $p: only Orbit's own apps are removed"; continue ;;
  esac
  pm uninstall "$p" </dev/null >/dev/null 2>&1 && echo "removed $p"
  has "$p" && there=1
done
if [ $there = 0 ]; then step apps ok; else back=0; step apps fail "Orbit's apps are still on the TV"; fi
[ $back = 1 ] || { say done fail; exit 1; }

# An Orbit Home that was there before setup, from the TV's app store: what setup gave it goes again (gave.txt), and it
# goes on as it was set up on the TV itself.
if [ $stays = 1 ] && has $PKG; then
  if [ -s "$D/gave.txt" ]; then
    while read -r what; do
      case "$what" in
        listener) cmd notification disallow_listener $LISTENER </dev/null >/dev/null 2>&1 ;;
        android.permission.*) pm revoke $PKG "$what" </dev/null >/dev/null 2>&1 ;;
      esac
      echo "took back $what"
    done < "$D/gave.txt"
  fi
  am broadcast -a com.gathin.tvhome.GUARD -n $PKG/$OLD_PKG.GuardConfig --ez phone_left true </dev/null >/dev/null 2>&1
fi
rm -f "$D/gave.txt"
mv "$UNDO" "$D/undo-done.txt" 2>/dev/null
say progress 100
say done ok
