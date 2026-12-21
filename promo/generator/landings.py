"""Play one piano phrase across both groups of three tile landings."""

import json
import subprocess

import numpy as np


def mix_landings(audio, rate, bank):
    # The longer third note spans the tile flip. Nothing plays in response.
    notes = [
        (8.5, 62, 79, 0.48),
        (9, 64, 72, 0.48),
        (9.5, 66, 87, 1.33),
        (11, 66, 74, 0.47),
        (11.5, 69, 79, 0.48),
        (12, 71, 86, 1.42),
    ]
    tracks = []
    for program, octave in [(0, 0), (0, 12), (4, 0)]:
        events = []
        for start, key, velocity, length in notes:
            events.append((round(start * rate), key + octave, velocity))
            events.append((round((start + length) * rate), key + octave, 0))
        tracks.append(
            dict(program=program, pan=64, send=56, drums=False, events=events)
        )

    raw = subprocess.check_output(
        ["node", "fluid.cjs", bank, "16"], input=json.dumps(tracks).encode()
    )
    stems = np.frombuffer(raw, "<f4").reshape(len(tracks), -1, 2)
    rms = np.sqrt(np.mean(stems[:, round(8.5 * rate) : 12 * rate] ** 2, axis=(1, 2)))
    piano = np.einsum("ijk,i->jk", stems, np.array([0.69, 0.4, 0.23]) / rms)
    # Keep the soft lead-in. Let the rhythm section return on the last landing.
    gain = np.interp(
        np.arange(len(piano)) / rate,
        [7.97, 8.03, 8.45, 8.5, 9.48, 9.85, 11.96, 12.09, 12.8, 13.4],
        [1, 0.28, 0.28, 0.095, 0.09, 0, 0, 0.4, 0.85, 1],
    )
    audio[: len(piano)] *= gain[:, None]
    audio[: len(piano)] += 32767 * 0.112 * piano
