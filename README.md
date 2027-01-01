<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.png">
    <img alt="Orbit OS: a calmer, faster home for Google TV, and a phone remote that works from anywhere" src="docs/assets/banner-light.png" width="100%">
  </picture>
</p>

<p align="center">
  <a href="#what-you-get">What you get</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="#contributing">Contributing</a> ·
  <a href="#roadmap">Roadmap</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="Licence: GPL-3.0" src="https://img.shields.io/badge/licence-GPL--3.0-7EE2B8?style=flat-square"></a>
  <img alt="Android TV 14" src="https://img.shields.io/badge/Android%20TV-14-74D1FF?style=flat-square">
  <img alt="Google TV" src="https://img.shields.io/badge/Google%20TV-home%20screen-ADC6FF?style=flat-square">
  <img alt="Phone app: Flutter" src="https://img.shields.io/badge/phone-Flutter%20%2B%20React-E9B3FF?style=flat-square">
  <a href="https://play.google.com/store/apps/details?id=dev.shiv.orbit"><img alt="Orbit on Google Play" src="https://img.shields.io/badge/Google%20Play-Orbit%20OS-0b1020?style=flat-square"></a>
</p>

Orbit OS replaces the stock home screen of a Google TV with its own: a curved gallery of your apps, a pull-down
Control Center, notifications that glow along the top edge, a Live TV app and a film that plays when the TV starts.
**Orbit**, the phone app, is its remote, on the same Wi-Fi or from anywhere, down to seeing the TV's screen and
pressing its buttons for someone at home. It also puts Orbit OS on the TV in the first place, from the phone, with
no computer.

It runs on top of Google TV: no root, no unlocked bootloader, no factory reset. What it switches off is disabled,
never uninstalled, and one tap of Undo brings the TV back the way it was.

