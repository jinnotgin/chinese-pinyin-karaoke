# Pinyin K landscape promo

The v14 generator renders the 32-second film from the app, Three.js scene and original FluidSynth score. It does not read a previous video, a saved browser profile or pre-recorded screen footage.

## Setup

Run from the repository root. The tested environment uses macOS with Avenir Next and PingFang SC, Google Chrome, Node 24, Python 3.11, and FFmpeg with ffprobe, libx264 and AAC. The app's Playwright dependency launches the installed Chrome. Other font or browser versions may change the rendered frames.

```sh
npm ci
npm ci --prefix promo/generator
python3.11 -m venv promo/.venv
promo/.venv/bin/python -m pip install -r promo/generator/requirements.txt
```

## Render

```sh
PYTHON="$PWD/promo/.venv/bin/python" npm run render --prefix promo/generator
```

The build checks both outputs for the expected resolution, 960 frames and 32 seconds of H.264 video and AAC audio. Successful builds replace only the two files below. Existing masters directly in the promo folder stay untouched.

- `exports/Pinyin-K-v14.mp4` is the 1920 × 1080 master.
- `exports/Pinyin-K-v14-Share.mp4` is the 1280 × 720 copy.

The first run downloads [GeneralUser GS by S. Christian Collins](https://github.com/mrbumpy409/GeneralUser-GS) at a pinned revision and [the timed lyric record for 菊花台](https://lrclib.net/api/get/8328220). The generator verifies the SoundFont and synchronized lyrics by SHA-256. Both inputs stay in the ignored `.cache` directory. If the upstream lyrics change, review their timing before updating the checksum and demo cues. FluidSynth's WebAssembly build can print file-test stub messages when loading the bank. The score checks that each instrument produces a signal.

## Edit the film

- `generator/handoff.js` draws the 3D scene, camera, mascot, titles and phone. `generator/qr.png` links to https://pinyink.itsjin.com/.
- `generator/capture.mjs` records a fresh app build at triple resolution in a temporary Chrome profile. It seeds four recent songs, types the search, and taps the chorus. Only the demo response splits the longer phrases and accelerates four lyric changes to 1.25-second intervals. The app and the cached lyric source are unchanged.
- `generator/render.mjs` maps the capture to the phone and sends 30 frames per second to FFmpeg. Chrome animates the UI in real time, so the exact frames during scrolling can vary between builds.
- `generator/score.py`, `generator/overture.py` and `generator/fluid.cjs` arrange and render the instrumental. The 120 BPM tempo and pinyin reveal cue are in `generator/cue.json`.
- `generator/build.mjs` builds the current app into a scratch directory with the original demo's footer revision, runs the capture and export, then removes the transient files.

Keep generated media and downloaded SoundFonts outside Git. For distribution, attach the finished MP4s to a release or copy them to separate storage.

## Optional v15 music review

After rendering v14, run these commands from the repository root to reuse its picture. The [菊花台 chorus](https://jianpu.space/zh-tw/songList/78) is arranged for the mascot reveal and the accelerated phone highlights. Music permissions for public use have not been verified.

```sh
(
  set -e
  cd promo/generator
  ../.venv/bin/python score.py ../.cache ../.cache --chrysanthemum
  cd ../exports
  ffmpeg -i ../.cache/score.wav -af volume=-2.4dB -c:a aac -b:a 256k -movflags +faststart Pinyin-K-v15.m4a
  for suffix in '' '-Share'; do
    ffmpeg -i "Pinyin-K-v14${suffix}.mp4" -i Pinyin-K-v15.m4a -map 0:v -map 1:a -c copy -movflags +faststart "Pinyin-K-v15${suffix}.mp4"
  done
)
```

## Three automatic lyric changes

Both review cuts introduce the instrumental hook during “You know the beat” and render new app footage. The v17 cut runs 39 seconds. It follows the original paired lyric timestamps in the phone demo and estimates each internal split from the melody. Only the steady phone shot gets extra time. The v16 comparison runs 32 seconds, with roughly 1.67 seconds between changes. Each command writes a separate master and share copy in `promo/exports`. The default build still renders v14.

```sh
PYTHON="$PWD/promo/.venv/bin/python" npm run render --prefix promo/generator -- --v17
PYTHON="$PWD/promo/.venv/bin/python" npm run render --prefix promo/generator -- --v16
```

The v18 review cut uses the v17 timing. The opening hook plays once. Harp and piano follow the tile landings, and the vocal melody continues with the tapped line. To render both sizes, run the following from the repository root.

```sh
PYTHON="$PWD/promo/.venv/bin/python" npm run render --prefix promo/generator -- --v18
```

## Two automatic lyric changes

The 35.5-second v19 cut uses the same playback speed as v18. Guitar and strings introduce the song, the piano enters during the speaker shot, and the flute joins at the tap. The last highlighted line stays visible until the phone turns. The capture timing changes only in the isolated demo.

```sh
PYTHON="$PWD/promo/.venv/bin/python" npm run render --prefix promo/generator -- --v19
```

The 35.5-second v20 cut uses a repeated D on electric piano for the opening and saves the song melody for the lyric tap. To rebuild it, use the v19 command with `--v20`. The exported v20 review copies reuse the v19 video streams to keep both scrolls identical.

## Combined cut (v21)

Run `PYTHON="$PWD/promo/.venv/bin/python" npm run render --prefix promo/generator -- --v21` from the repository root. The v14 band plays the opening with six melody notes timed to the character landings. During search, a two-second crossfade from 14 to 16 seconds leads into the v20 lyric demo and ending. The build regenerates both scores locally without needing any earlier MP4.

For v22, use the combined cut command with `--v22`. There are no new instrumental attacks between the two groups of character landings. The demo uses one 415 ms eighth-note pulse and ends on the final highlighted syllable before the phone turns.

## Minor fix (v23) and full rescore (v24)

Both use the v22 picture. `--v23` keeps the v22 score but plays 菊花残，满地伤 as one piano phrase: 残 rings through the gap with no new attacks, and the band returns on 伤. `--v24` replaces the whole soundtrack with `generator/ballad.py`, a 中国风 arrangement in D (koto, flute, strings, nylon guitar, light kit). The opening stays on the picture's 0.5 s grid, the tempo eases during search, and the lyric demo, its accompaniment and the ending share the song's 0.415 s eighth.

```sh
PYTHON="$PWD/promo/.venv/bin/python" npm run render --prefix promo/generator -- --v23
PYTHON="$PWD/promo/.venv/bin/python" npm run render --prefix promo/generator -- --v24
```
