"""Render the 32-second promo with a FluidSynth band. Run from promo/generator."""

import json, subprocess, random, sys
from overture import arrange
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt
from scipy.io.wavfile import write
from scipy.ndimage import uniform_filter1d

base = Path(sys.argv[1])
cue = json.load(open("cue.json"))
rng = random.Random(521)
rate = 48000
B = 60 / cue["bpm"]
tracks = []


def instrument(program, pan, room, db, low=65, kit=False):
    notes = []
    tracks.append(
        dict(
            program=program,
            pan=pan,
            send=room,
            events=notes,
            drums=kit,
            level=db,
            low=low,
        )
    )

    def play(beat, pitch, length, velocity, spread=0.008):
        pos = max(0, round((beat * B + rng.uniform(-spread, spread)) * rate))
        notes.extend(
            [
                (pos, pitch, velocity + rng.randint(-3, 3)),
                (pos + round(length * B * rate), pitch, 0),
            ]
        )

    return play


def line(play, b, notes, v=85):
    for offset, key, duration in notes:
        play(b + offset, key, duration, v)


def chord(play, b, keys, duration, v, roll=0.012):
    for i, key in enumerate(keys):
        play(b + i * roll, key, duration - i * roll, v + i)


keys = instrument(0, 59, 31, -21, 85)
guitar = instrument(24, 87, 23, -25, 120)
bass = instrument(33, 64, 6, -19, 32)
kit = instrument(8, 64, 20, -19, 35, True)
spark = instrument(46, 49, 49, -24, 140)
lead = instrument(73, 66, 38, -19.8, 135)
section = instrument(48, 54, 36, -23.5, 110)
second = instrument(42, 72, 31, -25.8, 75)
harmony = [
    (31, [55, 59, 62, 66]),
    (33, [52, 57, 61, 64]),
    (30, [52, 57, 61, 66]),
    (35, [54, 57, 62, 66]),
    (40, [55, 59, 62, 66]),
    (38, [54, 57, 62, 64]),
]
form = [5, 1, 3, 0, 0, 1, 2, 3, 4, 1, 3, 0, 1, 0, 1, 5]
for i, h in enumerate(form):
    b = i * 4
    r, ch = harmony[h]
    big = i in (2, 5, 6, 7, 13, 14)
    if i == 0:
        chord(keys, 0, [r + 12] + ch, 3.7, 61, 0.047)
        bass(0, r, 2.95, 72)
        continue
    if i == 3:
        chord(keys, b, ch, 1.65, 57)
        bass(b, r, 1.45, 65)
        kit(12, 36, 0.24, 85)
        kit(13, 37, 0.21, 53)
        continue
    if i == 15:
        chord(keys, b, [r + 12] + ch, 3.25, 83, 0.024)
        bass(b, r, 2.88, 94)
        kit(b, 36, 0.41, 108)
        kit(b, 49, 1.95, 68)
        continue
    chord(keys, b, ch, 1.75, 62 if big else 56, 0.021)
    if i != 4:
        chord(keys, b + 2.54, ch[1:], 1.18, 57, 0.029)
        for j, key in enumerate([ch[0], ch[2], ch[1] + 12, ch[2], ch[3], ch[0] + 12]):
            guitar(
                b + [0.02, 0.53, 1.52, 2, 2.55, 3.49][j],
                key,
                0.87,
                [83, 68, 78, 81, 67, 74][j],
            )
    bass(b, r, 1.85 if big else 2.34, 92 if big else 82)
    if i != 4:
        bass(b + 2.52, r + 7, 0.75, 75)
        bass(b + 3.52, r + 12, 0.41, 69)
    if i in (1, 4, 5, 6, 7, 9, 11, 12, 13, 14):
        chord(
            section,
            b + 0.05,
            [ch[1], ch[2], ch[0] + 12],
            3.73,
            64 if big else 48,
            0.035,
        )
    if i == 4:
        continue
    # Rhythm section drops to cross-stick under the phone close-up.
    for off in ([0, 1.53, 2.52] if big else [0, 2.52]):
        kit(b + off, 36, 0.28, 105 if off == 0 else 86, 0.001)
    for off in [1, 3]:
        kit(b + off + 0.018, 38 if big else 37, 0.32, 96 if big else 74)
    for h in range(8):
        kit(
            b + h * 0.5 + 0.019 * (h % 2),
            46 if h == 7 and i in (1, 5, 7, 12, 14) else 42,
            0.29,
            [53, 68, 42, 59][h % 4] - (0 if big else 11),
        )
    if big:
        kit(b + 2.29, 38, 0.13, 32)
    if i in (2, 5, 13):
        kit(b, 49, 1.4, 65)
for end in [8, 28, 52, 60]:
    for off, n, v in [(0.77, 48, 57), (0.49, 47, 69), (0.26, 43, 86)]:
        kit(end - off, n, 0.22, v)
# An unfinished musical question, a quiet beat, then the three timed answers.
hook = [69, 71, 78]
for j, n in enumerate(hook[:2]):
    spark(14 + 0.57 * j, n, 0.38, 85 - 13 * j)
