# Pinyin K

A Vue 3 karaoke companion for Mandarin songs. Play music separately and use the app to follow the lyrics. Search and recording metadata come from [LRCLIB](https://lrclib.net/docs). No model, account or API key is required.

## Local development

Use Node 24 and npm. Run `npm ci`, then `npm run dev`. The service worker runs in the production build. Run `npm run build` and `npm run preview` to try offline mode on localhost. Firebase Hosting serves `dist`. Use HTTPS on a phone for installation.

- `npm test` runs conversion, timing and theme tests.
- `npm run test:browser` builds the PWA and exercises playback and offline use through Playwright. It uses installed Google Chrome by default. Set CHROME_CHANNEL=chromium to use a Playwright Chromium installation.

## Singing

Open Settings from Home or the player to change colours, character script, pinyin and text size. Simplified Chinese is the default for titles, artist names and lyrics. Valid changes save automatically.

- Type an artist or title and choose an inline suggestion. Use the arrow keys and Enter to select with a keyboard. The original practice song remains available at `?song=0`. Existing links with `?song=ID` and `?q=QUERY` still work.
- Tap a line to start following from there, drag the timeline, or adjust by half a second. Scrolling manually suspends automatic scrolling until you tap Follow lyrics.
- In Settings → Lyrics, **Show lyrics early** moves the highlight and scrolling ahead by 0.5 seconds by default. Choose Off for exact timing. The lead is capped at half the time between lines and does not change tap-to-sync, manual timing or exports.
- For untimed lyrics, edit duration in seconds under Song timing. Estimated timing uses line length. For precise timing, open Song timing and choose Tap to time, start the clock with the music, then mark each line as it begins. The final mark saves the timing on this device. Export LRC saves a local copy.
- The pencil enables per-character corrections. Enter a syllable with tone marks for conversion to other display modes. Standard 女 is nǚ. Keyboard mode removes diacritics, giving nu.
- Opened lyrics are cached in IndexedDB. Preferences, favourites, corrections, positions and timings use local storage. Home shows the three most recently opened songs. Choose **See all** to manage the full history. Removing a song from Recent clears its local data. Removing it from Favourites keeps the offline copy and edits. Data is browser-specific and may be evicted. Previously opened songs from the old app need to be opened online once.
- Use Install app for native installation when offered or browser-specific directions. Allow the first online load to finish before going offline.

## Local processing

OpenCC creates a simplified copy for line-level pronunciation with pinyin-pro. The worker reads the complete @pinyin-pro/data dictionary (about 19 MB before transport compression), indexes phrases found in the song and exits after conversion. The original script remains available. Workbox precaches the dictionary and app. The glob override in package.json keeps the Workbox build dependency on a patched version.

## Production

Cloudflare Pages builds `main` automatically at https://pinyink.pages.dev. For Firebase Hosting, run `npm run build` and then `npx firebase-tools deploy --only hosting` to publish the same build to both https://chinese-karaoke-lyrics.web.app and https://pinyink.web.app. Each origin has its own offline library and settings.
