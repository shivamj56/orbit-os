# Orbit Home in Google Play

Orbit Home can also come from the TV's own app store. Then nobody needs developer mode: the TV shows a guide of its own
([phone/SPEC.md](../phone/SPEC.md), "Without developer mode"). This page is what that listing needs: the file, the forms,
and the answers, with the reason for each. It is a listing of its own, `dev.shiv.orbit.home`, beside the phone app's.

Google's pages, read on 30 December 2026: [AccessibilityService API](https://support.google.com/googleplay/android-developer/answer/10964491) ·
[prominent disclosure and consent](https://support.google.com/googleplay/android-developer/answer/11150561) ·
[form factors](https://support.google.com/googleplay/android-developer/answer/13295490) ·
[data safety](https://support.google.com/googleplay/android-developer/answer/10787469) ·
[tests for new personal accounts](https://support.google.com/googleplay/android-developer/answer/14151465) ·
[pictures for a listing](https://support.google.com/googleplay/android-developer/answer/9866151) ·
[TV app quality](https://developer.android.com/docs/quality-guidelines/tv-app-quality).

## The file

```bash
cd launcher && ./gradlew :app:bundlePlay        # app/build/outputs/bundle/play/app-play.aab
```

The build type `play` is the release with four differences:

- **Its key.** The TV apps that Orbit Setup installs are signed with a debug key, which Google Play refuses. This file has the
  phone app's upload key (`phone/app/android/key.properties`); Google then signs what TVs get with a key it keeps. So an
  Orbit Home from the store and one from the phone cannot go over each other. Orbit Setup sees where a TV's Orbit Home came
  from and leaves the store's one alone.
- **What it asks for** (`launcher/app/src/play/AndroidManifest.xml`): no location, no Bluetooth, no TV listings, no secure
  settings, no Yandex permission, and one accessibility service instead of two. Only `pm grant` over the debugging connection
  ever gave the first four; a TV from the store never had them. What is left is the network, and the question that takes Orbit
  off again.
- **Its start film** (`launcher/app/src/play/res`). The other one begins on the Google TV logo, where a Google TV's own start
  animation ends. A listing may not show another company's logo as its own, so the store's film starts out of black, on the S.
- **What it leaves out** (`launcher/app/src/play/res/values/keys.xml`): the words of any song and the cricket score (see *Data
  safety* below), and the buttons of one maker's remote. It takes only the buttons that its guide names.

`versionCode` goes up with every upload, and `TV_BUILD` in `phone/ui/src/setup/build.ts` with it (`tests/test_versions.py`).

## The accessibility service

Orbit Home is no accessibility tool: `isAccessibilityTool` is not set, and Google names launchers among the apps that are not.
Such an app may use the service when it says so inside the app, asks first, and declares it in Play Console.

**In the app** the second page of the guide is that disclosure (`SetupActivity`, step `HELPER`). It stands alone, comes before
the TV's Settings open, says everything the service sees and does and what leaves the TV, names the privacy policy, and goes on
only with "I agree". "Not now" leads to Orbit Home as an ordinary app; opening Orbit again shows the guide again. Somebody who
finds the switch in the TV's Settings first gets that page as well, and until the yes the service does nothing at all
(`SelfSetup.needsYes`). **Whoever changes what `HomeKeyService` sees or does changes that page, `home_key_description` in
`strings.xml`, the privacy policy and the answers below with it.**

**In Play Console** (App content › Accessibility), the form for apps that are no accessibility tool:

| Question | Answer |
|---|---|
| Why does your app need the API? | App functionality |
| Do you collect or share personal or sensitive data with it? | No, as in *Data safety* below: what the service sees (which app is open, and pictures of the screen while Help is open) goes only to the phones the person paired, over the home Wi-Fi, never to the developer or a third party |
| Link to a video | https://shivamj56.github.io/orbit-os-site/video/orbit-os-tv-accessibility.mp4, the video below |

What the service does, for the reviewer:

> Orbit OS is a home screen for Google TV. There the maker's home screen stays Android's Home whatever the person chooses, so
> the person switches on Orbit's accessibility service, after a disclosure in the app. It acts only by fixed rules, on what
> the person does or has set. The Home button opens Orbit, and Orbit opens when the TV's own home screen comes up. Each app
> gets back the volume the person gave it. A phone that was paired with a code on the TV can press, point and type. When Kids'
> time, which a parent sets with a PIN, is over, playback is paused and the screen is covered until the PIN. The TV goes to
> sleep when the person's timer ends. Clear all opens the page of each open app in the TV's Settings, behind Orbit's own
> screen, and presses Force stop and OK. Pictures of the screen are taken for the recent apps, for Orbit's own panels and,
> only while Help is open on the paired phone, for that phone; they are never saved. Where Android lets the person choose the
> home screen, Orbit uses that instead (the Home role).

**The video**: at most a minute and a half, on a TV or in Google's own Google TV emulator, with captions.

1. Orbit OS is opened from the TV's own page of its apps.
2. *Set it up*. The disclosure stays on the screen for eight seconds, long enough to read.
3. *Not now*: Orbit Home opens without the service. Back to the TV's apps, Orbit OS again: the disclosure is there again.
4. *I agree*, *Open Settings*, Accessibility, Orbit OS, Enable, and the TV's own question. Orbit comes back by itself.
5. *Press Home on your remote*: "It works".
6. The six digits on the TV pair a phone.
7. The TV's Settings are opened, Home is pressed, and Orbit Home comes. The phone then moves the TV's focus.

## Data safety

The form itself says what counts (read in Play Console on 31 December 2026): "'Collected' means data that is transmitted off the
user's device, either to you or a third party." What goes between the TV and the paired phone over the home Wi-Fi reaches
neither, so it does not count, as in the phone app's form. The privacy policy tells about it all the same.

| Question | Answer |
|---|---|
| Does your app collect or share any of the required user data types? | No |

The store's Orbit Home has no server, no SDK of another company and no account, and tells nobody what is watched or pressed. It
has no city for the weather and may not read the TV's place, and `src/play` switches off the two things that Orbit Home itself
looks up: the words of any song (`song_words`, from LRCLIB) and the cricket score (`cricket_score`, from ESPNcricinfo's feed).
Nobody has settled whether an app may show either source, and a store would rate the app by what any song's words may say. The
TV tells the phone that it has no cricket, and the Hanuman Chalisa keeps its words: they are the app's own.

**One request is left**, and only once the person has allowed notification access: the picture of what is playing. An app that
gives no picture but its web address (YouTube does) has it loaded from there, for the recent videos on Home and for the Control
Center (`RecentVideos.download`, `PanelMedia.download`). It is a plain request to the address that the playing app published
itself, with nothing about the person in it. The privacy policy names it. Google's page (read on 31 December 2026) does not say
whether such a request counts, and none of the form's types of data describes it: what plays in another app is no action in
Orbit. So the answer is No. Whoever wants that beyond doubt switches these two downloads off in `src/play` as well.

If a TV from the store can one day be linked to an account (that takes the Firebase project in its theme, `orbit_api_key`, which
today only a computer puts there), the form changes with it: App activity › Installed apps and Other actions, Photos (pictures of
the TV's screen while Help is open), and Personal info › Email address and User IDs, with
https://shivamj56.github.io/orbit-os-site/delete-account.html for the deletion.

## The other forms

| Form | Answer |
|---|---|
| Privacy policy | https://shivamj56.github.io/orbit-os-site/privacy.html, the text of [privacy.md](privacy.md) since 31 December 2026 |
| Sign-in details (once App access) | Yes, a part needs another device, and no account: name it "No account: how to test with a phone" and write how. On the TV: Orbit OS, *Set it up*, *I agree*, the switch in Settings › Accessibility. The phone's features: the free phone app on the same Wi-Fi, the TV's six digits, no sign-in. Without a phone, `http://<the TV's address>:8090` in a browser has the keys, typing, volume and apps, but not messages, Kids' time or Help |
| Ads | No |
| Content rating | All other app types. Nothing rated in the package. People can send each other content: yes (a paired phone puts a message or a photo on the TV); it is not the main content, nothing is public; users can be blocked: yes (Control Center › Orbit › *Remove all phones*); no reporting, no moderation; limited to invited people: yes (the TV's code). Online content: yes (the Bhakti corner opens YouTube), with nothing violent, sexual, offensive or about drugs in it. All the rest: no. The result on 31 December 2026: 3+, Everyone, with "Users interact" |
| Financial features, Health | None. Both forms have to be sent all the same, for every app |
| Package name | `dev.shiv.orbit.home` has been on TVs since November 2026 with another key (Orbit Setup's). Play may ask for a proof that the key is yours: an APK signed with the key in `ANDROID_USER_HOME` (docs/build-and-install.md) |
| Target audience | 18 and over: it is for whoever looks after the family's TV. Kids' time is a parent's tool, not content for children |
| Category | Personalisation |
| Countries | as for the phone app |

**Android TV** is a form factor to add: Test and release › Advanced settings › Form factors › Add form factor › Android TV,
upload the TV screenshots, then opt in there and agree to the review policy. Google then checks the TV app quality rules as
well: everything works with the D-pad, a banner of 320 x 180 with the app's name, no touch screen asked for.

Gone through on 31 December 2026, version 3.7.1: Back leaves Orbit where it was opened like an app, and stays where Orbit is the
person's home screen; only the guide keeps the screen on, and only for a while; there is no native code, so 64 bit and 16 KB
pages are no question. On a TV with 1 GB an app may take 280 MB. In Google's emulator Orbit Home takes 95 to 175 MB, by how
one counts the files it shares with other apps, without the graphics memory, which the emulator does not tell. Two things a
reviewer may ask about: the Control Center and a phone's message are drawn over the app that is open (rule TV-TR), and a link
that a paired phone sends opens in whatever app on the TV takes it (TV-WB).

**A test first.** Personal developer accounts made after 13 November 2023 have to run a closed test with at least 12 testers for
14 days in a row before an app goes to production. An organisation's account does not have to.

## Pictures and words

| What | Size |
|---|---|
| TV banner | 1280 x 720, no transparency |
| TV screenshots | 1920 x 1080, at least one |
| Icon, feature graphic | 512 x 512, 1024 x 500, as for the phone app |

Pictures show neutral apps, never another company's names or art.

## After it is published

Nothing has to be switched on. The phone app asks Google Play's public page whether `dev.shiv.orbit.home` is there
(`phone/app/lib/setup/store_check.dart`) and from then on offers "Set it up without developer mode". This takes Orbit 1.8.0
or later on the phone.
