# Changelog

## 1.0.3
- **Control pause** (optional, off by default): a short, gentle breath-hold test from the Buteyko breathing method.
  Switch it on in **Settings → Options → Control pause**, then take one **any time** from the home screen (no strap
  needed), **before and after a breathing session** (a switch on the Breathe screen; the result shows the change), and,
  if chosen, **after the morning reading** (never during it; after a standing test, sit down first; never after a spot
  check). Only the morning ones count towards your usual value and trend; any-time ones are kept, shown as faint marks
  in Trends, and never counted. A short safety note comes before the first one. During the hold the screen shows no seconds, only a
  still circle, and the whole screen is the Stop button: stop at the first definite urge to breathe, not as long as you
  can hold. Then: "Was your first breath in calm?" A result held too long is kept but left out of your usual value
  (the median of your last 7 calm results) and the trend. Holds under 3 seconds don't count; a hold stops by itself at
  2 minutes. The result shows your time, your usual and a training guide used by breathing teachers (not a health
  measure); **Trends** charts it beside HRV and resting heart rate. It is saved with the reading, in **Save all**, a
  single reading's file and the spreadsheet, and read back on import (older files import as before).
- **Your nervous system** on the result of each clean morning reading, once your baseline is ready: how active your
  **rest-and-recover** (parasympathetic) side is compared with your usual, a hint about the **fight-or-flight**
  (sympathetic) side from your resting heart rate, and a line on the balance between them. HRV shows the
  rest-and-recover side well; nothing from heartbeats shows the fight-or-flight side reliably, and the page says so.
  The explanations, the standing test and the manual describe the two sides too.
- **Licences** screen (Settings → About): every component built into the app, with its full licence text; the Android
  app's own components in a section of their own. Also as `licences.txt` and `licences-android.txt` beside the page.
- In LINE's built-in browser (which can't connect to a strap or save files), a banner offers to open Still Point in
  the phone's own browser.
- Release workflow: an old test pre-release and its tag are removed safely before a new one is published.

## 1.0.2
- The web version points to the Android app: a quiet "Also available as an Android app →" link at the bottom of the
  home screen, and an **Android app** button in Settings → About (neither shows in the Android app itself).
  **Check for updates** in About now shows only in the Android app, as intended.
- New thank-you line: "No ads, no tracking. If you find this app useful, please consider making a small donation to
  help fund development. Thank you!" After 20, 50 and 100 saved readings and completed breathing sessions, a small
  card on the home screen asks the same; **Not now** hides it until the next milestone, and it never appears again
  after Ko-fi is tapped.
- Imports and exports are more careful: a name in the spreadsheet (CSV) export can no longer act as a spreadsheet
  formula, an imported reading must have one of the app's own positions, and an Elite HRV zip is unpacked only up to
  a sensible size.
- Release and Android hardening from a security review: signing in a separate, approval-gated step; unused file
  sharing removed; saving writes only to the place you chose; the build tool's download is checked against its
  checksum.

## 1.0.1
- Links open in the same tab.
- Readings, sessions, trends and strap details are marked so a browser's Translate button leaves them out
  (translation sends the page's text to an online service). New Privacy section in the manual, which also
  explains that opening the web app is an ordinary website visit.
- **New home:** the website moved to Cloudflare Pages, with stricter security headers: no other site can show
  the app inside its own page, and browsers always use HTTPS.
- Shorter thank-you line at the bottom of the start screen.

## 1.0.0
- **Any standard Bluetooth chest strap** now works, not just the Polar H10: Garmin HRM-Dual/Pro, Wahoo TICKR, Coospo,
  Magene, Decathlon and others that send beat-to-beat intervals. Devices that send heart rate only (often watches) are
  recognised and can't start a reading. Each reading saves the strap's model, and Trends points out when your baseline
  mixes straps.
- Breathing chimes are scheduled a moment ahead and allow for the phone's audio delay, so each one sounds exactly as the
  circle turns; chimes still due when you end a session early are cancelled.
- First public release, with the **Android app** alongside the web app. Download, install guide and checksums:
  https://stillpoint.anonacondacodelab.com/android.html
- Android app: readings, breathing sessions and chimes keep going with the screen off; no internet permission at all;
  **Check for updates** in Settings → About; links open in your browser or mail app.
- Contact address (hello@anonacondacodelab.com) and source-code link in Settings → About, the manual and the README.
- Source code published at https://github.com/Anonaconda-CodeLab/still-point. Releases are built from tagged source by
  GitHub Actions, with the APK's SHA-256 checksum and the signing certificate's fingerprint in every release.

## 0.7.0
- **Sleep aids** in the tags (herbal or other), compared with your HRV like the other tags.
- Unsaved readings and sessions keep **Save** and **Discard** pinned at the bottom of the screen.
- Session buttons stay clear of Android's navigation bar.

## 0.6.1
- A thank-you note with a Ko-fi link at the foot of the home screen; link previews and search-engine pages.

## 0.6.0 and earlier
- Morning readings with a personal baseline, the standing test, breathing guide and resonance test, open sessions,
  trends with commentary, tags and sleep, training guidance, weekly summary and Elite HRV import.
