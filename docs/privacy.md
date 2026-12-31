# Orbit privacy policy

Effective 31 December 2026. This covers Orbit, the phone app of Orbit OS (on Android the package `dev.shiv.orbit`, on
iPhone the app `dev.shiv.orbit`), and Orbit Home, its app for the TV (`dev.shiv.orbit.home`), and what they do with your
data. Orbit is made by one developer, Shivam Anil Jha.

This policy is published at https://shivamj56.github.io/orbit-os-site/privacy.html. Orbit links to it from Settings › About,
and Orbit Home gives its address where it asks about its helper, and in the Control Center under Orbit.

The short version: Orbit keeps what it needs to be your TV's remote on your phone. When you link your TV for use away
from home, commands and the TV's replies pass through Google's Firebase. When you make a backup, it goes into your own
Google Drive. Orbit has no analytics and no ads, and nothing is sold.

## What stays on your phone

- **Your Google account's name and email address**, when you sign in with Google, or on an iPhone **the name and
  email address Apple shares** when you sign in with Apple (Apple lets you hide your email behind a private relay
  address). Firebase Authentication keeps them on the phone so you stay signed in. Orbit shows your email in Settings.
- **Your TV**: its name, its address on your home Wi-Fi, and the pairing token the TV gave this phone. The token is
  encrypted with a key held in your phone's Android Keystore (on an iPhone, its Keychain).
- **What Orbit Setup changed on each TV it set up**: the undo record (which apps it switched off, the TV's own home
  screen, its accessibility and screensaver settings, and which of Orbit's apps it installed), the TV's model and
  Android version, and the list of apps on the TV that setup read. This is what lets Orbit put a TV back.
- **Pictures of your TV's apps** (their icons), kept in the app's cache so the remote opens quickly.
- **Your settings** in Orbit (the feel of the buttons, the volume keys, the pointer speed), whether demo mode is on, the
  name you put under messages to the TV, and the PIN of Kids' time, so that you need not type it each time.

None of this leaves the phone except as described below. Android's cloud backup and device-to-device transfer are
switched off for Orbit, so it is not copied to Google's backups or to a new phone.

## On your home Wi-Fi

To find your TV, Orbit listens for the TV's own announcements on your Wi-Fi and checks the addresses of your local
network for the ports that TVs answer on. It then talks to the TV directly over your home network: the buttons you press, what is
playing, app pictures, and in Help mode pictures of the TV's screen. This stays inside your home network and is not
stored anywhere else. It is plain HTTP inside your network; the TV only answers phones that are paired with it.

What you choose for your TV is kept on the TV itself: a message until it was shown, the photo behind Home, the name it
greets, the teams for the cricket score, and for Kids' time the limits, the minutes watched today and the PIN (as a hash).

**A photo for your TV's home screen**: your phone's own picker shows your pictures and gives Orbit only the one you
choose. Orbit makes it smaller, leaves out where and with what it was taken, and sends it straight to your TV over your
Wi-Fi. It never goes through a server, also when you use Orbit from anywhere.

When Orbit Setup puts Orbit OS on a TV, the phone uses the TV's own debugging connection (after you press Allow on the
TV). It reads the TV's list of apps and model, and sends the setup files; the TV keeps its own copy of the undo record.

## Orbit Home, the app on your TV

Orbit Home is the part of Orbit OS that runs on a Google TV or Android TV. Orbit Setup puts it there from your phone, or you
install it from the TV's own app store.

- **Its helper is an Android accessibility service.** It runs only once you have agreed to it: on the TV, where the app first
  says what it does and you then switch it on in the TV's Settings, or in Orbit Setup's plan on your phone. The helper
  sees which buttons you press on the remote, which app is open, and the buttons and text boxes on the screen, so that
  Home opens Orbit and the phones you pair can press, point and type. It opens Orbit when the TV's own home screen comes
  up, keeps each app at the volume you gave it, covers the screen when Kids' time is over, puts the TV to sleep when
  your timer ends, closes apps when you press Clear all, and takes pictures of the screen for the recent apps, for
  Orbit's own panels and, while Help is open on your phone, for that phone. The TV never saves these pictures.
- **Notification access** is a second switch, and your choice. With it your phone can show what is playing, and the TV your
  apps' notifications. The notifications stay on the TV. So does the list of what played lately, which takes you back to it.
- **What leaves the TV**: what the phones you paired ask for (above, and through Firebase below). When you open the lyrics of
  a song, its title and artist go to LRCLIB (`lrclib.net`), which finds the words. For the weather the TV asks Open-Meteo
  (`open-meteo.com`) about the city you set, or, on a TV that was set up from a phone, about the last place that TV knows of
  itself, both rounded to about a kilometre. An Orbit Home from the TV's app store never uses the TV's place. Pictures of films
  you did not finish come from the addresses that your TV's own apps give for them.

To take it off, use Settings › Take Orbit off this TV or Undo Orbit OS on this TV in the phone app, or uninstall Orbit OS in
the TV's Settings, under Apps. What it kept on the TV goes with it.

## Speaking to your TV