for j, n in enumerate(hook):
    t = cue["revealBeat"] + j
    keys(t, n, 0.89, 103, 0)
    spark(t, n + 12, 0.81, 87, 0)
    guitar(t, n - 12, 0.69, 90, 0)
for j, n in enumerate([45, 47, 50]):
    kit(19.25 + j * 0.25, n, 0.19, 59 + j * 9)
# Piano opens the question. Flute answers, strings carry the return.
line(
    keys,
    0,
    [
        (0.45, 69, 0.69),
        (1.14, 71, 0.86),
        (2.06, 78, 1.32),
        (3.53, 76, 0.45),
        (4, 73, 1.65),
        (5.72, 71, 0.63),
        (6.54, 69, 1.08),
    ],
    89,
)
line(
    spark, 4, [(2.5, 61, 0.7), (2.79, 64, 0.6), (3.02, 69, 0.81), (3.48, 73, 0.55)], 76
)
line(
    lead,
    8,
    [(0, 71, 1.2), (1.48, 69, 0.42), (2, 66, 0.91), (3.03, 64, 0.34), (3.52, 62, 1.37)],
    81,
)
line(
    keys,
    20,
    [
        (0, 76, 1.28),
        (1.5, 73, 0.42),
        (2, 71, 0.91),
        (3, 69, 1.43),
        (4.53, 66, 0.43),
        (5, 69, 0.86),
        (6, 73, 1.32),
        (7.53, 71, 1.5),
    ],
    93,
)
line(
    lead,
    24,
    [(2.57, 64, 0.34), (3, 66, 0.42), (3.52, 69, 1.22), (5, 66, 0.85), (6, 62, 1.72)],
    77,
)
line(
    second,
    28,
    [
        (0, 50, 1.93),
        (2, 54, 1.7),
        (4, 55, 2.73),
        (7, 54, 0.87),
        (8, 52, 2.3),
        (10.52, 57, 1.28),
        (12, 54, 3.25),
        (16, 55, 1.91),
        (18, 59, 1.77),
        (20, 61, 2.72),
        (23, 64, 0.88),
    ],
    73,
)
for at, notes in [
    (32, [64, 67, 71, 74]),
    (36, [64, 69, 73, 76]),
    (44, [67, 71, 74, 78]),
    (48, [69, 73, 76, 81]),
]:
    for j, n in enumerate(notes):
        spark(at + j * 0.28, n, 1.17, 77 - j * 3)
line(
    keys,
    38.5,
    [
        (0, 76, 0.4),
        (0.55, 73, 0.85),
        (1.5, 71, 1.38),
        (3.05, 69, 0.42),
        (3.5, 66, 1.36),
        (5.5, 67, 1.34),
        (7, 69, 0.47),
        (7.5, 71, 1.48),
        (9.5, 73, 1.3),
        (11, 76, 1.19),
    ],
    84,
)
chorus = [
    (0, 69, 0.87),
    (1, 71, 0.87),
    (2, 78, 1.3),
    (3.52, 76, 0.41),
    (4, 73, 1.37),
    (5.49, 71, 0.45),
    (6, 69, 0.88),
    (7, 64, 0.43),
    (7.5, 66, 0.42),
    (8, 74, 2.6),
]
line(lead, 52, chorus, 85)
line(keys, 52, chorus, 92)
line(
    second,
    52,
    [(0, 55, 1.95), (2, 59, 1.9), (4, 61, 1.81), (6, 57, 1.8), (8, 50, 2.84)],
    82,
)
chord(section, 60, [57, 62, 66, 69], 2.43, 62, 0.03)
for j, n in enumerate([54, 57, 62, 66, 69, 76, 78]):
    spark(60 + 0.12 * j, n, 2, 71)
arrange(
    tracks,
    instrument,
    keys,
    guitar,
    bass,
    kit,
    spark,
    lead,
    section,
    second,
    line,
    chord,
    rate,
    B,
    cue["revealBeat"],
)
for track in tracks:
    track["events"].sort(key=lambda e: (e[0], e[2]))
raw = subprocess.check_output(
    ["node", "fluid.cjs", base / "GeneralUser-GS.sf2"],
    input=json.dumps(tracks).encode(),
)
mix = np.zeros((rate * 32, 2))
for track, stem in zip(tracks, np.frombuffer(raw, "<f4").reshape(len(tracks), -1, 2)):
    x = sosfilt(
        butter(2, track["low"], "highpass", fs=rate, output="sos"), stem, axis=0
    )
    rms = np.sqrt((x.reshape(-1, 4800, 2) ** 2).mean((1, 2)))
    ref = np.percentile(rms[rms > rms.max() * 0.07], 70)
    if not np.isfinite(ref) or ref <= 0:
        raise ValueError(f'Missing sound for program {track["program"]}')
    mix += x * 10 ** (track["level"] / 20) / ref
env = np.sqrt(np.maximum(0, uniform_filter1d((mix**2).mean(1), size=4800)))
mix /= np.maximum(1, env[:, None] / 0.21) ** 0.58
mix[-rate:] *= np.cos(np.linspace(0, np.pi / 2, rate))[:, None] ** 2
write(
    Path(sys.argv[2]) / "score.wav", rate, (np.tanh(mix * 1.21) * 30200).astype("int16")
)
