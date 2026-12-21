"""v24: one continuous 中国风 arrangement in D, replacing the promo band.

Times are in seconds. The opening keeps the picture's 120 BPM grid (0.5 s),
which also gives 菊花残 its sung eighth-eighth-quarter rhythm. During search
the pulse eases to the lyric demo's 0.415 s eighth, so the karaoke melody,
its accompaniment and the ending share one clock.

Run from promo/generator:  python ballad.py <cache dir> <output dir>
"""

import json
import random
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.io.wavfile import write
from scipy.ndimage import uniform_filter1d
from scipy.signal import butter, sosfilt

RATE = 48000
DURATION = 35.5
rng = random.Random(2424)
tracks = []


def instrument(program, pan, room, db, low=65, kit=False):
    events = []
    tracks.append(
        dict(program=program, pan=pan, send=room, drums=kit, level=db, low=low, events=events)
    )

    def play(t, key, length, velocity, spread=0.006):
        t = max(0, t + rng.uniform(-spread, spread))
        velocity = max(1, min(127, velocity + rng.randint(-3, 3)))
        events.append((round(t * RATE), key, velocity))
        events.append((round((t + length) * RATE), key, 0))

    return play


koto = instrument(107, 46, 40, -19, 120)
flute = instrument(73, 70, 44, -20.5, 180)
piano = instrument(0, 60, 34, -21, 90)
strings = instrument(49, 58, 50, -24, 110)
cello = instrument(42, 76, 36, -27, 60)
guitar = instrument(24, 88, 28, -25, 120)
bass = instrument(32, 64, 10, -21, 35)
harp = instrument(46, 40, 52, -25, 140)
kit = instrument(8, 64, 22, -24, 40, True)

D = (38, [50, 54, 57])
Bm = (35, [50, 54, 59])
G = (31, [50, 55, 59])
A = (33, [49, 52, 57])
Em = (40, [52, 55, 59])
Asus = (33, [50, 52, 57])


def pad(t, chord, length, velocity=48):
    root, notes = chord
    for j, n in enumerate(notes):
        strings(t + 0.03 * j, n + 12, length, velocity)
    cello(t, root + 12, length, velocity + 6)


