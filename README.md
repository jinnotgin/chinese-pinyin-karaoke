# Pinyin K

A Vue 3 karaoke companion for Mandarin songs. Play music separately and use the app to follow the lyrics. It combines a local [MusicBrainz](https://musicbrainz.org/) catalogue with [iTunes Taiwan](https://itunes.apple.com/) for online song discovery and [LRCLIB](https://lrclib.net/docs) for recordings and lyrics. No model, account or API key is required.

## Local development

Use Node 24 and npm. Run `npm ci`, then `npm run dev`. The service worker runs in the production build. Run `npm run build` and `npm run preview` to try offline mode on localhost. Firebase Hosting serves `dist`. Use HTTPS on a phone for installation.

- `npm test` runs search, recording and artwork matching, conversion, timing and theme tests.
- `npm run test:browser` builds the PWA and exercises merged search, cached artist titles, artwork, playback and offline use through Playwright. It uses installed Google Chrome by default. Set CHROME_CHANNEL=chromium to use a Playwright Chromium installation.

## Singing

Open Settings from Home or the player to change colours, character script, pinyin and text size. Simplified Chinese is the default for titles, artist names and lyrics. Valid changes save automatically.

- Type an artist or title and choose an inline suggestion. Use the arrow keys and Enter to select with a keyboard. The original practice song remains available at `?song=0`. Existing links with `?song=ID` and `?q=QUERY` still work.
- Tap a line to start following from there, drag the timeline, or adjust by half a second. Scrolling manually suspends automatic scrolling until you tap Follow lyrics.
- In Settings → Lyrics, **Show lyrics early** moves the highlight and scrolling ahead by 0.5 seconds by default. Choose Off for exact timing. The lead is capped at half the time between lines and does not change tap-to-sync, manual timing or exports.
- For untimed lyrics, edit duration in seconds under Song timing. Estimated timing uses line length. For precise timing, open Song timing and choose Tap to time, start the clock with the music, then mark each line as it begins. The final mark saves the timing on this device. Export LRC saves a local copy.
- The pencil enables per-character corrections. Enter a syllable with tone marks for conversion to other display modes. Standard 女 is nǚ. Keyboard mode removes diacritics, giving nu.
- Opened lyrics are cached in IndexedDB. Preferences, favourites, corrections, positions and timings use local storage. Home shows the six most recently opened songs. Choose **See all** to manage the full history. Removing a song from Recent deletes its offline copy and edits unless it is in Favourites. Filter Favourites by song, artist or pinyin. Unhearted songs stay visible until you leave the page, so you can heart them again. If a song is then absent from both lists, its data is cleared. Data is browser-specific and may be evicted. Previously opened songs from the old app need to be opened online once.
- Use Install app for native installation when offered or browser-specific directions. Allow the first online load to finish before going offline.

## Search and covers

Try `long juan Feng jay Chou`, `lonjuanfeng`, `ljf`, `Wu ding` or `Jj Lin`. The local catalogue combines [MusicBrainz artist snapshots](catalog/artists.json) with a curated selection of Mandopop, soundtrack songs and karaoke favourites. Search duets by either singer, for example `蔡卓妍 小酒窝` or `Jolin Tsai 今天你要嫁给我`. It normalizes Simplified and Traditional Chinese and accepts pinyin with spaces, tone marks or tone numbers. Typo matching allows one edit from five characters and two from nine. Short queries, homophones and characters with several readings can produce ambiguous results.

- Tap a song to open it. Pinyin K checks for a saved version, then a bundled LRCLIB recording ID. For unmapped titles it searches by title and artist, then tries simpler queries and alternate script. Only an exact normalized title and artist or alias can open automatically. Synced lyrics and close durations rank higher. Uncertain matches are offered for manual selection.
- Use **Versions** beside the artist in the player to switch recordings. Successful choices and lyrics stay on this device. If the request fails you can close the dialog and keep singing. Offline search offers saved recordings.
- Search shows local matches immediately. After a 500 ms pause, online searches send the query to Apple’s iTunes Search API (Taiwan storefront). A tab caches results in memory for 15 minutes and limits requests to 18 per minute. If iTunes returns no titles, fails or hits this limit, the app searches LRCLIB directly and tries the alternate Chinese script when needed. Offline search stays local.
- Selecting an iTunes title searches LRCLIB by title and artist. The app uses v2 summaries for discovery and falls back to v1 on request errors. Only LRCLIB IDs open lyrics. An iTunes result does not guarantee lyrics are available. The Versions dialog uses v1 to compare lyrics across recordings.
- Known cover mappings use MusicBrainz release groups. Other album lookups require an exact normalized album and artist credit or alias with a single matching release group. Searches with more than 25 release candidates are skipped. The app requests [Cover Art Archive](https://coverartarchive.org/) 250px thumbnails only when a song opens in the player. Search and library rows read cached artwork only. IndexedDB stores thumbnails by release group for offline use. New downloads are converted to WebP at 85% quality when supported and smaller. The 50 MiB cache evicts non-favourite albums first, oldest access first within each group. If only favourite covers remain, a new non-favourite displays without being cached. Missing, ambiguous or unavailable covers use generated art.
- MusicBrainz requests run serially with a 1.5 second interval and a cooldown on throttling or server errors. Web Locks and local storage coordinate tabs where supported. Album matches are cached for 30 days and misses for one day. Artwork lookups may send artist and album names to MusicBrainz and release group IDs to the archive.

### Refreshing the starter catalogue

Each line in `catalog/songs.txt` contains an artist, an alias and a space-separated selection of titles separated into fields with pipes. For a duet, add a line to [catalog/duets.txt](catalog/duets.txt) using `primary artist|title|second artist|second artist alias`. The primary artist and title must already exist in the catalogue. The credit is specific to that song and keeps the original catalogue key for saved choices.

Run `npm run catalog:match` to look up new selections. The script stores only recording IDs and rounded durations for synced exact matches. A null entry leaves resolution to live search. Remove an entry to recheck it. Review matches before committing, since releases and timing can differ.

The static build uses checked-in title and duration snapshots. To update them, edit `catalog/artists.json` (MusicBrainz artist ID, name, English name, optional aliases) and run `npm run catalog:refresh` from the project root. To refresh just one or two artists, pass their registered names, aliases or IDs, for example `npm run catalog:refresh -- 陶喆 "Hebe Tien"`. Requests run one at a time with a five-second pause and exponential backoff on transient failures.

The importer pages through MusicBrainz recordings and atomically replaces each completed artist file in `catalog/titles`. It keeps Han-only titles of 1–22 characters and excludes common behind-the-scenes and radio extras. Confirm the artist ID against aliases and known titles, especially for artists who share a name. Review the diff and any failures before committing. Keep the curated LRCLIB IDs in `catalog/picks.json` and corresponding release group IDs in `src/musicbrainz.ts` under manual review. Run both test commands after changes. Refreshing requires network access and is separate from the hosting build.

## Local processing

OpenCC creates a simplified copy for line-level pronunciation with pinyin-pro. The worker reads the complete @pinyin-pro/data dictionary (about 19 MB before transport compression), indexes phrases found in the song and exits after conversion. The original script remains available. Workbox precaches the dictionary and app. The glob override in package.json keeps the Workbox build dependency on a patched version.

## Production

Cloudflare Pages builds `main` automatically at https://pinyink.pages.dev. For Firebase Hosting, run `npm run build` and then `npx firebase-tools deploy --only hosting` to publish the same build to both https://chinese-karaoke-lyrics.web.app and https://pinyink.web.app. Each origin has its own offline library and settings.
