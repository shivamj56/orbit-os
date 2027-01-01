# Orbit — the phone remote for the Family room TV

Two halves that meet at one contract:

- `phone/ui/` — the whole interface: React + TypeScript + Tailwind + Framer Motion + GSAP, built by Vite with
  vite-plugin-singlefile into ONE self-contained file, `phone/ui/dist/index.html` (scripts, styles, fonts inlined).
  It never talks to the network itself. Everything goes through `window.orbit` (below). Opened in a desktop
  browser it uses a built-in mock TV, so the design can be tried without a phone or a TV.
- `phone/app/` — Flutter (Android and iPhone), package and bundle id `dev.shiv.orbit`, label "Orbit". A full-screen WebView shows
  `assets/ui/index.html` (a copy of `phone/ui/dist/index.html`, made by `phone/app/tool/sync_ui.sh`). Flutter does
  what a page cannot: find the TV, pair, keep the token, talk HTTP and UDP to the TV, haptics, the phone's own volume
  keys, keep the screen awake.

## The bridge (JS <-> Flutter)

Flutter registers a JavaScriptChannel named `OrbitNative`. The page sends strings of JSON:

    OrbitNative.postMessage('{"id":12,"op":"key","args":{"key":"up"}}')

`id` is a positive integer chosen by the page; `"id":0` means "no reply wanted" (used for pointer moves).
Flutter answers each request with a non-zero id by running:

    window.orbitReceive({"id":12,"ok":true,"data":{...}})
    window.orbitReceive({"id":12,"ok":false,"error":"That is not the code on the TV. 4 tries left.","status":403})

and pushes events (no id) the same way:

    window.orbitReceive({"event":"status","data":{...}})
    window.orbitReceive({"event":"tvstate","data":{...}})
    window.orbitReceive({"event":"volumeKey","data":{"dir":"up"}})
    window.orbitReceive({"event":"lifecycle","data":{"state":"resumed"|"paused"}})

The page defines `window.orbitReceive` before it sends anything, then sends `{"id":1,"op":"hello"}`; Flutter must
queue events until the first `hello` arrives (the page may load after Flutter is ready).

### status event / `hello` and `status` replies

    {"state":"searching"|"found"|"needsPairing"|"pairing"|"connected"|"offline",
     "tv":{"name":"Family room","address":"192.168.1.7","port":8090,"udp":8091} | null,
     "found":[{"name":"Family room","address":"192.168.1.7","port":8090}],   // during searching/found
     "via":"wifi",                                                          // "cloud" later
     "error": "text for the person" | null}

Flutter sends a fresh status event whenever any of it changes.

### ops (page -> Flutter)

| op | args | what Flutter does | reply data |
|---|---|---|---|
| hello | – | flush queued events, start finding the TV if none is saved | status |
| status | – | – | status |
| discover | – | NSD `_orbit._tcp` + scan of the phone's own /24 for port 8090 (GET `/api/state` answers 401 JSON with `"ok":false` on a TV) | `{"found":[...]}` |
| connect | `{"address":"192.168.1.7","port":8090}` | choose this TV (saved); if a token is saved, check it with GET /api/state | status |
| manualAddress | `{"address":"192.168.1.7"}` | like connect, for a typed address | status |
| askCode | – | POST /api/askcode `{}` (the TV shows a 6-digit code in its Island) | `{}` |
| pair | `{"code":"123456"}` | POST /api/pair → keep `token` in secure storage, state → connected | status |
| forget | – | drop the token and the saved TV, state → searching | status |
| state | – | GET /api/state | the TV's state JSON (below) |
| apps | – | GET /api/apps | the TV's answer, unchanged |
| icon | `{"pkg":"com.netflix.ninja"}` | GET /api/icon?pkg=… (cache in memory and on disk) | `{"src":"data:image/png;base64,…"}` |
| key | `{"key":"up"}` | POST /api/key | `{}` |
| media | `{"action":"play_pause"}` | POST /api/media | `{}` |
| volume | `{"level":12}` | POST /api/volume | `{"volume":12,"max":100}` |
| volumeStep | `{"dir":"up"\|"down"}` | POST /api/key `{"key":"volup"\|"voldown"}` | `{}` |
| type | `{"text":"…","submit":false}` | POST /api/type | the TV's answer |
| open | `{"url":"https://…"}` | POST /api/open; for a TV of another make, "Sharing to the TV" below | the TV's answer; `{"ok":true,"youTube":bool,"youTubeWaits":bool}` from another make |
| launch | `{"pkg":"…"}` | POST /api/launch | the TV's answer |
| sleep | – | POST /api/sleep | `{}` |
| pointer | `{"type":"move","dx":3.5,"dy":-1.2}` (id 0) | one UDP datagram (below), nothing else | – |
| pointer | `{"type":"scroll","dx":0,"dy":-8}` (id 0) | one UDP datagram | – |
| pointer | `{"type":"click"}` / `{"type":"longpress"}` / `{"type":"hide"}` | POST /api/pointer `{"action":…}` | the TV's answer |
| haptic | `{"kind":"tick"\|"light"\|"medium"\|"heavy"\|"success"\|"error"}` | HapticFeedback (selectionClick / light / medium / heavy; success = medium, error = heavy twice) | – (id 0 allowed) |
| keepAwake | `{"on":true}` | wakelock while the app is in front | `{}` |
| settings | `{"volumeKeys":true}` | the phone's volume keys turn the TV up/down (default true; nothing on an iPhone) | `{}` |
| askReview | – | Google Play's own review sheet, at most once in the app's life ("Asking for a review" below); refused in demo mode | `{"asked":bool}` |
| phone | – | one of the phone's own ops (it answers in demo mode too) | `{"platform":"android"\|"ios","volumeKeys":bool,"signIn":["google"]\|["apple","google"]}`: what this phone offers; an older app does not know the op (the page then assumes Android's answer). From 1.7.0 also `"quick"` ("The remote outside the app") and `"voice"` ("Speaking to the TV"), and `"liveTv"`: the app carries Orbit Live TV to put on a TV (false on an iPhone, "Orbit on iPhone") |

What came with Orbit 1.7.0 is in the sections at the end: `search`, `inputs`, `input`, `screen`, `message`, `timer`,
`care`, `look`, `wallpaper`, `pickPhoto`, `kids`, `cricket`, `listen`, `stopListening`, `quickAdd`.

HTTP errors come back as `ok:false` with the TV's `error` text and `status`. A 401 means the token is no longer
known: drop it and go to `needsPairing`. A network failure → `offline` (retry every 3 s while the app is in front).
While offline with a token, a discovery run every 15 s also looks for the TV at another address (a router can give
the TV a new one after a restart): each TV found elsewhere is asked GET /api/state with the token, and the one that
accepts it (only the TV that gave the token does) becomes the saved TV's new address, keeping its name and token.

## The TV's door (HTTP, port 8090, home Wi-Fi only)

Plain HTTP/1.1, one request per connection. Every request: `Host: <tv address>:8090` (the http package does it),
JSON bodies with `Content-Type: application/json`, and after pairing `x-portal-token: <32 hex>`. Never send an
`Origin` header (the TV refuses a mismatched one).

- POST /api/askcode `{}` → `{"ok":true}`: a code is on the TV, for 3 minutes; asked again meanwhile, the same one comes up
  again (at most every 20 s). 409 "The TV is asleep" while the screen is off. 429 "Too many wrong tries…" for a phone that lets
  one code after the other go by (the third in a row waits a minute, then five, then fifteen), and for every phone after ten
  wrong guesses within an hour (`PhonePortal.Codes`)
- POST /api/pair `{"code":"123456"}` → `{"ok":true,"token":"<32 hex>"}` | 403 wrong (n tries left; they count on from one code
  to the next) | 409 no code | 429
- POST /api/unpair `{}` with the token → `{"ok":true}`: the TV forgets this phone and no other; the same answer when it did not
  know the token. Over the home Wi-Fi only
- GET /api/state without a known token → 401 `{"ok":false,"error":"…","tv":"Family room"}` (the name from the TV build
  of 10 Nov 11:00 on; older builds leave `tv` out); with one →
  `{"ok":true,"tv":"Family room","app":"YouTube","pkg":"com.google.android.youtube.tv",
  "title":"…","artist":"…","playing":true,"position":12345,"duration":600000,"player":"YouTube","volume":12,
  "max":100,"muted":false,"udp":8091,"pointer":true}`
- GET /api/apps → a bare JSON array, sorted by label: `[{"pkg":"com.netflix.ninja","label":"Netflix"}, …]`
- GET /api/icon?pkg=… → image/png, the app's TV banner (or its icon), fitted into 320 x 180 (token in the header,
  or `&t=<token>`)
- POST /api/key `{"key":k}` with k one of: `back home up down left right ok recents settings mute volup voldown`
- POST /api/media `{"action":"play_pause"|"next"|"previous"|"forward"|"rewind"}`
- POST /api/volume `{"level":n}`
- POST /api/type `{"text":"…","submit":bool}` — into the box with the cursor, else the first box on the screen. With no
  box, Home opens its own search with the words, and YouTube and Prime Video (which draw their own letters) open their
  results: `{"ok":true,"opened":"search"|"YouTube"|"Prime Video"}`
- POST /api/open `{"url":"https://…"}`
- POST /api/launch `{"pkg":"…"}`
- POST /api/sleep
- POST /api/pointer `{"action":"click"|"longpress"|"hide"}`

From Orbit Home 3.6 on the state also says what this build can do beyond all that, `"can":["message","timer","inputs",
"care","look","kids","cricket"]`, the minutes left of a sleep timer, `"sleepIn":0`, and, while Kids' time is on,
`"kids":{"left":23|null,"over":"session"|"daily"|"night"|null}`. An older build sends none of them, and the page then
offers none of it. "inputs" is left out when the TV lists none.

Each has a route of its own (`PhoneDesk.java`), POST with a JSON object, over the Wi-Fi and from anywhere alike: `{}`
asks how things stand, anything else is done first, and the answer is always how things stand now.

- /api/message `{"text":"…","from":"…"}` → `{"shown":"now"|"wake"|"quiet"}`
- /api/timer `{"minutes":30}` (0: none) → `{"minutes":30}`
- /api/inputs `{"id":"…"}` → `{"inputs":[{"id","label","port":null,"connected"}]}`
- /api/care `{"clear":true}` → `{"memory":{"free","total","low"},"storage":{"free","total"},"open":[{"pkg","label"}],
  "clearing":bool,"up":<minutes>}` (sizes in MB)
- /api/look `{"layout","dim","wallpaper":bool,"name","thumb":true}` → `{"layout","layouts":[…],
  "wallpaper":{"there","on","dim","thumb"},"name"}`