def gliss(t, top=86, span=0.42, velocity=70):
    # D major pentatonic run on the koto, landing on `top` at t + span.
    scale = [n for n in range(top - 24, top + 1) if n % 12 in (2, 4, 6, 9, 11)]
    for j, n in enumerate(scale):
        koto(t + span * j / (len(scale) - 1), n, 0.9, velocity - 12 + 12 * j // len(scale))


# ---------------------------------------------------------------- 0–7 s
# KTV room: a koto run and a soft D chord.
gliss(0, 86, 0.45, 72)
pad(0, D, 2.9, 44)
bass(0.5, 38, 2.3, 60)
for t, n, l in [(1.0, 78, 0.25), (1.25, 81, 0.25), (1.5, 83, 0.5), (2.0, 81, 0.25),
                (2.25, 78, 0.25), (2.5, 76, 0.45)]:
    koto(t, n, l * 1.6, 70)
for t, n in [(1.5, 66), (2.0, 69), (2.5, 71)]:
    guitar(t, n, 0.8, 52)

# Speaker: the groove arrives with "You know the beat".
groove = [(3, G), (4, A), (5, Bm), (6, G)]
for t, chord in groove:
    root, notes = chord
    pad(t, chord, 0.98, 52)
    bass(t, root, 0.42, 88)
    bass(t + 0.75, root + 12 if t % 2 else root, 0.22, 74)
    for s, v in [(0, 70), (0.25, 50), (0.5, 64), (0.75, 54)]:
        for j, n in enumerate(notes):
            guitar(t + s + 0.008 * j, n + 12, 0.22, v - 6 * j)
    kit(t, 36, 0.2, 98)
    kit(t + 0.5, 38, 0.2, 84)
    if t in (4, 6):
        kit(t + 0.75, 36, 0.2, 76)
    for h in range(4):
        kit(t + 0.25 * h, 42, 0.12, [62, 44, 56, 46][h])
kit(3, 49, 1.2, 64)
riff = [
    (3.0, 83, 0.25), (3.25, 81, 0.25), (3.5, 83, 0.25), (3.75, 86, 0.25),
    (4.0, 88, 0.5), (4.5, 86, 0.25), (4.75, 83, 0.25),
    (5.0, 86, 0.25), (5.25, 83, 0.25), (5.5, 81, 0.25), (5.75, 78, 0.25),
    (6.0, 81, 0.5), (6.5, 83, 0.25), (6.75, 76, 0.25),
]
for t, n, l in riff:
    koto(t, n, l * 1.5, 82)
    flute(t + 0.01, n - 12, l * 0.9, 66)

# ---------------------------------------------------------------- 7–8.5 s
# "But not the Chinese words?" The band stops on an open question.
pad(7, Asus, 1.45, 46)
koto(7, 81, 1.4, 74)
bass(7, 33, 1.3, 64)
kit(7, 36, 0.3, 80)

# ---------------------------------------------------------------- 8.5–13 s
# 菊花残，满地伤 on the six tile landings. Chord changes only on 菊 and 满;
# nothing new sounds in the gap after 残.
landings = [(8.5, 62, 0.48, 86), (9.0, 64, 0.48, 80), (9.5, 66, 1.38, 92),
            (11.0, 66, 0.48, 84), (11.5, 69, 0.48, 82), (12.0, 71, 0.95, 94)]
for t, n, l, v in landings:
    koto(t, n + 12, l + 0.6, v)
    piano(t, n, l * 0.95, v - 10)
    flute(t + 0.012, n + 12, l * 0.92, v - 14)
pad(8.5, D, 2.45, 40)
bass(8.5, 38, 2.4, 58)
pad(11.0, Bm, 1.95, 44)
bass(11.0, 35, 1.9, 62)

# ---------------------------------------------------------------- 12.95–15.95 s
# 菊花台 tiles, then the phone: no pulse while the tempo changes.
gliss(12.95, 83, 0.38, 70)
pad(13.0, G, 1.55, 50)
bass(13.0, 31, 1.5, 66)
harp(13.0, 71, 1.4, 58)
harp(13.35, 74, 1.1, 52)
pad(14.5, A, 1.5, 48)
bass(14.5, 33, 1.45, 64)
harp(14.5, 73, 1.4, 54)
harp(14.85, 76, 1.05, 48)

# ---------------------------------------------------------------- 15.95–29.2 s
# The song's own clock: eighth = 0.415 s, tick 0 is the tapped line at 19.27 s.
E8 = 0.415
T0 = 19.27


def tick(k):
    return T0 + k * E8


changes = [(-8, D, 8), (0, G, 4), (4, D, 4), (8, Bm, 4), (12, G, 4), (16, Em, 4),
           (20, A, 4)]
for k0, chord, ticks in changes:
    root, notes = chord
    tapped = k0 >= 0
    pad(tick(k0), chord, ticks * E8 - 0.05, 46 if tapped else 40)
    for k in range(k0, k0 + ticks):
        # Bass on the beat, a guitar and koto broken chord on every eighth.
        if (k - k0) % 2 == 0:
            bass(tick(k), root if (k - k0) % 4 == 0 else root + 7, 0.75, 76 if tapped else 66)
        pattern = [notes[0], notes[2], notes[1] + 12, notes[2]]
        guitar(tick(k), pattern[k % 4] + 12, 0.6, 58 if k % 2 == 0 else 48)
        if tapped and k % 2 == 1:
            koto(tick(k), pattern[(k + 1) % 4] + 24, 0.5, 46)
    if tapped:
        for k in range(k0, k0 + ticks):
            if k % 8 == 0:
                kit(tick(k), 36, 0.2, 80)
            if k % 8 == 4:
                kit(tick(k), 37, 0.2, 70)
            if k % 8 == 6:
                kit(tick(k) + E8 / 2, 36, 0.2, 58)
            kit(tick(k), 42, 0.1, 40 if k % 2 else 52)
kit(tick(0), 49, 1.8, 54)

# 你的笑容已泛黄 / 花落人断肠 / 我心事静静躺, ending on 躺.
melody = [(0, 71, 1, 82), (1, 78, 1, 86), (2, 76, 1, 80), (3, 74, 1, 76), (4, 74, 1, 82),
          (5, 71, 1, 76), (6, 69, 4, 84), (10, 71, 1, 86), (11, 69, 1, 78), (12, 66, 1, 82),
          (13, 64, 1, 76), (14, 62, 2, 84), (16, 59, 1, 78), (17, 62, 1, 76), (18, 64, 2, 84),
          (20, 64, 1, 80), (21, 62, 1, 76), (22, 64, 2, 84)]
for k, n, ticks, v in melody:
    flute(tick(k) + 0.015, n + 12, ticks * E8 * 0.95, v)
    piano(tick(k), n, ticks * E8 * 0.9, v - 18)

# ---------------------------------------------------------------- 29.2–35.5 s
# The phone turns to the end card: the opening riff returns on the song's clock.
for k0, chord, ticks in [(24, D, 4), (28, G, 2), (30, A, 2)]:
    root, notes = chord
    pad(tick(k0), chord, ticks * E8, 56)
    for k in range(k0, k0 + ticks):
        if k % 2 == 0:
            bass(tick(k), root, 0.5, 84)
        for j, n in enumerate(notes):
            guitar(tick(k) + 0.008 * j, n + 12, 0.32, (66 if k % 2 == 0 else 52) - 5 * j)
        kit(tick(k), 42, 0.1, 50 if k % 2 else 60)
        if k % 4 == 0:
            kit(tick(k), 36, 0.2, 92)
        if k % 4 == 2:
            kit(tick(k), 38, 0.2, 82)
kit(tick(24), 49, 1.6, 66)
for k, n, ticks in [(24, 86, 1), (25, 83, 1), (26, 81, 1), (27, 83, 1), (28, 88, 2),
                    (30, 86, 1), (31, 83, 1)]:
    koto(tick(k), n, ticks * E8 * 1.4, 84)
    flute(tick(k) + 0.012, n - 12, ticks * E8 * 0.9, 72)
end = tick(32)
gliss(end - 0.42, 86, 0.42, 76)
pad(end, (38, [50, 54, 57, 62]), DURATION - end, 60)
bass(end, 38, DURATION - end, 80)
bass(end, 26, DURATION - end, 62)
piano(end, 62, 2.6, 72)
piano(end, 66, 2.6, 66)
piano(end, 69, 2.6, 66)
flute(end + 0.012, 74, 2.4, 70)
kit(end, 36, 0.3, 92)
kit(end, 49, 2.5, 70)

# ---------------------------------------------------------------- render
cache, out = Path(sys.argv[1]), Path(sys.argv[2])
for track in tracks:
    track["events"].sort(key=lambda e: (e[0], e[2]))
raw = subprocess.check_output(
    ["node", "fluid.cjs", str(cache / "GeneralUser-GS.sf2"), str(DURATION)],
    input=json.dumps(tracks).encode(),
)
stems = np.frombuffer(raw, "<f4").reshape(len(tracks), -1, 2)
mix = np.zeros((round(RATE * DURATION), 2))
for track, stem in zip(tracks, stems):
    x = sosfilt(butter(2, track["low"], "highpass", fs=RATE, output="sos"), stem, axis=0)
    rms = np.sqrt((x.reshape(-1, 4800, 2) ** 2).mean((1, 2)))
    ref = np.percentile(rms[rms > rms.max() * 0.07], 70)
    if not np.isfinite(ref) or ref <= 0:
        raise ValueError(f'Missing sound for program {track["program"]}')
    mix += x * 10 ** (track["level"] / 20) / ref
env = np.sqrt(np.maximum(0, uniform_filter1d((mix**2).mean(1), size=4800)))
mix /= np.maximum(1, env[:, None] / 0.21) ** 0.58
mix[-RATE:] *= np.cos(np.linspace(0, np.pi / 2, RATE))[:, None] ** 2
# Match the v22 loudness so the two cuts compare fairly.
audio = (np.tanh(mix * 1.21) * 30200 * 10 ** (-2.8 / 20)).astype("int16")
write(out / "score.wav", RATE, audio)
