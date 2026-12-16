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