- /api/wallpaper `{"id","part","of","data"}` → `{"got":n}`: on the Wi-Fi only (403 from anywhere)
- /api/kids and /api/cricket: "Kids' time" and "Cricket score" below

## From anywhere: Firebase (project `orbit-family-room`, made 10 Nov)

Why: on the first family-room setup the phone could not reach the TV over the home Wi-Fi at all (not even Chrome at
the TV's address on port 8090), so the remote needed a way that works from anywhere: "sign in with the TV's Google
account → control from anywhere". The phone and the TV become the SAME Firebase user (that Google account), and talk
through the Realtime Database. Values: `phone/firebase/config.json`; rules:
`phone/firebase/database.rules.json` (published, tested with REST 10 Nov 12:20).

Database (`databaseURL` in config.json, Singapore). Everything lives under `/orbit/{uid}` (uid = that Google account's
Firebase uid, the same on phone and TV); only that user can read or write it.

| path | written by | what |
|---|---|---|
| `/orbit/{uid}/tv/name` | TV | the TV's name, "Family room" |
| `/orbit/{uid}/tv/online` | TV | `{".sv":"timestamp"}` every 60 s while the TV is awake (every 15 s while watched) |
| `/orbit/{uid}/tv/state` | TV | the same object as GET /api/state (without `ok`), every 2 s while watched, and right after each command |
| `/orbit/{uid}/watch` | phone | `{".sv":"timestamp"}` every 10 s while Orbit is in front and using the cloud; the TV counts itself watched for 25 s after each change it sees |
| `/orbit/{uid}/cmd/{pushId}` | phone | `{"path":"/api/key","body":{"key":"up"},"at":{".sv":"timestamp"}}` — any POST route of the door, plus `/api/state`, `/api/apps`, `/api/icon` (`body` `{"pkg":…}`) and `/api/pointer` with `{"action":"move"\|"scroll","dx":…,"dy":…}` (max 10 a second over the cloud) |
| `/orbit/{uid}/res/{pushId}` | TV | `{"status":200,"body":<the door's JSON answer>}`; `/api/icon` answers `{"png":"<base64>"}`; the phone reads it once and deletes it |
| `/orbit/{uid}/tv/unlink` | phone | `true` → the TV signs out and goes back to showing a link code; the TV deletes the key |

The database keeps neither a null nor an empty list. The phone puts both back into the answers whose page counts on them
(Kids' time, the cricket score, the TV's care, the apps; `CloudTv.unwrapAnswer`). The other way, an empty list goes out with the one
entry that every Orbit Home leaves out of it: `{"teams":[""]}` for no team, `{"apps":["dev.shiv.orbit.home"]}` for no locked app.

The TV acts only on commands that arrive while its stream is open (a command already waiting when it connects is stale:
it is deleted unanswered), in pushId order, and deletes each command after answering it. A command gets no answer if
the TV is asleep: the phone gives up after 8 s ("The TV is not answering").

Linking (once). The TV, not linked yet, signs in ANONYMOUSLY (REST), writes `/link/{8 digits}` =
`{"tv":"<anon uid>","at":{".sv":"timestamp"}}` and shows "Orbit link code 1234 5678" in its Island for 10 minutes
(again, with a new code, the next time Home comes back while unlinked, at most every 10 minutes). The phone, signed in
with Google, writes the Google ID token it signed in with (audience = the web client ID) to `/link/{code}/token`
(the rules let only a Google-signed-in user write it, once, and only while the code exists; a wrong code → permission
denied → "That code is not on the TV"). The TV reads the token, deletes `/link/{code}` while still anonymous, signs in
with it (identitytoolkit `accounts:signInWithIdp`, `providerId=google.com`) — from then on it IS that Google user — and
writes `/orbit/{uid}/tv/name` and `online`, which is how the phone sees the link worked (wait up to 25 s).

Bridge ops added for this (page → Flutter):

| op | args | does | reply |
|---|---|---|---|
| account | – | – | `{"available":bool,"signedIn":bool,"provider":"google"\|"apple"\|null,"email":str\|null,"tvLinked":bool,"tvOnline":bool,"tvName":str\|null}`; `available` is false once Firebase is known not to have started (nothing about accounts can work then) |
| signIn | `{"with":"google"\|"apple"}` (default google) | Google sign-in (Credential Manager, serverClientId = webClientId) → FirebaseAuth; `apple`: Sign in with Apple (an iPhone only, else 400; "Sign in with Apple" below) | account |
| signOut | – | FirebaseAuth + Google sign out | account |
| linkTv | `{"code":"12345678"}` | writes the token, waits ≤ 25 s for `tv/online` | account (`tvLinked:true`) or ok:false "That code is not on the TV." / "The TV did not answer. Is it on?" |
| unlinkTv | – | writes `tv/unlink` | account |

Event `account` (same shape) whenever it changes. Transport choice: the home Wi-Fi door when it answers (faster);
otherwise, signed in and the TV online in the cloud (`tv/online` within 3 minutes) → `status.state = "connected"`,
`status.via = "cloud"`, `status.tv = {"name":…, "address":"cloud", "port":0, "udp":null}`. Over the cloud: `tvstate`
events come from `/orbit/{uid}/tv/state`; pointer moves are batched to ≤ 10 a second; haptics stay local.
The cloud stands in only for the TV that is chosen: the name it tells has to be the chosen TV's (both sides know no more of
each other), or, without one, the phone knows no other Orbit TV.

### Sign in with Apple (Orbit on iPhone)

App Store Guideline 4.8: an app that offers Google sign-in offers Sign in with Apple too, as an equal choice. On an
iPhone the page shows "Continue with Apple" first, then "Continue with Google" (the `phone` op's `signIn` order). An
Apple account is a Firebase user with the `apple.com` provider; everything under `/orbit/{uid}` works the same.

- Signing in: Dart makes a nonce (32 random bytes, base64url); the phone (ios/Runner/NativeChannel.swift,
  `appleSignIn`) gives Apple its SHA-256 and shows Apple's sheet; Firebase signs in with Apple's identity token and the
  nonce. Apple tells the name only the first time: it becomes the account's display name, so the TV's token carries it
  for the greeting. Apple has no quiet sign-in: each later need (linking a TV, deleting the account) shows the sheet.
- Linking a TV: the phone writes `apple.com|<nonce>|<identity token>` to `/link/{code}/token` (the token from signing
  in while it has 5 minutes left and no TV has had it, else a new one from Apple's sheet; it lasts 10 minutes). The
  rules let an Apple-signed-in user write only that form, and a Google-signed-in user only a Google ID token. The TV
  (OrbitCloud.java) signs in with `providerId=apple.com` and the nonce (`accounts:signInWithIdp`), and is that account
  from then on. A TV from before 14 Nov cannot read the Apple form: it needs the Orbit Home that Orbit 1.5 carries.
- Backups in Google Drive: an Apple account's backups go to the Google account this phone uses with Orbit (Google's own
  sheet asks the first time; `backupList`'s `email` names it). Drive is a service of its own; it is not the account.
- Deleting: Apple's sheet once more gives a fresh authorization code and identity token; Firebase asks Apple to revoke
  Sign in with Apple for Orbit with the code (Apple's rule for deleted accounts; it needs the Apple provider's "OAuth
  code flow" key in Firebase), the token is the recent sign-in if Firebase wants one, then the user goes as with Google.
  Without that key the revoke fails quietly and the account still goes.
- Firebase: the iOS app `dev.shiv.orbit` registered in project `orbit-family-room` (its GoogleService-Info.plist stays
  out of git; `phone/app/tool/ios_firebase.sh`), and Authentication › Sign-in method › Apple switched on.

## Help mode (10 Nov): see the TV's screen from the phone and press its buttons

Why: when a family member at home calls because the TV is doing something they don't understand, the person helping
from far away needs to see it. Help mode shows the helper the TV's screen (menus, apps, settings; a playing video shows grey or black, the TV cannot capture its video
layer and DRM apps blank themselves) and lets them press buttons or tap the spot on the picture to click there.

TV routes (door and cloud alike):

- POST /api/help `{"on":true}` → `{"ok":true,"on":true}`; `{"on":false}` → `{"ok":true,"on":false}`. While on, the TV
  takes a picture of its screen about twice a second and sends one only when it changed (at least one every 5 s):
  - over the cloud: PUT `/orbit/{uid}/screen` = `{"at":<server ms>,"seq":n,"w":640,"h":360,"jpg":"<base64 JPEG>"}`
    (about 20 to 40 KB each);
  - over the Wi-Fi door: GET /api/screen → `image/jpeg` of the newest picture (404 while help is off), header
    `x-screen-seq: n`.
  Help ends by itself 30 s after the phone stops watching (the `watch` heartbeat, or no /api/screen read for 30 s on
  the Wi-Fi), after 30 minutes, or when the TV goes to standby; the TV then deletes `/orbit/{uid}/screen`. While it is
  on, the TV shows a small note at the top of its screen: "● Shiv can see this screen" (the linked account's first
  name; "Orbit" when it has none), so nobody at home is watched without knowing.
- POST /api/pointer `{"action":"tap","x":640,"y":360}` → the ring jumps to (x, y) in TV pixels of 1280 x 720 and clicks
  there (the same click as `{"action":"click"}`). x, y outside the screen are clamped.

Bridge ops (page → Flutter):

| op | args | does | reply |
|---|---|---|---|
| help | `{"on":bool}` | cloud: cmd /api/help, then (on) listen to `/orbit/{uid}/screen` and push each change as a `screen` event, (off) stop listening. Wi-Fi: POST /api/help, then GET /api/screen every 700 ms while on and push it as a `screen` event when `x-screen-seq` changed | the TV's answer |
| tapAt | `{"x":640,"y":360}` | POST /api/pointer `{"action":"tap","x":…,"y":…}` | the TV's answer |

Event `screen`: `{"jpg":"<base64 JPEG>","w":640,"h":360,"seq":n,"at":ms}`. Flutter turns help off by itself when the
app goes to the background (lifecycle paused) and on again when it comes back with the Help page still open (the page
sends `help` again on `lifecycle: resumed`).

Details the phone keeps (app 1.2.0, 10 Nov):
- `at` is in the phone's own clock (ms since 1970), so the page can say "Updated 3s ago". Over the cloud, the picture
  already at `/orbit/{uid}/screen` when the phone starts listening keeps the TV's time (server ms turned into the
  phone's clock with `.info/serverTimeOffset`), and is not passed on at all when it is 30 s old or more (left over from
  an earlier help); every picture the TV writes after that gets the time it arrived, so a TV clock that is off never
  hides a fresh picture. Over the Wi-Fi door `at` is when the picture arrived, and `w` and `h` come from the JPEG's own
  header.
- The `help` switches go to the TV one at a time, in order (an "off" sent on the way to the background reaches the TV
  before the next "on"). `help` with `"on":true` while the app is in the background answers 409. A page that loads
  again turns help off. If the way to the TV changes while help is on (the Wi-Fi door starts answering, or stops), the
  phone asks for help again the new way and watches the pictures there.
- While help is on over the cloud, the `watch` heartbeat keeps going even if the cloud stops carrying the TV for a moment.
- `tapAt`: the phone rounds x and y and keeps them within 0..1279 and 0..719 too.
- The page asks for help the moment Help is pressed (the first picture is often there by the time its page has come
  in), turns it off when the page goes or the TV is out of reach, and after 10 s without a picture says "The TV did not
  send its screen. Is it on?" with Try again (which sends `help` on again).

## Found on the real TV (MiTV-AXFU0, Android 14), 10 Nov

- The TV registers `_orbit._tcp` ("Family room", port 8090, TXT `v=1`, `udp=8091`): its own log says
  "MdnsAdvertiser Adding service", yet a Mac on the same Wi-Fi never sees it (Google's own `_androidtvremote2._tcp`
  from the same TV it does see). So the /24 scan is not optional: it is how the app finds this TV today.
- The TV has neither `android.hardware.touchscreen` nor `faketouch`, and Android then drops an accessibility service's
  taps without a word. A pointer click therefore: on Home, goes straight to Home's own hit test (the row turns to the
  card under the ring, the middle card opens); in other apps, clicks the clickable view under the ring, or focuses the
  focusable one and presses OK; with nothing under the ring, presses OK on whatever has the focus. Scroll: the list
  under the ring, else the remote's arrows. Long press is a long click on a view that takes one, else nothing.