Orbit OS is open source, under the GNU General Public License v3.0 or later. It is made in India by
[Shivam Anil Jha](https://shivamjha.dev/), founder of [Bills](https://bills.shivamjha.dev), a free bill reminder for Android.

<p align="center">
  <img alt="The same Google TV before Orbit and after; the ad on the stock home is blurred" src="docs/assets/before-after.gif" width="400">
</p>

<p align="center">
  <a href="https://play.google.com/store/apps/details?id=dev.shiv.orbit&referrer=utm_source%3Dgithub%26utm_medium%3Dreadme"><img src="https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png" height="84" alt="Get it on Google Play"></a>
</p>

<p align="center"><b>Try it on your TV tonight:</b> free, no ads, set up from your phone in about five minutes, and undone in one tap.<br>
If Orbit is useful to you, a ⭐ on this repository helps other TV owners and developers find it.</p>

<p align="center">
  <img alt="Orbit Home: a curved gallery of apps with a greeting, the date and the weather" src="docs/assets/home.jpg" width="49%">
  <img alt="Control Center: Wi-Fi, Bluetooth, now playing, quick settings, display and sound sliders, scenes" src="docs/assets/control-center.jpg" width="49%">
</p>

## What you get

### On the TV

| Feature | What it does |
|---|---|
| **Boot film** | A short film, *Developed by Shiv*, plays once per start-up and cuts straight into Home. Any key skips it. |
| **Gallery Home** | Your apps on a curved row of glass cards, lit in each app's own colour. Search and voice search across apps, movies and shows. A greeting with the time of day, the date, the weather and festival colours. |
| **Control Center** | The remote's Settings button pulls down a glass panel: Wi-Fi, Bluetooth, Cast, inputs, picture and sound modes, a sleep timer, screensaver, quiet mode, clear memory, recent apps, display and volume sliders, scenes and notifications. The gear opens the TV's full Settings. |
| **Now playing** | What is playing, when it ends, lyrics for songs and bhajans, pause after 15, 30 or 60 minutes, subtitles, and "continue on your phone". Volume is remembered for each app. |
| **Island** | Short notices glow along the top edge of the screen: headphones and their battery, network lost and back, HDMI, codes for the phone, app notifications. |
| **Video shelf** | Home during a video raises your apps over the picture while it keeps playing (this TV has no picture-in-picture). |
| **App opening** | The card flies forward into the app instead of a black wait; recent apps and back-to-where-you-were with the Home button. |
| **Live TV** | 30 free Hindi channels, News, Serials, Bhakti, Kids and Movies, played only from each channel's own servers, with a guide and channel numbers. Pay channels open in their own apps. |
| **Clean system** | Telemetry, ads and apps nobody uses are switched off, with a one-tap undo. |

### On the phone

<p align="center">
  <img alt="Orbit on a phone: it finds the TV on the Wi-Fi, then asks for the code the TV shows" src="docs/assets/orbit-phone.jpg" width="78%">
</p>

| Feature | What it does |
|---|---|
| **Orbit Setup** | Finds the TV on the Wi-Fi, shows how to turn on its developer options, asks a few plain questions, shows the whole plan, then sets the TV up. Undo puts everything back. |
| **Try it first** | 15 minutes of Orbit Home on your own TV before setting anything up: nothing is switched off, the TV's own home screen stays its home screen, and the TV goes back to it by itself. Then set Orbit up, or take it off with one tap. |
| **Remote** | A globe-shaped touchpad that moves a pointer on the TV, the D-pad, volume, sleep, and a keyboard that types straight into the TV's search boxes. |
| **Share to the TV** | Share a YouTube video or any link to Orbit, and it opens on the TV. On Samsung, LG, Roku and Fire TV too. |
| **Speak to the TV** | "Volume down", "open YouTube", "bhajan lagao": your phone hears it, Orbit understands it in Hindi, English, Portuguese and Spanish, and app names in any language. |
| **Remote without opening it** | A tile in Android's notification panel, and a widget on the home screen with volume, mute, play and off. |
| **Message on the TV** | "Dinner is ready", at the top of whatever is on, from the next room or from another city. |
| **Kids' time** | Half an hour and then good night, a limit for every day, quiet at night, and apps that ask for your PIN. The TV keeps the clock itself. |
| **Make Home yours** | Four layouts, your own photo or one of Orbit's skies behind them, and the name the TV greets. |
| **Look after the TV** | Its memory and storage, one tap to close what was left open, and apps switched off or on again at any time. |
| **Cricket score** | Choose your teams, and every wicket shows at the top of the TV. |
| **From anywhere** | Pair once on the Wi-Fi with the code on the TV; link with Google sign-in and an 8-digit code, and the remote works away from home through the cloud. |
| **Help mode** | See the TV's screen on the phone, menus and apps, and tap it to press buttons for family at home. The TV shows who is watching, and help ends by itself. |

### In your language

The phone app and Orbit Home speak every language Android offers: 80 of them, from Afrikaans to Zulu. That includes
Hindi, Bengali, Tamil, Telugu and the other Indian languages, Spanish, Brazilian Portuguese, Arabic, Urdu and Hebrew
(right to left), Chinese, Japanese and Korean.
- The app follows your phone's language; Settings › Language picks another.
- The TV follows its own language.
- The translations are new, and help from native speakers is welcome:
  [fix a translation](tools/i18n/README.md#fix-a-translation).

<p align="center">
  <img alt="The boot film's last frame: the S mark and the words Developed by Shiv" src="docs/assets/boot-film.jpg" width="62%">
</p>

### Prefer to do it by hand?

The website has plain guides with the ADB commands and the safe list Orbit uses:
[remove ads from the Google TV home screen](https://orbit-os-tv.vercel.app/guides/remove-ads-google-tv.html) ·
[debloat Google TV and Android TV](https://orbit-os-tv.vercel.app/guides/debloat-google-tv.html) ·
[Xiaomi TV: remove ads and PatchWall promotions](https://orbit-os-tv.vercel.app/guides/xiaomi-tv-remove-ads.html) ·
[turn on USB debugging](https://orbit-os-tv.vercel.app/guides/turn-on-usb-debugging-google-tv.html) ·
[हिंदी में](https://orbit-os-tv.vercel.app/guides/android-tv-ads-band-kaise-kare.html)

New to the phone remote? [The Orbit phone remote, step by step](docs/guides/phone-remote.md) ·
[em português](docs/guides/phone-remote.pt-BR.md)

## How it works

Orbit OS is two apps on the TV, one on the phone, and the script that sets a TV up. Nothing in the TV's firmware
changes.

- **Orbit, the phone app** (`phone/`), is a Flutter shell around a web page. The whole interface is React and
  TypeScript in `phone/ui`, built by Vite into one self-contained `index.html` that the app shows in a full-screen
  WebView. The page never talks to the network itself: it asks the Flutter side through a small JSON bridge, and
  Flutter finds the TV, pairs with it, keeps the token and talks to it. Opened in a desktop browser, the page uses a
  built-in pretend TV, so the interface can be worked on without a phone or a TV.
- **Orbit Setup** puts Orbit OS on a TV from the phone. A pure-Dart ADB client (`phone/app/lib/setup/adb.dart`; the
  app's RSA key is kept and used by `AdbKey.kt`) opens the TV's own debugging connection once someone presses Allow
  on the TV, sends the two TV apps and the setup script, and runs that one script, `setup/tv/orbit-setup.sh`, in the
  TV's own shell. The script writes down how the TV was before it changes anything and adds every change to an undo
  record as it makes it; `setup/tv/orbit-undo.sh` reads that record to put the TV back. It switches apps off and
  never uninstalls a factory app. Its `trial` command installs only Orbit Home, as an app, for a 15-minute look
  (`TrialMode.java` on the TV counts it down), and the same undo takes it off.
- **Orbit Home** (`launcher/app`, Java) is the home screen, with a helper service that takes the remote's keys, draws
  the Control Center and the Island over other apps, and opens the door the phone talks to: HTTP on port 8090 and the
  pointer on UDP 8091, answered on the home network only.
- **Orbit Live TV** (`launcher/livetv`) plays the free channels with Media3 ExoPlayer, each only from its own
  broadcaster's servers.
- **From anywhere**, the phone and the TV sign in to the same Firebase account and pass commands and replies through
  the Realtime Database, whose rules (`phone/firebase/database.rules.json`) keep each account to its own data.
- **The website** (`site/`) is a separate Vite and React page, built into one `index.html`.

```mermaid
flowchart LR
    subgraph TV["Google TV"]
        direction TB
        Home["Orbit Home<br/>launcher, boot film, gallery"]
        Helper["Helper service<br/>remote keys, Control Center,<br/>Island, volume, app switcher"]
        Door["Phone door<br/>HTTP 8090, UDP 8091"]
        Link["Cloud link"]
        Live["Orbit Live TV"]
        Helper --> Home
        Door --> Helper
        Link --> Helper
        Live -. "now playing" .-> Helper
    end
    Phone["Orbit<br/>phone app"]
    Firebase[("Firebase<br/>sign-in and live database")]
    Phone -- "same Wi-Fi" --> Door
    Phone -- "anywhere" --> Firebase
    Firebase <--> Link
```

More in [docs/architecture.md](docs/architecture.md). The contract between the phone and the TV, down to every bridge
op, HTTP route and line the setup script prints, is [phone/SPEC.md](phone/SPEC.md).

## Repository layout

| Folder | What is inside |
|---|---|
| [`launcher/app`](launcher/app) | **Orbit Home** (`dev.shiv.orbit.home`): the TV home screen and its helper service (Java, Android 14) |
| [`launcher/livetv`](launcher/livetv) | **Orbit Live TV** (`dev.shiv.orbit.live`): channels, guide and player (Media3 ExoPlayer, HLS) |
| [`phone/ui`](phone/ui) | **Orbit**'s interface: React 19, Tailwind 4, Framer Motion, a WebGL globe |
| [`phone/app`](phone/app) | **Orbit**'s app shell (Flutter): the Wi-Fi and cloud links, Help mode, Orbit Setup's ADB client |
| [`phone/firebase`](phone/firebase) | Database rules for the cloud link |
| [`phone/SPEC.md`](phone/SPEC.md) | The contract between the phone and the TV |
| [`setup/tv`](setup/tv) | Orbit Setup's two TV scripts: `orbit-setup.sh` makes every change, `orbit-undo.sh` puts it back |
| [`devices`](devices) | One folder for each tested TV: what to switch off, its look, its quirks |
| [`tools`](tools) | TV tools over network ADB, for setting a TV up by hand: run commands, push files, switch apps off, undo, push a look |
| [`tests`](tests) | Tests for the TV tools and the setup scripts, and checks of every page's links (pytest) |
| [`site`](site) | The website: one self-contained page, with a playable TV |
| [`docs`](docs) | How it is built, building and installing by hand, the privacy policy, the roadmap |

## Build from source

| To build | You need |
|---|---|
| Orbit Home and Orbit Live TV | JDK 17, Android SDK platform 34 with build-tools 34.0.0 |
| Orbit, the phone app | Flutter 3.47, JDK 17, Android SDK 36, Node 20 or later |
| The website | Node 20 or later |
| The TV tools | Python 3.9 or later |

### The TV apps

```bash
cd launcher
./gradlew :app:assembleRelease :livetv:assembleRelease
```

The APKs land in `launcher/app/build/outputs/apk/release/` and `launcher/livetv/build/outputs/apk/release/`. A release
build is signed with the debug key in `$ANDROID_USER_HOME` (by default `~/.android`), so anyone can build one. Android
installs an update only over an app signed with the same key, so your build cannot update an Orbit Home that came from
Orbit's own releases: put such a TV back with Undo first.

### The phone app

```bash
cd phone/ui && npm ci && npm run build      # the whole interface, as one dist/index.html
cd ../app
tool/sync_ui.sh                             # copies it into the app
tool/sync_setup.sh                          # bundles the two TV apps (build them first) and the TV scripts
flutter build apk --release --target-platform android-arm,android-arm64
```

Two things Orbit's own builds use are not in git, and the build behaves differently without them:

- **The signing key.** A release build is signed with the key that `android/key.properties` names. Without that file
  it is signed with your debug key (Gradle says so), and it cannot update an Orbit installed from Google Play.
- **Firebase.** The build applies Google's services plugin, which stops with "File google-services.json is missing"
  until `phone/app/android/app/google-services.json` exists. Make a Firebase project of your own, register an Android
  app with the package `dev.shiv.orbit` in it, and save its `google-services.json` there; the steps are in
  [docs/build-and-install.md](docs/build-and-install.md#the-cloud-link-optional). Sign-in, the remote from anywhere
  and Drive backups also use the web client ID and database address in `phone/app/lib/cloud/backend.dart`, which name
  Orbit's own project: change them to yours to try those. If Firebase does not start, the app keeps working on the
  home Wi-Fi.

To work on the interface alone, `npm run dev` in `phone/ui` opens it in the browser against the pretend TV.

### The website

```bash
cd site
npm install
npm run build      # type-checks, then writes dist/index.html
npm run dev        # http://127.0.0.1:5290
```

### Put it on a TV

The easy way is Orbit Setup in the phone app. By hand, it takes network debugging on the TV and the tools in
[`tools`](tools); the whole path, from the first "Allow USB debugging?" to the undo, is in
[docs/build-and-install.md](docs/build-and-install.md).

> [!IMPORTANT]
> Signing keys, Firebase settings and each TV's personal settings never go into git. If you publish builds of your
> own, keep a copy of your signing key somewhere safe: an Android app can only be updated by an app signed with the
> same key.

## Run the tests

| Part | In | Command |
|---|---|---|
| Orbit's interface | `phone/ui` | `npm test`, and `npm run build`, which type-checks |
| Orbit's app shell | `phone/app` | `flutter test` and `flutter analyze` |
| Orbit Home and Orbit Live TV | `launcher` | `./gradlew :app:testReleaseUnitTest :livetv:testReleaseUnitTest` |
| TV tools, setup scripts, these pages | the repository's root | `pytest tests`, or with nothing to install `python3 -m unittest discover -s tests -v` |
| The website | `site` | `npm run build` |

A fresh clone of `phone/app` has neither of its asset folders: `tool/sync_ui.sh --placeholder` puts the small
bridge-test page in `assets/ui/`, and `flutter analyze` warns until `assets/setup/` exists, which `tool/sync_setup.sh`
makes (for the analyzer alone an empty folder will do). Neither command needs Firebase settings. The setup scripts'
tests run `orbit-setup.sh` and `orbit-undo.sh` against a pretend TV, so they need no TV either.

## Contributing

Help is welcome: a report of how Orbit runs on your TV, a bug, an idea or code. Start with
[CONTRIBUTING.md](CONTRIBUTING.md); anything that changes a TV follows its safety rules. Everyone taking part follows
the [code of conduct](CODE_OF_CONDUCT.md). A security problem goes in private, as [SECURITY.md](SECURITY.md) says,
never in a public issue.

## Which TVs

| TV | What Orbit does |
|---|---|
| **Google TV, Android TV** (Sony, TCL, Xiaomi, Vu, Acer, Haier, Philips, Toshiba and more) | **All of Orbit OS**: Orbit Home, the ad apps switched off, backups, Live TV, and the phone remote |
| **Samsung** (Tizen), **LG** (webOS), **Roku**, **Amazon Fire TV** | **The phone remote** (since Orbit 1.6.0): arrows, OK, volume, typing, opening apps. Fire TV can also take Orbit Live TV |
| Hisense and Toshiba with VIDAA, Apple TV, JioTele OS and others | Not yet |

None of the second row's makes lets any app change the home screen or switch apps off, so there Orbit is a remote.
A few Google TVs switch their own home screen on again at every start (some Acer, Panasonic, Kalley and PRISM+ sets made by
MOKA), and an Android TV from before Google TV keeps its own in front: Orbit Setup says so before it changes anything, and the
phone is their remote.
The research behind this, with sources, is in [docs/every-tv.md](docs/every-tv.md).

## Tested on

| TV | System | Since |
|---|---|---|
| Xiaomi TV A Pro, model code MiTV-AXFU0 ([notes](devices/xiaomi-mitv-axfu0)) | Google TV 14 | November 2026 |

Tried it on another TV? A [TV report](https://github.com/shivamj56/orbit-os/issues/new?template=tv-report.yml) helps
the next person with the same set.

## Roadmap

The goal: anyone can put Orbit OS on their TV without a computer, a terminal or a line of code. The plan is in
[docs/roadmap.md](docs/roadmap.md).

- [x] **Orbit Setup from the phone**: install from the phone on the same Wi-Fi. Pictures show how to turn on
  developer mode; questions with big buttons decide what stays; one tap puts everything back (Orbit 1.3.0).
- [ ] **Orbit Setup on the TV itself**: the same pictures and questions on the TV, moved with the remote.
- [ ] **Setup without developer mode**: Orbit Home from the TV's own app store, with a guide on the TV. Built for Orbit 1.8.0;
  it opens once Orbit Home is published in Google Play ([docs/play-tv.md](docs/play-tv.md)).
- [ ] **First-run setup on the TV**: your name for the greeting, your email, and a code to pair your phone. No names built in.
- [ ] **One account on TV and phone**: sign in to Orbit with the same email and pair one or more TVs.
- [ ] **Any Android TV or Google TV**: a library of TV models that says what each built-in app does and whether it is safe to switch off.
- [x] **Every TV as a remote**: Samsung, LG, Roku, Fire TV and Google TV without Orbit OS, each with only the buttons
  it has (Orbit 1.6.0).
- [ ] **Wireless debugging**: Orbit Setup on Google TVs that offer only Android 11's paired debugging, not port 5555.
- [ ] **More TVs as a remote**: VIDAA (Hisense, Toshiba), Apple TV, JioTele OS, when people ask for them.
- [ ] **Tablets.**
- [ ] **Public release**: signed releases on GitHub, a demo video.

## Licence

© 2026 [Shivam Jha](https://github.com/shivamj56). Orbit OS is free software under the
[GNU General Public License v3.0 or later](LICENSE): you may use, study, share and change it, and a changed version
you share goes out with its source, under the same licence.

Some parts keep their own licences, all listed in [NOTICE.md](NOTICE.md):

- Fonts: Inter and Outfit (SIL Open Font License). Icons: Fluent Emoji (MIT) and Material Design icons (Apache 2.0).
- The website's React Bits components keep their MIT + Commons Clause licence and are not under the GPL.
- The GPL covers the code, not the Orbit OS name or icon: a fork that is published needs its own.

<p align="center">If Orbit helps you, a ⭐ helps others find it.</p>