When you tap the microphone, your phone turns what you say into words, with the speech recognition it already has: on
Android in its own window (Google's on most phones), on an iPhone Apple's, after asking you for the microphone and for
speech recognition. That service may send the sound to its maker, under its own terms. Orbit does not get or keep the
sound on Android, and never keeps it on an iPhone. It reads the words on your phone, does what they say, and forgets them;
words that are no command go to your TV as a search.

## The cricket score

If you choose a team, your TV reads the live scores from ESPNcricinfo's public feed (`static.cricinfo.com`). Like any
website, that server sees your home's internet address. Orbit sends it nothing else, not even which team you chose.
Without a team, it reads them only while you look at the matches on your phone.

## Through Firebase, while your TV is linked

If you sign in (with Google, or on an iPhone with Apple too) and link your TV, so that Orbit works away from home, the
phone and the TV talk through Google's Firebase Realtime Database (in Singapore). Under your account, and readable and
writable only by your account:

- **Commands and replies**: each button press, message or request on its way to the TV, and the TV's answer. The TV deletes a
  command once it has answered it, and the phone deletes the answer once it has read it.
- **Your TV's name, when it was last online, and what it is doing** (the app in front, what is playing and the
  volume), so the remote can show it.
- **That the phone is watching**: a timestamp every few seconds while Orbit is open and using this way.
- **Help mode's screen pictures**: while you have Help open, the TV sends pictures of its screen (menus and apps; video
  shows grey or black). They are deleted when help ends. While help is on, the TV shows a note at the top of its screen
  saying that someone can see it.

Linking uses a short code the TV shows: the phone writes a Google sign-in token (or Apple's, for an Apple account) to
that code once, and the TV deletes the code when it has used it. Unlinking the TV in Settings removes its link.

Firebase is a Google service; Google processes this data for Orbit under Google's terms.

## When you sign in with Google

Google's own sign-in part does the signing in, under Google's privacy policy (https://policies.google.com/privacy). By
Google's own account it may collect, besides the name, email address and id of the Google account you choose: a phone
number, an identifier for the phone, how the sign-in is used, and the phone's IP address, which tells roughly where a
phone is and helps against fraud. Orbit gets only the name, the email address and the account's id. On an iPhone you can
sign in with Apple instead, and on your home Wi-Fi Orbit works without signing in at all.

## In your Google Drive

If you make a backup (at the end of Orbit Setup, or in Settings › This TV › Back up), Orbit saves one small file
(about 6 KB) in your own Google Drive, in the hidden app folder that only Orbit can see (Google calls it
`appDataFolder`). Orbit asks Google for access to that folder only (`drive.appdata`); it cannot see or change anything
else in your Drive. A backup holds the undo record, your TV's name, address, model and Android version, the date, the
list of apps on the TV and which were switched on, and the TV's own home screen, accessibility and screensaver
settings. Settings › Backups lists your backups, can put a TV back from one, and can delete them. The backup counts
towards your Google storage like any file. With an Apple account, Google's own sheet asks the first time which Google
account's Drive keeps your backups.

## What Orbit does not do

- No analytics, no crash reporting service, no advertising, and no tracking of any kind. (What Google's sign-in part
  notes for Google is above.)
- Your data is never sold, rented or shared with anyone for marketing.
- On your phone Orbit does not use your location, contacts or camera. (A TV's own place, for the weather, is above.) The
  microphone is used only while you speak to your TV (above).

## Delete your data

### Deleting your account and data

In the app: open **Settings**, go to **Your account** (called **From anywhere** where Orbit reaches the TV away from home),
and tap **Delete my Orbit account**. The next screen says
exactly what goes. With **Also delete my TV backups from Google Drive** left on, Orbit:

1. deletes every Orbit backup in your Google Drive;
2. asks your linked TV to unlink, then deletes everything Orbit's cloud keeps under your account (the TV's link and
   name, what it last said, commands on their way, and Help mode's pictures);
3. deletes your Orbit account from Firebase Authentication (Google may ask you to choose your account again first;
   for an Apple account, Apple asks you to confirm, and Orbit asks Apple to stop Sign in with Apple for Orbit);
4. removes Orbit's access to your Google account, and signs you out.

Nothing on your TV changes: Orbit OS stays on it and keeps working on your home Wi-Fi.

Or email the developer at heyshivm2002@gmail.com from the account's address; we delete within 30 days. The same steps
are on the web at https://shivamj56.github.io/orbit-os-site/delete-account.html.

### Other data

- **On the phone**: Settings › Forget this TV removes the saved TV and its pairing token. Uninstalling Orbit removes
  everything Orbit keeps on the phone, with one exception: an iPhone itself keeps an app's Keychain (the saved TV and its
  token, the sign-in, and the keys a TV knows the phone by) for when the app is installed again. To leave nothing there,
  forget the TV and sign out before you delete Orbit.
- **The link to your TV**: Settings › From anywhere › Unlink TV.
- **Backups one by one**: Settings › Backups, then the bin next to a backup. You can also delete all of Orbit's hidden
  data from Google Drive on the web: Settings › Manage apps, then Options next to Orbit, then Delete hidden app data.
- **Access to your Google account**: you can remove Orbit at any time at myaccount.google.com › Security › Your
  connections to third-party apps and services. **Sign in with Apple**: on an iPhone, Settings › your name › Sign in
  with Apple › Orbit › Stop Using Apple ID.
- **On the TV**: Settings › Undo Orbit OS on this TV puts the TV back the way it was and takes Orbit's apps off it. On a TV
  that was set up from its own app store, Settings › Take Orbit off this TV does it.

## Children

Orbit is a remote for a family's TV and is not directed at children under 13. It does not knowingly collect data
about children. Kids' time, which limits how long the TV is watched, counts minutes on the TV itself, for whoever
watches; nothing about it leaves your TV and your phones.

## Changes

If this policy changes, the new version is published here with a new date, and Orbit's release notes say so.

## Contact

Questions, or anything that looks wrong: open an issue at https://github.com/shivamj56/orbit-os-site/issues (Settings ›
About › Report a problem). For deleting your account and data you can also email heyshivm2002@gmail.com.