- Arrows, OK, Back and Home from the phone are Android's global D-pad actions (Android 13+). They skip the TV helper's
  own key filter, so the TV routes them to its recent apps row first when that is open, and Home from the phone gets the
  same way back into the app's card as the remote's Home.

## Pointer datagrams (UDP, port from state `udp`, default 8091)

ASCII, one line, fields separated by single spaces:

    o1 <token> <seq> m <dx> <dy>      move the cursor (dx, dy in TV pixels at 1280x720, floats, may be negative)
    o1 <token> <seq> s <dx> <dy>      scroll (same units)

`seq` is an integer that goes up by one per datagram from each phone (start anywhere, wrap at 2^31). The TV drops a
datagram whose seq is not newer than the last one it took. Fire and forget; at most 60 a second (the page already
throttles to the screen's frames).

## Orbit Setup (11 Nov): put Orbit OS on a TV from the phone, no computer

The design is the canvas "Orbit Setup" (phone row: Welcome, Find, Developer mode, Allow, Questions, Plan, Installing,
Your name and account, Ready). The page drives the flow and decides what to change; Flutter finds TVs, opens the TV's
own debugging connection (ADB over Wi-Fi, port 5555) and moves files. Everything that changes the TV is ONE script,
`setup/tv/orbit-setup.sh`, run by the TV's own shell, so the phone, a computer and later a TV app all do the same thing.

### Ops (page -> Flutter)

| op | args | what Flutter does | reply data |
|---|---|---|---|
| setupScan | `{"seconds":4}` | NSD browse `_androidtvremote2._tcp`, `_googlecast._tcp` and `_orbit._tcp` together for that long, merged by address. Name: TXT `fn`, else the service name; model: TXT `md` when given; a Google Cast device without a screen (TXT `ca`, lowest bit clear) is left out. Beside it, the search for other makes ("Every TV"): an address it knows as one Orbit OS cannot go on is in `others`, never in `tvs` | `{"tvs":[{"name":"Family room","address":"192.168.1.7","model":"MiTV-AXFU0","orbit":true,"android":true}],"others":[{"name":"LG OLED","address":"192.168.1.30","port":3001,"kind":"lg","model":"OLED55C3PSA"}]}` (`model` may be null; `orbit` = it answered `_orbit._tcp`; `android` = something only an Android TV advertises was seen, not a Google Cast advert alone; `others` are `found` entries, for `connect`, with `software` and `inches` when the TV says them) |
| setupMake | `{"address":"…"}` | which make answers at a chosen or typed address, when Orbit OS cannot go on it | `{"other":{…a `found` entry…}}`, or `{"other":null}` for an Android TV or when nothing there says |
| setupProbe | `{"address":"…","port":5555}` | TCP connect, 1.5 s timeout, closed at once | `{"open":true}` |
| setupConnect | `{"address":"…","port":5555}` | open ADB (classic TCP protocol, RSA auth with the app's own 2048-bit key, made once and kept in app storage). When the TV must show "Allow USB debugging?", push event `setupAuth` `{"state":"waiting"}`; give up after 90 s. Then read `getprop` | `{"model":"MiTV-AXFU0","manufacturer":"Xiaomi","brand":"Xiaomi","device":"arctictale","sdk":34,"release":"14"}`; errors `ok:false` with `reason` `"unreachable"` / `"refused"` (the TV said Cancel) / `"timeout"` / `"tls"` (only Wireless debugging, not supported yet) |
| setupShell | `{"cmd":"pm list packages","timeoutMs":20000}` | one shell command on the open connection | `{"out":"…"}` (stdout and stderr, at most 512 KB) |
| setupPush | `{"asset":"orbit-home.apk","to":"/data/local/tmp/orbit/orbit-home.apk"}` or `{"text":"…","to":"…"}` | ADB sync push, mode 0644. `asset` is one of the bundled files below | `{"bytes":3506975}` |
| setupRun | `{"cmd":"sh /data/local/tmp/orbit/orbit-setup.sh install"}` | shell with streaming output: every output line goes out as event `setupLine` `{"line":"…"}` as it arrives; the command is run as `<cmd>; echo @orbit-exit $?` | `{"exit":0}` |
| setupClose | – | close the ADB connection | `{}` |
| setupRecord | save `{"key":"<tv address>","record":{…}}`, load `{"key":"…"}` | app storage, one JSON record per TV | `{"record":{…}}` or `{"record":null}` |
| setupAdopt | `{"address":"192.168.1.7","port":8090,"token":"<the 32 hex of token.txt>","name":"Family room"}` | after the script's `pair` step: save this TV and token exactly as a finished `pair` would (secure storage), state → connected (check with GET /api/state; retry for 30 s while Orbit Home starts) | status |

Bundled files (Flutter assets under `assets/setup/`, copied by `phone/app/tool/sync_setup.sh` before a build):
`orbit-home.apk` (launcher/app release), `orbit-live.apk` (launcher/livetv release; Android only), `orbit-setup.sh` and
`orbit-undo.sh` (from `setup/tv/`; in the app since 1.7.0 as `orbit-setup.sh.gzip` and `orbit-undo.sh.gzip`, unpacked on
their way to the TV, because App Store Connect turns away an iPhone app with a plain script in it). The phone app's own
APK grows by about 5 MB.

### The script (`setup/tv/orbit-setup.sh`)

The page pushes into `/data/local/tmp/orbit/`: both APKs, the script, and

- `plan.txt`: one `key=value` per line: `home=1` (install Orbit Home and make it Home), `live=1` (install Orbit Live
  TV), `stock=<package of the TV's own launcher, read before anything changes>`
- `disable.txt`: the packages to switch off, one per line
- `name.txt`: the name for the greeting (UTF-8, may be empty)
- `token.txt`: 32 hex characters made by the phone; the TV's door takes it as an already paired phone, so no code is
  typed during setup. `phone.txt`: the phone's name for the TV's list of phones.

Then `setupRun` `sh /data/local/tmp/orbit/orbit-setup.sh install`. Later, `… name` sends only a new `name.txt`,
`… switch stock` and `… switch orbit` change the home screen (below), `… trial 900` puts Orbit Home on for a look
("Trying Orbit before setting it up"), and `orbit-undo.sh` puts everything back from `undo.txt`. Lines starting
`@orbit` are for the page, the rest is log:

    @orbit step <id> start|ok|skip|fail [text]   install's ids in order: check record disable home helper grants live
                                                name pair; the switch commands use the one id switch; the trial's
                                                are check record install keep open
    @orbit progress <0-100>
    @orbit undo <line>                          the undo record, one line at a time (the page saves all of them)
    @orbit done ok|fail [text]

The script refuses the system's core packages and Orbit's own apps, never uninstalls a factory app (only an earlier
build of Orbit's own two apps, once the new one is in its place), and if anything fails from `home` on it gives Home
back to the stock launcher before it stops.

**`check` comes before anything changes**, and stops the setup (`done fail` with a sentence for the person) when

- the storage is full: the record would not fit;
- the TV would not keep Orbit Home (`may_take_home`): its firmware switches Google's setup app (setupwraith) on again at
  every start, which leaves it black or starting over and over without the home screen. Known are TVs made by MOKA (some
  Acer, Panasonic, Kalley and PRISM+), TCL's G05 for the US before AR71, and ZTE's boxes; a TV where the script itself
  finds that state is kept in mind in `comes-back.txt`, with its firmware. Or its own home screen ranks above every other
  and the plan does not switch it off (Android TV before Google TV);
- a saved Wi-Fi network belongs to setupwraith (`keeps_wifi`; Android deletes a network with the app that saved it), or
  the TV names no owner. On a cable nothing is lost.

`switch orbit` asks the last two as well. A plan without Orbit Home (`home=0`) is not asked. The page shows the sentence
whole, says that nothing changed, and offers the phone as a plain remote where trying again cannot help.

**The record comes first**: a line is written, and seen to be there, before the app it names goes off or on the TV, since
the connection can go at any moment. setupwraith goes off before the home screen, and comes back after it. The record is also
kept on the TV at `/data/local/tmp/orbit/undo.txt`. Its lines: `enable <package>`, `home <component>` (the stock home screen),
`a11y <list>`, `a11y_on <0|1>`, `setting <namespace> <key> <value>`, `uninstall <package>` and
`replaced <old> <new>` (information only, below).

`orbit-undo.sh` gives back a home screen that answers first, then the other apps, setupwraith last. Orbit Home comes off only
when another home screen answers Home. Of the accessibility services only Orbit's own entries go; one that was switched on
since stays. The record is put away only when everything on it is back; else Undo ends with `done fail` and can run again.

Before Android 13 Orbit Home opens no door to a phone: `pair` is skipped there and no token is handed over.

### The apps' ids

Orbit Home is `dev.shiv.orbit.home` and Orbit Live TV `dev.shiv.orbit.live` (from 11 Nov). Their classes keep the Java
packages they were written in, `com.gathin.tvhome` and `com.gathin.livetv`, so a component on the TV is always written
in full: `dev.shiv.orbit.home/com.gathin.tvhome.MainActivity`, `…/com.gathin.tvhome.HomeKeyService` (the helper),
`…/com.gathin.tvhome.GuardRevival` (the notification listener), `…/com.gathin.tvhome.ClockDream` (the screensaver), and
`dev.shiv.orbit.live/com.gathin.livetv.LiveTvActivity`. The short form `dev.shiv.orbit.home/.HomeKeyService` names a
class that does not exist. Orbit Home's theme provider is `content://dev.shiv.orbit.home.theme`, over
`/sdcard/Android/data/dev.shiv.orbit.home/files/`.

### From the earlier ids

Until 11 Nov the two apps were `com.gathin.tvhome` and `com.gathin.livetv`, their first ids. To Android
the new ones are other apps, so `install` moves a TV that still has the earlier ones. The first id is also that of
CleanYourTV's own launcher, which Orbit Home started from: it counts as an earlier Orbit Home only with
`com.gathin.livetv` beside it, or when the record says so. Else it is somebody's own home screen, which stays, and which
Undo gives back.

1. Once the new Orbit Home has started and is Home, the earlier one's look, its `config.json`, goes into the new one:
   read through the earlier app's provider (`content read --uri content://com.gathin.tvhome.theme/config.json`), else
   from its file in `/sdcard/Android/data/com.gathin.tvhome/files/`, and written through the new one's
   (`content write`, as the hand-over files are). A look the new app already has stays.
2. Then `pm uninstall com.gathin.tvhome`, before the new helper starts: the earlier helper would otherwise still take
   the remote's keys and hold the door's port. Once the new Live TV is installed, `pm uninstall com.gathin.livetv`.
3. Each removal goes on the record as `replaced <old> <new>`, for the page; undo never puts an earlier app back. The new
   apps take the earlier ones' place on the record as well: they are not marked `uninstall`, so undo keeps them, unless
   an earlier Orbit Setup had installed the earlier ones (its record says `uninstall com.gathin.tvhome`). The helper
   list and the screensaver are read before the move, and the earlier app's entries in them are recorded under the
   new app's components. An earlier Orbit Home that was Home is never recorded as the TV's own home screen.

What cannot move is what the earlier Orbit Home kept in its own storage. Its paired phones: the setup's `token.txt`
pairs this phone again, and any other phone pairs again with a code. Its cloud link: the TV shows a new link code in
the Island, and Orbit links it again from the phone (the Firebase keys in `config.json` do move). Also the choices made
in the TV's own Home settings, the order of the apps, the app library, what played recently and each app's volume.
Wallpaper pictures (`wallpaper.jpg`, `wallpapers/`) stay behind and go with the earlier app. The remote's keyboard
layout was set for the earlier app, so the volume keys reach the system again (the TV's own volume bar shows) until
the layout is set for `dev.shiv.orbit.home/com.gathin.tvhome.RemoteLayout/remote`. A theme that names the earlier ids
(say `com.gathin.livetv` in `dock_apps`) has to be changed by hand.

### Switching homes

`sh /data/local/tmp/orbit/orbit-setup.sh switch stock` and `… switch orbit` change which home screen Android uses and
keep Orbit OS on the TV. Both read the record in `undo.txt` and change nothing else.

- `switch stock`: switches back on the stock home packages the record says setup switched off (those that match the
  stock home screen: Google TV's launcherx and its overlay, dreamx, and setupwraith last), makes the record's `home`
  component Home (`cmd package set-home-activity`), starts Home and checks with `resolve-activity`. Orbit Home and Live TV stay
  installed, and the helper, the screensaver and the record stay as they are. With no `home` line on the record (a TV
  whose stock home screen was switched off outside Orbit Setup, such as the family room TV) it fails and changes
  nothing.
- `switch orbit`: in install's order, starts Orbit Home (`am start -W`), switches the record's stock home packages off
  again (each goes on the record as before; a line already there is not written twice), makes Orbit Home Home and
  checks it with `resolve-activity`. If Android keeps another Home, the stock home screen comes back, as after an
  install whose home step failed.

Each prints `@orbit step switch start`, then `@orbit step switch ok` or `@orbit step switch fail <why>`, then
`@orbit done ok` or `@orbit done fail <why>`; `switch orbit` also sends `@orbit undo enable <package>` for each stock
home package. Undo works after either, as after install.

Not yet: while the helper is on, it takes the remote's Home key under the gallery Home and opens Orbit Home itself
(HomeKeyService), so after `switch stock` the TV starts on the stock home screen but the remote's Home button still
brings Orbit Home.

### Name and pairing on the TV

The script hands `name.txt`, `token.txt` and `phone.txt` to Orbit Home through its theme provider (`content write`,
so the files belong to Orbit Home), into `/sdcard/Android/data/dev.shiv.orbit.home/files/setup/`; a plain copy is the
fallback on firmware without the provider. Orbit Home reads `setup/name.txt` for the greeting when its theme sets no `greeting_name`, and its door adds
`setup/token.txt` to its paired phones once (then deletes the file). The page then talks to the door at port 8090
with that token, as after a normal pairing.

### What the page keeps

The page's catalog (`phone/ui/src/setup/catalog.json`) says, for each known package, what it is in plain words, its
group and whether it is safe to switch off, plus which question keeps it. Unknown packages are never touched: every package
in the catalog is one that is safe to switch off, and only those are offered on any TV. A model the catalog knows (from
`devices/`) adds its own rules, such as packages that must go together.

## The opening intro (Orbit 1.4.0)

On a cold start the Orbit mark goes from the system splash into a short WebGL scene and then into the first screen,
with no cut. Once per start of the app: the page keeps `orbit-intro-seen` in sessionStorage, so a page that reloads in
the same run does not play it again, and nothing plays on resume.

1. Android 12+ shows its own splash: `windowSplashScreenBackground` #05070D and `windowSplashScreenAnimatedIcon`
   `@drawable/splash_mark` (no icon background: 288 dp, the middle 192 dp shows). Older Androids show the same mark
   in the middle of the launch window (`drawable/launch_background.xml`).
2. Flutter paints the same mark, same place and size (`lib/app/splash_mark.dart`), above the WebView from its first
   frame. In dp from the middle of the screen: planet r 29.33, ring 72 × 28 rolled 24°, stroke 3.2 behind (45%) and
   4.88 in front, satellite at the ellipse angle −34.9°.
3. The page (`phone/ui/src/intro/`) draws that frame in WebGL, fires `intro` `{"state":"shown"}` (id 0) two frames
   later, and holds it 180 ms while Flutter fades its copy off (160 ms; Flutter gives up waiting after 5 s).
4. About two seconds: the flat mark becomes a lit glass planet (the globe's own shading, a little larger, a little
   higher); the ring, sky to ice to lilac, tilts and its satellite runs once and a quarter round it, behind the planet
   on the far side and in front on the near one, with a bright trail; a light runs along the planet's edge and flares;
   "Orbit" resolves under it. Then the ring opens and fades, the night thins away, and the planet lands on the first
   screen's globe (globes register with `intro/store.ts`; the Connect screen's or the remote's) and dissolves into it as
   the globe draws its grid. Without a globe on screen the planet fades where it is.
5. A tap skips to the hand-over (0.42 s). Reduced motion: the mark for 220 ms, then a 320 ms fade. No WebGL: the same.
   One fragment shader on one triangle, at most 1.5 canvas pixels per CSS pixel (1 if the first frames come slowly).

Bridge op (page → Flutter): `intro` `{"state":"shown"}`, no reply. The browser demo plays the intro in its drawn phone;
`?intro` plays it again, `?intro=0` never, and `?intro-at=1.2` holds the frame at 1.2 s (for pictures of the design).

## Backups in Google Drive (Orbit 1.4.0)

Orbit never changes Android itself: it switches apps off and changes the home screen. So everything needed to put a
TV back is one small JSON file, which Orbit keeps in the person's own Google Drive, in the hidden app folder
(`appDataFolder`: only Orbit sees it, and it is not in the Drive's file list). Scope:
`https://www.googleapis.com/auth/drive.appdata`, asked for with google_sign_in 7's authorization API on the account
Orbit is signed in with; the REST API v3 is called with plain `http` and the access token.

The file (`phone/ui/src/setup/backup.ts`, `buildBackup`), compact JSON, about 6 KB for a whole TV:

    {"kind":"orbit-tv-backup","version":1,"made":"2026-11-11T12:04:00.000Z","app":"Orbit 1.4.0",
     "tv":{"name":"Family room","address":"192.168.1.7","model":"MiTV-AXFU0","manufacturer":"Xiaomi",
           "brand":"Xiaomi","device":"arctictale","android":"14","sdk":34},
     "setUp":"2026-11-08T18:30:00.000Z",
     "original":{"home":"com.google.android.apps.tv.launcherx/.MainActivity",
                 "accessibility":{"services":"","enabled":"0"},"screensaver":"",
                 "packages":{"enabled":[…],"disabled":[…],"from":"setup"|"record"}},
     "undo":["home …","enable …","a11y ","a11y_on 0","setting secure screensaver_components ","uninstall …"]}

`undo` is the record orbit-undo.sh reads (the TV's own lines and this phone's, each once). `original` comes from the
record first; a reading taken after setup is worked back with it (an `enable` package was on, an `uninstall` one was
not there), and the TV's settings now fill in only what the record does not say, without Orbit's own parts. With no
record at all nothing says how the TV was, and no backup is made.

Where the data comes from: setup now keeps, in this phone's record (`setupRecord`), the TV's `props` and its apps as
setup read them (`apps: {enabled, disabled, when: "setup"|"now"}`). A record from before 1.4.0 has neither: Back up then
reads the TV first (Developer mode, Allow, `pm list packages -e`/`-d`, `cat undo.txt`, the home screen and the
accessibility and screensaver settings).

Where it is offered: the card on Ready after a setup; Settings › This TV › Back up (its own screen, setup mode
`backup`); Settings › Backups (mode `backups`) lists them, and "Put this TV back" downloads one, opens Undo with its
record (`fromBackup`), asks on Find which TV it is (its address may have changed), and runs the usual Undo with the
TV's record, this phone's and the backup's merged and pushed as `undo.txt`. A backup can be deleted there too.

Before saving, the page shows the file's exact size ("This backup uses 6.4 KB of your Google Drive", and the bytes).

Bridge ops (page → Flutter); failures carry a `reason` as setup's do:

| op | args | does | reply |
|---|---|---|---|
| backupSave | `{"text":"<the file>","tv":"Family room","address":"192.168.1.7","model":"MiTV-AXFU0","at":ms}` | checks the file (kind, an undo record, ≤ 512 KB), then `POST upload/drive/v3/files?uploadType=multipart` with `parents:["appDataFolder"]`, name `orbit-backup-<tv>-<yyyymmdd-hhmmss>.json` and `appProperties` `{orbit:"tv-backup",v:"1",tv,address,model,at}` | `{"id","tv","address","model","at","size"}` |
| backupList | – | `GET drive/v3/files?spaces=appDataFolder&q=appProperties has {key='orbit' and value='tv-backup'} and trashed = false`, every page | `{"backups":[…as above, newest first],"email":"…"}` |
| backupLoad | `{"id":"…"}` | `GET files/{id}?alt=media` | `{"text":"…"}` |
| backupDelete | `{"id":"…"}` | `DELETE files/{id}` | `{}` |

Reasons, each with words for the person: `noAccount` (not signed in, or another account chosen in Google's sheet;
401), `refused` (Drive access not allowed; 403), `full` (`storageQuotaExceeded`; 507), `offline` (no answer, timeout
30 s; 0), `notFound` (404), `auth` (Google did not accept the token after one retry with a new one), `server`, `bad`.
A 401 clears the token (`clearAuthorizationToken`) and tries once more.

The Google Cloud project behind the Firebase project needs the Google Drive API switched on, and the consent screen
lists `drive.appdata`, which Google classes as non-sensitive (no verification of the scope is needed).

## Switching homes from Settings (Orbit 1.4.0)

Settings › This TV › "Use the TV's own home screen" and "Use Orbit Home again" run `orbit-setup.sh switch stock|orbit`
(the script's part is under "Switching homes" above) the way Undo runs: setup mode `switch`, a screen that says what
changes and how it differs from Undo, then Developer mode and Allow when the debugging connection is not open, then:
`mkdir -p`, push the bundled `orbit-setup.sh`, push this phone's record as `undo.txt` when it has lines the TV's own
lacks (the switch reads `home` from it), and `setupRun` `sh /data/local/tmp/orbit/orbit-setup.sh switch <to>`. The
page reads `@orbit step switch …` and `@orbit done …` (`lines.ts`, `switchRows`); a script from before `switch` answers
with its usage line, and the page says so. After a switch that went well the phone's record notes `home` and any
record lines the switch said. Over the cloud the screen says the home Wi-Fi is needed.

## Trying Orbit before setting it up (after Orbit 1.4.0)

Welcome's "Try it on the TV for 15 minutes first" puts Orbit Home on the TV for a look, and the TV goes back to its
own home screen by itself when the time is up ("try it before you trust it"). Setup mode `trial` takes the same way in
as setup (Find, Developer mode, Allow; the step bar counts 4), then:

1. `mkdir -p`, push the bundled `orbit-setup.sh` and `orbit-home.apk`, and `setupRun`
   `sh /data/local/tmp/orbit/orbit-setup.sh trial 900`. The page reads the steps `check record install keep open`
   (`lines.ts`, `trialRows`).
2. While the time runs, the phone counts down (`TRIAL_SECONDS`, 15 minutes, on the phone's clock) and offers "Show
   Orbit on the TV again" (`am start -n dev.shiv.orbit.home/com.gathin.tvhome.MainActivity`, which opens with the time
   it has left) and "End the trial now" (the same start with `--ez dev.shiv.orbit.home.extra.TRIAL_END true`).
3. When the time is up: "Set up Orbit OS" (the usual setup from reading the TV on, over the same connection or after
   Developer mode and Allow once more; the trial's record stays the TV's record), "Remove Orbit from the TV", or "Not
   now". Google Play's review sheet is asked for here, once ("Asking for a review").
4. Remove runs `orbit-undo.sh` with the TV's own `undo.txt` (the phone pushes the trial's lines when the TV lacks
   them): the record's `home` is made Home (it already is), and Orbit Home comes off.

A trial nobody finished is kept in the page's localStorage (`orbit-trial`; `orbit-trial-demo` for the pretend TV), with
its TV, its end and its record. Welcome then shows a "Your trial" card that goes back to the countdown or to the
choice. A setup that went well on that TV, or a removal, forgets it.

The script's `trial [seconds]` (60 to 3600; 900 when not given) changes nothing but the install:

- It refuses a TV where Orbit is Home or its helper is on ("Orbit OS is already set up on this TV"), whose record holds
  a setup's lines (`enable`, `a11y`, `a11y_on`, `setting`), or that has Orbit Home under either id put there another
  way (CleanYourTV's own launcher does not count). An Orbit Home a trial installed (the record says `uninstall dev.shiv.orbit.home`) may be tried again. Nothing is
  written before these checks pass.
- It records the TV's Home (`home <component>`, unless one is recorded already) and installs Orbit Home with
  `pm install -r -g`, recording `uninstall dev.shiv.orbit.home` when it was not there. Nothing is switched off, and no
  helper, permission grant, notification listener, screensaver or setting is touched.
- `keep`: installing a second app that can be Home makes some TVs ask which home screen to use (Android 9 and earlier
  drop an "always" choice when the set of home apps changes). When `resolve-activity` no longer names the home screen
  it named before the install, that one is made Home again with `cmd package set-home-activity`. If Android still
  does not keep it, Orbit Home comes off again and the trial fails.
- `open`: `am start -W -n dev.shiv.orbit.home/com.gathin.tvhome.MainActivity --es dev.shiv.orbit.home.extra.TRIAL_ID
  <now> --ei dev.shiv.orbit.home.extra.TRIAL_SECONDS <seconds>`, without the HOME category: Orbit Home opens as an
  app and the TV's own home screen stays Home. If it does not start, Orbit Home comes off again.
- A trial that fails takes back what it did: Orbit Home comes off again when the trial put it there, and a record the
  trial began goes too.

On the TV (`launcher/…/TrialMode.java`), Orbit Home keeps the trial in its own preferences: its id, its length and its
end on the TV's clock (a clock set back cannot stretch it). While it is on, a pill at the foot of Home says "Trying
Orbit · 14:59 left" and that Home goes back to the TV; the remote's Home button opens the TV's own home screen, as it
is still Home. When the time is up, or the phone ends it, `TrialEndActivity` says what comes next for ten seconds (OK
or Back skip it), then opens the TV's own home screen. Opened again from the TV's list of apps after that, Orbit Home
only says so again. A start with the same `TRIAL_ID` (Android restarting the app) does not start the trial over.

The setup's own starts of Orbit Home (`start_orbit_home` and `restart_home` in `orbit-setup.sh`, and
`launcher/build-and-install.sh`) pass `--ez dev.shiv.orbit.home.extra.SET_UP true`, which ends a trial for good. So
does Orbit Home being the TV's Home, however it became Home.

## Asking for a review (after Orbit 1.4.0)

When a trial's time is up (or it is ended early), the page asks Flutter once for Google Play's own review sheet: op
`askReview` → `{"asked":bool}` (`lib/app/review_prompt.dart`, the in_app_review plugin). Flutter keeps a file in app
storage (`orbit-review-asked`) once it has asked, written before the sheet shows, so the app asks at most once in its
life. Without Google Play on the phone it asks nothing and keeps its one ask. In demo mode the op is refused, like
every op about a TV.

Google decides whether the sheet shows at all: it keeps a quota per person, and shows nothing for an install that did
not come from Play. The person can close it, and the app is never told whether they rated. Play's rules also forbid
asking anything before the sheet ("Do you like Orbit?") or making a rating a condition of anything. So the page asks no
question of its own around it, waits for nothing, and the choice after a trial is the same whatever happened.

## Demo mode (Orbit 1.4.0)

"Try Orbit without a TV" (the Connect screen, and Settings) plays everything against the pretend TV the browser demo
uses (`mock.ts`): the remote, the apps (neutral sample names, no other company's apps), Live TV, Help mode, Google
sign-in and backups (a pretend Drive in localStorage), and the whole of Orbit Setup, Undo and the switch. In the app the
pretend TV shows above the app with a "Demo · Leave" badge; one tap on it leaves. It stays on across starts until left.

- The page (`bridge.ts`): with demo mode on, every op goes to the pretend TV except the phone's own (`haptic`,
  `keepAwake`, `demo`, `intro`, `openUrl`, `phone`), and only the pretend TV's events reach the screens (and the
  phone's `lifecycle`). The pretend sign-in takes Apple too (`asha.k@privaterelay.appleid.com`); in a desktop browser
  `?mock-ios` makes the mock answer `phone` like an iPhone.
  Switching closes Help and Orbit Setup first, then says hello again to the new side.
- Flutter: op `demo` `{"on":bool}` → `{"on":bool}` (without `on`, it only answers). While on it leaves the real TV
  alone, as if in the background: no polls, no search of the Wi-Fi, no `watch` heartbeat, help off, the volume keys
  are the phone's own; every other op is refused with 409 "Orbit is showing its demo. Leave the demo to use your TV.".
  It is kept in app storage (`orbit-demo`), read before the app starts, so a start in demo mode does not even read the
  saved TV until the demo ends.

## Deleting the account (Orbit 1.4.0)

Settings › From anywhere › "Delete my Orbit account" opens a screen (setup mode `account`) that says exactly what goes
and what stays, with "Also delete my TV backups from Google Drive" (on unless turned off). Nothing on the TV changes.

Bridge op `deleteAccount` `{"backups":bool}` → `{"removed":n|null,"account":{…}}`, in this order, each step stopping
the rest when it fails:

1. With `backups`: every Orbit backup in the account's Drive is deleted. Drive is not asked for with a sheet here: if
   Orbit was never allowed into Drive it has nothing there (`removed` 0). Which account it is may be asked, when Google does
   not say it by itself; closing that sheet stops the deletion, so that no backup stays behind unsaid.
2. The cloud: the `watch` heartbeat stops; a linked TV that is online is asked to unlink (`tv/unlink`, it deletes its
   `tv` and forgets the account) and given 6 s; then everything under `/orbit/{uid}` is removed. Link codes
   (`/link/{code}`) are the TV's own, short-lived and deleted when used.
3. Firebase Authentication deletes the user; when it wants a recent sign-in, Google vouches again (quietly if it can,
   else its sheet; the same account only) and the delete is tried once more.
4. Google forgets Orbit's permissions (`disconnect`), and the phone is signed out.

The privacy policy (docs/privacy.md, "Deleting your account and data") gives the same steps and an e-mail for asking.

## Orbit on iPhone (Orbit 1.5.0)

The same page and bridge in `phone/app/ios` (Swift where Android has Kotlin), bundle id `dev.shiv.orbit`, iPhone only,
portrait, iOS 15 or later. What differs:

- The page is a file inside the app (`file:///…/Runner.app/Frameworks/App.framework/flutter_assets/assets/ui/…`, a
  folder that changes with each install); only that folder may load (`isOwnPageUrl`).
- iOS lets no app take the volume buttons: `phone` says `volumeKeys` false and the page shows no setting for them.
  There is no Back to leave on either (`moveTaskToBack` does nothing).
- Orbit Setup's ADB key: RSA-2048 in the Keychain (this phone only, readable after the first unlock), signing with
  Security's PKCS#1 v1.5 SHA-1 over the token as the digest (ios/Runner/AdbKey.swift, the same answers as AdbKey.kt).
- The home Wi-Fi: iOS asks once to allow the local network (`NSLocalNetworkUsageDescription`), and Bonjour may browse only
  the types in Info.plist (`NSBonjourServices`; test/bonjour_test.dart checks that every type looked for is there). Bonjour
  gives a service's host name, never its address, so the plugin looks the address up (lib/tv/bonjour.dart).
- TVs of other makes: iOS lets an app send multicast (SSDP, how Samsung, LG and Roku are found on Android) or a broadcast
  only with a permission Apple gives by hand. Orbit does without (`BrandDiscovery.iPhone`): it tries the makes' own doors
  (8001, 3001, 8060) at every address of the phone's /24, 32 at a time, about 3.6 s, and lists what answers as that make's
  TV does; and it reads AirPlay's adverts (`_airplay._tcp`, TXT `manufacturer` and `model`), which give an LG its name. The
  packet that wakes a TV goes to the TV's own address only.
- A Google TV without Orbit OS knows the phone by a certificate: ios/Runner/AtvIdentity.swift makes it once and keeps it in
  the Keychain, as AtvIdentity.kt does in the app's files.
- Touches go straight to the page (`UiKitViewGestureBlockingPolicy.doNotBlockGesture` in orbit_screen.dart). Flutter's usual
  way lost every second one of a few quick taps, 400 ms apart (iOS 27; flutter/flutter#175099). WebKit itself still makes no
  click of some taps about 120 ms apart, so the keys pressed fast (a PIN, the volume, Back and Home) act as the finger lifts
  (`quick` in ui/kit.tsx), on both phones.
- The keyboard: WebKit leaves the field being typed into under it when it is the app that shortens the page, so the page
  scrolls it back into sight (keyboard.ts).
- No Orbit Live TV (from 1.7.0): App Review asks an app for the right to every channel it brings. `orbit-live.apk` is an
  Android asset only (pubspec.yaml, `platforms`), `phone` says `"liveTv":false`, and the page then sends `live=0` in
  plan.txt, lists no step for it, promises none, and offers none to a Fire TV; the demo's pretend TV has none either. An
  Orbit Live TV that is on a TV already stays there, and Undo takes it off if it is in the TV's record.
- Sign in with Apple beside Google (above). Firebase's settings come from GoogleService-Info.plist, copied in at build
  time; without it the app builds with the cloud path off (`account.available` false), and the page offers no account.

Building and sending it to TestFlight: docs/ios.md.

## Orbit's public pages (Orbit 1.4.0)

The pages people need from the app live on the Orbit OS site, the public repository shivamj56/orbit-os-site: the
privacy policy (https://shivamj56.github.io/orbit-os-site/privacy.html, the public copy of docs/privacy.md), account
deletion on the web (https://shivamj56.github.io/orbit-os-site/delete-account.html) and problems
(https://github.com/shivamj56/orbit-os-site/issues). The page links them from Settings › About (Privacy policy, Report
a problem), the delete-account screen and the setup's account step (`phone/ui/src/links.ts`).

The WebView never leaves the page, so op `openUrl` `{"url":…}` → `{"opened":bool}` opens a link in the phone's browser
(MainActivity, `Intent.ACTION_VIEW`). Flutter takes only https links under `shivamj56.github.io/orbit-os-site/` and
`github.com/shivamj56/orbit-os-site`, and refuses anything else with 400. It is one of the phone's own ops, so it works
in demo mode too. In a browser the page opens a new tab instead.

## Languages (Orbit 1.5.0)

The app and Orbit Home speak every language Android offers: 80, listed in `phone/ui/src/i18n/languages.ts`.
`src/i18n/ready.ts` lists the ones the phone app has texts for (today all of them). Only those, and English, are
offered; a phone in a language without texts sees English.
How texts are written, translated and checked is in `tools/i18n/README.md`.

**Which language.**
- The page follows the phone's language (`navigator.languages`, matched with `languageFor`: `pt` is Brazilian,
  `es-MX` is Latin American Spanish, `zh-Hant` is Taiwan's Chinese).
- Settings › Language picks another one, or "The phone's language" again. The choice is kept on the phone
  (localStorage `orbit-language`).
- The list shows each language in its own words, with its name in the language on screen beside it
  (`Intl.DisplayNames`). It can be searched.

**The texts.**
- English is written in the code: `t("…")`, `tn(n, one, other)` for counts, `rich()` for words with marked-up parts.
- A language's texts are one JSON file, `public/locales/<code>.json`, keyed by the English. Only the language on screen
  is loaded:
  - In the app, op `language` `{"code":"pt-BR"}` → `{"texts":{…}}` reads `assets/ui/locales/<code>.json`, which
    tool/sync_ui.sh copies from the build. Flutter takes only a plain language tag, never a path. It answers 404 for a
    language without a file, and the page then stays in English. It is one of the phone's own ops, so it works in demo
    mode too.
  - In a browser the page fetches `./locales/<code>.json`.
  - The first frame waits for the file for up to 1.2 s.
- A text without a translation shows in English.
- Messages that reach the page from Flutter, the TV's door or the setup scripts stay English on the wire. The page
  translates them where they show, with `tm()`: the exact text first, then the catalog's texts with values in them
  ("The TV answered {status}.").

**How it looks.**
- `<html lang>` and `dir` follow the language. Arabic, Persian, Urdu and Hebrew read right to left.
  - Back and forward arrows turn round (`.rtl-flip`).
  - The remote's own arrows never do: up, down, left and right are the TV's.
- Scripts whose letters join or stack (Arabic, the Indian scripts, Thai, Burmese…) keep their own letter spacing and
  get room for their marks.
- Vietnamese headings use Inter, since Outfit has no Vietnamese letters.
- Numbers use Western digits in every language, like the TV's addresses and codes beside them. Dates, lists and
  decimal marks follow the language.

**On the TV.**
- Orbit Home shows Orbit's own words through `Words.java`, in the launcher's language: the TV's, or config.json's
  `locale`. They come from `assets/words/<code>.json`.
- The Control Center's drawText, the island's events and the toasts translate whatever reaches them (`Words.tm`),
  including the texts the code puts together (`Words.PATTERNS`).
- The launcher's older texts and Orbit Live TV's are Android strings.xml files.
- The weekday and month of the date follow the language's own order (`DateFormat.getBestDateTimePattern`).


## Every TV (Orbit 1.6.0)

Orbit OS itself (Orbit Home, switching apps off, backups) needs Google TV or Android TV: only those let an app change
the home screen, through their debugging connection. Every other smart TV keeps its own home screen and apps, and no
app can change that without rooting the TV. So on those TVs Orbit is the phone remote, through each make's own
remote-control service on the home Wi-Fi. The code is `phone/app/lib/tv/brands/`; the research behind it (ports,
protocols, market shares, sources) is [docs/every-tv.md](../docs/every-tv.md).

| `kind` | Make | How the phone talks to it | Pairing (`pairing.how`) | Can do (`caps`) |
|---|---|---|---|---|
| `samsung` | Samsung (Tizen) | WebSocket remote, `wss://tv:8002/api/v2/channels/samsung.remote.control` (8001 plain on older sets); apps over `ed.installedApp.get`; volume level over UPnP RenderingControl (9197) when it answers | `allow` once on the TV; the token is kept | keys, volume, mute, media, type, apps, launch, power, settings (+ volumeLevel) |
| `lg` | LG (webOS) | SSAP over WebSocket, `wss://tv:3001` (3000 plain); keys and the pointer over its pointer socket | `allow` (Accept) once; the client key is kept | keys, volume, mute, volumeLevel, media, type, apps, launch, power, pointer, settings, nowPlaying |
| `roku` | Roku players and Roku TVs | ECP over HTTP, `http://tv:8060` | none; a 403 means "Control by mobile apps" stops phones (`setting`) | keys, media, type, apps, launch, settings, nowPlaying (+ volume, mute, power on a Roku TV) |
| `androidtv` | Google TV / Android TV without Orbit OS | Google's own remote protocol (the Google TV app's): TLS on 6466, paired on 6467 with the phone's own certificate | `code`: 6 characters (0-9, A-F) the TV shows | keys, volume, mute, media, recents, settings, power, launch, apps (a fixed list), nowPlaying |
| `firetv` | Amazon Fire TV (Fire OS) | its debugging connection (ADB over Wi-Fi, 5555), as Orbit Setup uses on Google TV | `allow` (the debugging prompt); `setting` when ADB debugging is off | keys, volume, mute, media, type, apps, launch, power, settings, nowPlaying; Orbit Live TV can go on it as an app |

**Finding them.** While no TV is chosen, a search runs beside the Orbit TVs' own: SSDP (M-SEARCH for Samsung's
RemoteControlReceiver, LG's webos-second-screen, `roku:ecp` and DIAL) and mDNS (`_androidtvremote2._tcp`,
`_amzn-wplay._tcp`; the first is one letter longer than the standard allows, and package:nsd refuses it unless its check
is off, which kept Google TVs out of this list until Orbit 1.7.0). An iPhone searches in its own way ("Orbit on
iPhone"). Each answer is checked with the make's own request (Samsung `/api/v2/`, LG's description XML,
Roku `/query/device-info`). An address where an Orbit TV's door answers is always the Orbit TV. A typed address
(`manualAddress`) is asked the same way when no door answers there.

**Staying with one.** A chosen TV that does not answer is searched for every 15 s while the app is in front, and followed to a
new address: by its MAC address or its own id, else by a name and model that only one TV has. An open connection to an LG or a
Samsung is asked for a sign of life every 10 s, since a TV whose plug is pulled closes nothing. "Press Allow on the TV" shows
only once the TV asks.

**In Orbit Setup.** Every make but Android TV has no developer options that would help: LG and Samsung have none in
their settings, and Fire TV's do not let the home screen be changed. LG's TVs also answer as Google Cast devices
(webOS 24, and 2023 sets by an update), so the setup's own scan alone takes them for Android TVs. So Find lists such a
TV apart, as a remote, with Connect: setup closes, and the TV asks to Accept (or Allow). One that is recognised only
after it was chosen (a typed address) gets the same offer in place of the developer mode guide.

**The status.** The same states as an Orbit TV's. `found` entries of another make carry `kind` and `model`;
`tv` carries `kind`, `model` and `caps`; `pairing` is `{"how":"allow"}`, `{"how":"code","length":6,"chars":"hex"}` or
`{"how":"setting"}` (then `error` says where the setting is) while the TV needs it. A TV with Orbit OS keeps the shape
it always had (no `kind`). `tvstate` keeps the Orbit TV's shape, with `kind` and `volumeKnown` (false when the make
does not tell its volume). The page shows only the controls in `caps`.

**Ops.** `connect` takes `kind` (and `name`, `model`) from a `found` entry. `askCode` and `pair` work as for an Orbit
TV (`pair` takes the 6 hex characters for `androidtv`). New:

| op | args | does | reply |
|---|---|---|---|
| again | – | tries the chosen TV again now (after its prompt was refused or timed out, or a setting changed) | status |
| wake | – | Wake-on-LAN to the TV's MAC address (Samsung and LG say it) | `{"sent":bool}` |
| installLive | – | Fire TV: pushes the bundled `orbit-live.apk` and installs it (`pm install -r -g`) | `{}` |

`help`, `tapAt` and `open` answer 501 for a TV of another make: they need Orbit OS on the TV.

**What is kept.** The chosen TV of another make, its secret (Samsung's token, LG's client key) and whether it is the
active one live in secure storage next to the Orbit TV's (`orbit.direct.*`). Choosing an Orbit TV again leaves it kept;
the Orbit TV's own pairing stays while the other is used. The Android TV certificate (`atv_cert.der`, `atv_key.pk8`)
and the ADB key are the app's own, made once on the phone.

**Not yet seen on a real TV** (Orbit 1.6.0): every make here was built from its published or widely used protocol
and tested against pretend TVs on the phone's own loopback, not against real Samsung, LG, Roku or Fire TV sets.

## Is your TV compatible? (Orbit 1.6.1)

A page that answers, for each TV on the Wi-Fi, what Orbit can do on it, before anything is set up. It only looks: no TV
is changed, and the connected one stays connected. The logic is `phone/ui/src/compat.ts`, the page
`phone/ui/src/ui/Compat.tsx`, its drawings `phone/ui/src/ui/Hologram.tsx`, the guide `phone/ui/src/guide.ts` and
`phone/ui/src/ui/Hand.tsx`.

**The answers.** The list joins the connected TV, the first screen's `found` and `setupScan` (four rounds, then "Look
again"), one entry for each address:

| Answer | When | What the page offers |
|---|---|---|
| Orbit OS is on it | it answers as an Orbit TV | Connect |
| The full Orbit OS can go on it | an Android TV's own advert was seen (`android`, or the kind `androidtv`) | Set up Orbit OS on this TV |
| As a remote | Samsung, LG, Roku, Fire TV | Connect |
| Orbit could not tell | only a Google Cast advert | Set up Orbit OS on this TV, for someone who knows it has the Google Play Store; Setup then asks the TV what it is |

For a TV that is only a remote, the page says whose rule that is: the maker lets no app change the home screen, so it is
the same for every app. Under it come what works, what the maker keeps locked, and what the TV says about itself (brand,
model, screen size, system, software version, address). A row the TV did not fill is left out. The screen size is the
TV's own word (Roku), or is read from LG's and Samsung's models, which carry it (OLED**55**C3PSA).

**The drawings** all come from one idea: this phone in the middle, the home's TVs in orbit round it. On the list each TV
found is on an orbit, the ones that can have everything nearest, and a light sweeps the plane while Orbit looks. A TV's
own ring has five parts, one for each thing Orbit does (`Feature`): all five lit for the full Orbit OS; three for a
remote, where the maker's locks end it. The list of what works is the same signal on a wire, up to the lock. They are
SVG with gradients only, no filters and no blur, and say nothing the words beside them do not.

**Showing by itself.** Once, about a second after the intro of a start with no TV chosen, and never over Orbit Setup or
Settings (`orbit-compat-shown` in the page's storage). After that it is one tap away: the first screen's card, and
Settings › Is your TV compatible?. In demo mode it does not come by itself.

**The guide.** As in a game: a hand, made of the globe's grid with a light at every joint, taps the first TV in the list,
and on a TV's page it swipes up, for someone who stopped at the answer. When the page is closed, a comet on the first
screen falls to the card that opens it. Each step
ends for good once the person has done it (`orbit-guide`), and the comet after three starts of the app in any case. The
guide only points: every touch goes through to what is under it and puts the hand away, a screen reader is not told of
it (the page says the same in words), and with reduced motion the hand stays still.

**In a browser:** `?compat` shows the page at the start, `?street` puts a TV of each kind on the pretend Wi-Fi, `?notv`
none.

## Sharing to the TV (Orbit 1.7.0)

A link shared to Orbit from another app opens on the TV: at once when a TV is connected, else as soon as one answers
(within ten minutes). Words without a link wait in the typing sheet. On Android the share sheet lists Orbit
(`ShareActivity.kt`, text only); Orbit on iPhone has no share extension, and takes a link pasted under Keyboard.

- Event `shared` `{"text","title","url","video"}`: `url` is the first web address in the text or the title
  (`lib/tv/links.dart`), `video` whether it is a YouTube video. Flutter holds it until the page's `hello`.
- A TV with Orbit OS takes any link (`open` → /api/open). Another make opens what its own service lets a phone open:

| Make | A YouTube video | Another link |
|---|---|---|
| LG | the YouTube app, with the start time (`contentTarget`) | the TV's browser |
| Samsung | the YouTube app over DIAL; its browser when that does not answer | the TV's browser |
| Roku | the YouTube channel (`/launch/837`), which may stop on the video's page (`youTubeWaits`) | – |
| Fire TV | whatever answers the link (`am start VIEW`) | the same |
| Google TV without Orbit OS | the app that owns the link (an app link of the remote protocol) | the same |

## The remote outside the app (Orbit 1.7.0, Android)

- **The tile** in the notification panel (`RemoteTile.kt`) opens the remote. `quickAdd {"what":"tile"}` asks Android's own
  question to add it (Android 13); before that the page says how to add it by hand.
- **The widget** on the home screen (`RemoteWidget.kt`): louder, quieter, mute, play and pause, off; its name line says the
  TV. A press goes to a Flutter engine without a page (`QuickRemote.kt`, `lib/quick/quick_remote.dart`), which reads the
  chosen TV from the app's own store and speaks to it over the home Wi-Fi only. The engine is let go 30 s after the last
  press. A press that does not reach the TV says so in the widget.
- `phone` answers with `"quick":["tile","widget"]`: what this Android lets an app offer. An iPhone has neither.

## Speaking to the TV (Orbit 1.7.0)

The microphone on the remote: say what the TV should do. **The phone turns speech into words, and Orbit reads only the
words, on the phone**: Android's own recogniser listens in its own window (`RecognizerIntent`), so Orbit has no
microphone permission there; an iPhone's Speech framework listens in Orbit's sheet, after its two questions
(`SpeechListener.swift`).

- `phone` answers with `"voice":"system"` (the phone has a window for it), `"page"` (the page draws it) or null (none).
- `listen {"language":"hi-IN","prompt":"…"}` → `{"texts":[…]}`, the best guess first; 403 when the microphone was refused,
  501 when nothing can listen. `stopListening` ends it. While the page draws it: event `hearing {"words","level"}`.
- `voice/understand.ts` makes a command of the words, with the sayings of `voice/words.ts` in Hindi, English, Portuguese
  and Spanish and the names of the TV's own apps and inputs in any language. A phone in India that is set to English is
  understood in Hindi too. What is no command is searched for on the TV (`search {"text","youTube":bool}`: Orbit Home's
  own search or the box that is open, YouTube's results, a Roku's search). The TV goes off only when that is what was
  said: something else with "off" in it ("switch off the fan") does nothing.

## Inputs, and only the picture off (Orbit 1.7.0)

- `inputs` → `[{"id","label","port","connected"}]`, `input {"id"}`: LG (its external inputs), Roku TVs (their tuner and HDMI
  inputs) and a TV with Orbit OS. A Samsung or a Google TV tells no phone its inputs: the key `source` opens the TV's own
  list (cap `source`).
- `screen {"on":false}`: LG switches off only its picture, and the sound goes on (cap `screenOff`; the state's `"screen"`
  is false meanwhile). Any key brings the picture back.

## Messages and the sleep timer (Orbit 1.7.0)

`message {"text","from"}`: someone's words at the top of the TV, over whatever plays, with two soft notes. Orbit Home shows
them long enough to read twice, one after another; a TV that sleeps shows them when it wakes (`"wake"`, the last five),
and one that is set to be quiet keeps them among its notifications (`"quiet"`). LG shows them as its own toast. At most
240 letters, 40 for the name; control characters and direction marks are taken out.

`timer {"minutes"}`: the Control Center's sleep timer, from the phone. The TV says on its screen that it was set.

## The TV's care (Orbit 1.7.0)

Settings › Look after the TV (`ui/Care.tsx`): the memory and storage that are free, the days since the TV started, and the
apps that were left open. **Close all** (`care {"clear":true}`) does what Clear all does on the TV: each app's own Force
stop, one after the other, then Home. The page asks first, because what is playing stops.

**Apps on the TV** (`FlowMode` "apps", `ui/setup/Apps.tsx`) switches apps off or on again at any time after the setup, over
the TV's debugging connection: `sh orbit-setup.sh apps` reads `off.txt` and `on.txt`. The guards are the install's own (no
core package, none of Orbit's apps, never the stock home screen), and only an app the undo record says Orbit switched off
is switched on. Its steps are `enable` and `disable`. New lines go on the same record, so Undo still puts everything back;
the phone sends its copy of the record first when the TV has lost lines of it.

## Home's look (Orbit 1.7.0)

Settings › Make Home yours (`ui/Look.tsx`; on the TV `Look.java`). A choice shows on the TV at once.

- **Layout**: `orbit` (the curved gallery; Android 13 and later), `cinema` (the chosen app's own picture large behind the
  dock), `dock`, `grid`. A theme pushed from a computer clears the choice, like those of the TV's own Launcher settings.
- **The picture behind Home**: a photo, or one of six skies Orbit draws on the phone (`look/skies.ts`). `pickPhoto` opens the
  phone's own picker (Android's photo picker, an iPhone's PHPicker), which gives Orbit the one picture that was chosen and
  needs no permission; it is made at most 2560 px long and saved anew, so its place and camera stay behind. The page cuts
  the part the TV shows, makes a 1920 x 1080 JPEG and sends it in parts of 45 KB (`wallpaper`): one request of the door
  holds 64 KB. The TV checks that it is a picture and keeps it as `wallpapers/orbit-phone.jpg` in its theme folder. It
  goes over the home Wi-Fi only, never through a server. `dim` is how dark it is made, 0 to 80 percent.
- **The name** the greeting says: the same `setup/name.txt` the setup writes.

## Kids' time (Orbit 1.7.0)

Settings › Kids' time (`ui/Kids.tsx`), and on the TV `KidsRules`, `KidsPin`, `KidsGuard` and `KidsLock.java`. The TV keeps the
clock, so it goes on without the phone.

- **What ends the watching**: a time that was started ("30 minutes"), a limit for every day, and the night (from, until).
  Only watching counts: an app in front with the screen on, not Home; the maker's own Home, and an app that was in front before
  the helper started, only while they make a sound. A day begins at 4:00. Minutes given on top are used after everything else.
  Until the TV knows the time of day (after a power cut without a network) only a started time counts; a clock behind the last
  day seen is not believed before the network says the same.
- The TV says when 10, 5 and 1 minutes are left. Then whatever plays is paused and the lock has the whole screen: a planet
  asleep, a few kind words, and the PIN, by the arrows, by a remote's own digits, or from the phone. After the PIN a
  grown-up gives 15, 30 or 60 minutes more, or no limit today, and what was paused goes on. A lock nobody touches for ten
  minutes switches the TV off; switched on again, it has ten new ones.
- **Apps that ask for the PIN**, each time they are opened (one that was opened may be left for a minute). While anything
  here is on, the TV's Settings and its app store ask too: they are the way to switch the helper off.
- `kids` takes `start`, `more`, `stop`, `end`, `free`, `daily {"on","minutes"}`, `night {"on","from","to"}`, `apps`,
  `newPin`, `off`. **Every change needs `pin` once there is one**, since a child's phone may be paired too: 403 for a wrong
  one, 429 after five (a minute's wait, then twice as long each time). The TV keeps only a salted hash; the phone keeps
  the PIN in the page's own storage.
- **A forgotten PIN**: `{"forget":true}` needs none, and neither does "I forgot it" under the keys of the lock itself, for a TV
  that no paired phone reaches. A day later the PIN and every limit go; the lock says so meanwhile, and the right PIN cancels
  it. The day is counted by the hours the TV runs, and by the time of day only for the hours it was off (`KidsPin.goesIn`).
  Undo Orbit OS takes all of it off as well.

## Cricket score (Orbit 1.7.0)

Settings › Cricket score (`ui/Cricket.tsx`), where people follow cricket (by the phone's time zone; `cricket.ts`). It is off
until a team is chosen. `cricket {"teams":["India"]}` → `{"teams":[…],"matches":[{"sides":[{"name","score","batting"}×2],
"live","won","mine"}],"source":"ESPNcricinfo"}`.

The TV itself reads ESPNcricinfo's open feed of live scores (`static.cricinfo.com/rss/livescores.xml`, `CricketScore.java`):
every two minutes while a chosen team plays and the screen is on, else twice an hour, and when somebody opens the page. It
sends nothing about the person. `CricketFeed.java` reads a line for each match ("Canterbury 189/4 * v Auckland 188/7") and
says only what the line is sure of: a wicket, fifty more, the other side's turn, a chase that is over.

The feed's publisher does not say whether an app may show it. So it is switched on by the person, names its source, and is
not offered on an iPhone, where Apple asks for such permission; whoever publishes a build decides about it.

## Without developer mode (Orbit 1.8.0, Orbit Home 3.7)

A Google TV or Android TV can also be set up on the TV itself, with nothing but its own app store and one switch in its
Settings. The phone offers this way once Orbit Home is published there (docs/play-tv.md); developer mode stays the way to
everything Orbit does.

| | With developer mode (Orbit Setup) | On the TV itself |
|---|---|---|
| Orbit Home comes from | the phone | the TV's app store, which also updates it |
| Home button, gallery, Control Center, the phone as remote | yes | yes |
| What is playing, notifications | yes | after a second switch, notification access |
| Ad and tracking apps off, the TV's own home screen off | yes | no: only the debugging shell can do that |
| Wi-Fi name, weather without a city, headphones' names, Continue watching | yes | no: these permissions come from `pm grant` |
| Orbit Live TV | Android phones | no |

**On the TV** (`SelfSetup`, `SetupActivity`, `SetupScene`). Opened from the TV's apps, on a TV where Orbit Home is not Home,
its helper is off and no Orbit Setup went over it, Orbit Home shows a guide in place of itself:

1. *A calmer home for your TV*: Set it up, or Look around first (Orbit Home as an ordinary app).
2. *Orbit needs its helper*: everything the accessibility service sees and does, and what leaves the TV. I agree, or Not now.
   This page is what Google Play asks of an app like this one (docs/play-tv.md); nothing opens the TV's Settings before a yes.
   Before Android 13 the helper only answers the Home button, and the page says just that.
3. *Switch the helper on*: opens the TV's accessibility page. The guide comes back by itself once the helper runs. A helper
   that is on there but does not run (some TV updates leave it so) gets its own words: off, and on again. Orbit OS is at the
   very end of a Google TV's list, so the page shows the way in the words that stand there ("Services › Orbit OS › Enable"):
   the guide reads them from the TV's Settings app, in the TV's language (`SelfSetup.helperTrail`).
4. *Press Home on your remote*, tried out then and there; Home on a phone that is paired already counts as well. Where Android lets the person choose the home screen, its own
   question comes instead (`RoleManager.ROLE_HOME`); on a Google TV it would change nothing, since the maker's home screen
   ranks above every other app's.
5. *Your phone is the remote*: a QR code for the phone app, then the six digits, large, when a phone asks for them. Left out
   when a phone was quicker and is paired already.
6. *What is playing, on your phone*: notification access, or Not now. The guide comes back by itself here too. A Google TV's
   Settings open that page with the focus nowhere when an app asks for it, and the remote never reaches the switch (Google's own
   image of Android 14). From their page of the apps it works, so on such a TV the guide opens that one and shows the way on
   ("Special app access › Notification access › Orbit OS", `SelfSetup.playingTrail`).

**Before the yes** the helper does nothing at all: it takes no key and opens no door (`SelfSetup.needsYes`). Somebody who finds
its switch in the TV's Settings first gets page 2 of the guide. "Not now" takes back a yes given a moment before. What people
press, watch or type goes into no log.

**With a screen reader on** (`Spoken`), Home is the ordinary one with its dock, the Settings button opens the TV's own Settings,
and codes, messages and the guide's pages are read aloud: what Orbit draws by itself has nothing in it for TalkBack.

**The Home button.** The TV's own home screen stays Android's Home. The helper takes the Home key itself, and when the
maker's home screen comes up on its own (after a restart, after an app closes) it brings Orbit Home over it, the way
`stock_home_redirect` does for a TV set up from a computer. After a restart the maker's screen shows for a few seconds first.

**What a phone can do there.** The state says `"self":"orbit"|"tv"` (what the Home button opens) and `"can":[…,"self"]`, and
`"store":true` for an Orbit Home that came from the TV's app store, whoever set the TV up.

- POST /api/self `{"home":"orbit"|"tv"}`, `{"leave":true}`, `{"update":true}` or `{}` → `{"home":"orbit"|"tv","ask":bool}`.
  `home` changes what the Home button opens. `leave` brings up Android's own question about uninstalling Orbit OS, `update`
  Orbit's page in the TV's app store; `ask` says that the TV now asks something, to be answered there. 409 on a TV that a
  phone or a computer set up (`update` excepted), 501 when the TV has no such page, 403 for `leave` while Kids' time has a PIN
  (whoever knows it switches Kids' time off first). Where Android itself opens Orbit, `home` only opens Android's own page for
  it; what is chosen there counts from the next press of Home on (`SelfSetup.noteHome`).

| op | args | what Flutter does | reply data |
|---|---|---|---|
| self | `{"home":"tv"}`, `{"leave":true}`, `{"update":true}`, `{}` | POST /api/self | the TV's answer |
| storeHasOrbit | – | one of the phone's own ops: HEAD of Orbit Home's public page in Google Play (`lib/setup/store_check.dart`), which is there once it is published. Nothing about the phone or the TV goes with it | `{"there":bool}`, false when nobody can say |

Settings › This TV then has "Use the TV's own home screen" (or Orbit's again), "Switch off the TV's ad apps", which starts
Orbit Setup, and "Take Orbit off this TV", in place of the rows that need the debugging connection. "Apps on the TV", under
"Look after the TV", starts the whole setup there too, so that Undo knows what to put back. An older Orbit Home from the
store is never offered the phone's update (`updateFrom`): the row opens the store's page on the TV.

**On the phone** (`setup/flow.ts`, step `store`; `ui/setup/Store.tsx`). The Developer mode screen gets a link, "Set it up
without developer mode", when `storeHasOrbit` says yes. Its screen shows the three things to do on the TV, asks the TV's port
8090 every 2.5 s, and goes on to pairing by itself when Orbit answers. A phone that already drives this TV through Google's own
remote can open the store page on it.

**Orbit Setup on top.** The store's Orbit Home and the phone's have different keys, so neither goes over the other.
`orbit-setup.sh` asks who installed it (`pm list packages -i`) and keeps one from `com.android.vending` or
`com.amazon.venezia`; everything else runs as ever, and the TV then counts as set up from the phone. What Setup newly gave it
(permissions, notification access) is noted in `gave.txt`. Undo takes that back, puts back what Setup changed, and leaves the
store's Orbit Home (its page says so, `comesOff` in `setup/plan.ts`), with the broadcast `com.gathin.tvhome.GUARD --ez phone_left
true`: from then on what was chosen on the TV itself counts again.

**From anywhere** is offered (`reaches` in `signin.ts`) only for a TV that is linked already or says `"link"` among what it can
do: only a TV whose theme names Orbit's cloud project shows a link code. What a TV last said of itself is kept on the phone
(`lastSaid` in `store.ts`), for the time it does not answer. On every other TV the account is there for the backups.

**App links.** Orbit Home answers `market://launch?id=<package>` only where no other app does (`AppLaunchActivity`): beside
the maker's home screen, Android would ask on the TV which one to use each time a phone opens an app.

**Trying it.** `adb install -i com.android.vending <apk>` is an install as from the store. Google's own Google TV runs in the
emulator (`sdkmanager "system-images;android-34;google-tv;arm64-v8a"`); it is a TV as they are sold, without root, and
`uinput` on it is the way to press a remote's keys. `adb shell setprop log.tag.OrbitNoHomeRole VERBOSE` makes any other TV
behave like a Google TV, where the maker's home screen stays Home. In a browser, `?store` puts Orbit Home in the pretend TV's
store, `?self` connects to a TV that was set up on the TV itself, and `?link` makes the pretend TV one that can be linked to an
account (use from anywhere).
