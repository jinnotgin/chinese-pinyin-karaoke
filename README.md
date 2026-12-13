# Pinyin K

A Vue 3 karaoke companion for Mandarin songs. Play music separately and use the app to follow the lyrics. Search and recording metadata come from [LRCLIB](https://lrclib.net/docs). No model, account or API key is required.

## Local development

Use Node 24 and npm. Run `npm ci`, then `npm run dev`. The service worker runs in the production build. Run `npm run build` and `npm run preview` to try offline mode on localhost. Firebase Hosting serves `dist`. Use HTTPS on a phone for installation and microphone features.

- `npm test` runs conversion, timing and fingerprint tests.
- `npm run test:browser` builds the PWA and exercises offline use and synthetic audio through Playwright. It uses installed Google Chrome by default. Set CHROME_CHANNEL=chromium to use a Playwright Chromium installation.

## Singing

- Try the original practice song or search for an artist or title. Existing links with `?song=ID` and `?q=QUERY` still work.
- Tap a line to start following from there, drag the timeline, or adjust by half a second. Scrolling manually suspends automatic scrolling until you tap Follow lyrics.
- For untimed lyrics, edit duration in seconds under Lyrics settings. Estimated timing uses line length. For precise timing, choose Tap to time, start the clock with the music, then mark each line as it begins. The final mark saves the timing on this device. Export LRC saves a local copy.
- The pencil enables per-character corrections. Enter a syllable with tone marks for conversion to other display modes. Standard 女 is nǚ. Keyboard mode removes diacritics, giving nu.
- Opened lyrics are cached in IndexedDB. Preferences, favourites, corrections, positions and timings use local storage. Removing a library entry clears its local data. Data is browser-specific and may be evicted. Previously opened songs from the old app need to be opened online once.
- Use Install app for native installation when offered or browser-specific directions. Allow the first online load to finish before going offline.

## Local processing

OpenCC creates a simplified copy for line-level pronunciation with pinyin-pro. The worker reads the complete @pinyin-pro/data dictionary (about 19 MB before transport compression), indexes phrases found in the song and exits after conversion. The original script remains available. Workbox precaches the dictionary and app. The glob override in package.json keeps the Workbox build dependency on a patched version.

Find my line is experimental. Select an audio file of the same recording, then tap Listen & sync. A six-second microphone sample is compared with the file using normalised spectral features. Audio is processed in memory and never uploaded. This cannot identify unknown songs. Repeated passages, pitch or tempo changes, other arrangements and loud vocals can prevent a reliable match. Use a line tap as a fallback.
