"""Optional 菊花台 chorus performance for the v14 picture edit, timed in seconds."""


def arrange_chorus(
    tracks,
    instrument,
    bass,
    guitar,
    section,
    second,
    spark,
    rate,
    beat,
    v16=False,
    natural=False,
    continuous=False,
    two_scrolls=False,
    kit=None,
    pulse=False,
    steady=False,
):
    # Overture trims individual events at beat 24, leaving some orphan releases.
    start, end = round(7.96 * rate), round(25.97 * rate)
    for track in tracks:
        if track["drums"] and not natural:
            continue
        cut = round(15.97 * rate) if track["drums"] else start
        shift = round(3.5 * rate) if two_scrolls else 7 * rate if natural else 0
        events = track["events"]
        keep = []
        stream = iter(events)
        for on in stream:
            if not on[2]:
                continue
            off = next(stream)
            if off[1] != on[1] or off[2]:
                raise ValueError("Expected paired notes before event sorting")
            if on[0] < cut:
                keep.extend((on, (min(cut, off[0]), off[1], 0)))
            elif on[0] >= end:
                keep.extend((t + shift, n, v) for t, n, v in (on, off))
        events[:] = keep

    if v16:
        # Replace the speaker-shot brass riff and let the question hang in silence.
        tracks[:] = [track for track in tracks if track["program"] != 61]
        for track in tracks:
            if track["program"] == 11:
                track["events"][:] = [e for e in track["events"] if e[0] < 3.5 * rate]

    if two_scrolls:
        # Replace the entire opening band, keeping the existing rhythm from the reveal.
        for track in tracks:
            track["events"][:] = [e for e in track["events"] if e[0] >= start]
        tracks[:] = [
            track for track in tracks if track["events"] or track["program"] == 46
        ]

    piano = instrument(1, 64, 29, -16.8, 110)
    flute = instrument(73, 68, 39, -22, 160)

    for track in tracks[-2:]:
        track["song_lead"] = True

    # The first six attacks follow the mascot. The phone reprise follows
    # highlight changes, with longer values allocated to held syllables.
    hook = [62, 64, 66, 66, 69, 71]
    answer = [71, 78, 76, 74, 74, 71, 69]

    def phrase(t, stop, pitches, weights, tiles=False):
        unit = (stop - t) / sum(weights)
        for i, (note, weight) in enumerate(zip(pitches, weights, strict=True)):
            span = unit * weight
            accent = 8 if i == 0 or weight > 1 else 0
            piano(t / beat, note, span * 0.92 / beat, 90 + accent, 0)
            flute((t + 0.012) / beat, note, span * 0.86 / beat, 75 + accent, 0)
            if tiles:
                spark(t / beat, note + 12, 0.72, 65, 0)
            t += span

    if pulse:
        # A single D carries the beat from the room into the tile landings.
        pulse_keys = instrument(4, 64, 46, -20.8, 110)
        for track in tracks:
            if track["drums"]:
                track["events"][:] = [
                    e
                    for e in track["events"]
                    if not (
                        9.5 * rate <= e[0] < 10.2 * rate and e[1] in (48, 47, 43, 49)
                    )
                ]
        dynamics = [
            36,
            48,
            44,
            61,
            47,
            58,
            53,
            77,
            54,
            77,
            52,
            71,
            41,
            35,
            48,
            57,
            80,
            76,
            87,
            39,
            37,
            78,
            77,
            84,
        ]
        for b, velocity in enumerate(dynamics, 1):
            pulse_keys(b, 62, 0.93 if b % 2 else 0.71, velocity, 0)
            if b in (8, 10, 12, 17, 18, 19, 22, 23, 24):
                piano(b, 62, 0.55, velocity - (29 if b <= 12 else 19), 0)
        for b, note in [
            (4, 50),
            (5.5, 57),
            (7, 54),
            (8, 47),
            (9.5, 54),
            (11, 59),
            (12, 43),
            (15, 55),
        ]:
            guitar(b, note, 1.78, 42 if b < 6 else 54)
        bass(12, 31, 4.38, 53)
        second(8, 47, 3.94, 51)
        second(12, 43, 4.24, 54)
        for b, notes in [(0, [50, 57, 66]), (8, [47, 54, 66]), (12, [43, 55, 59])]:
            for j, note in enumerate(notes):
                section(b + 0.06 * j, note, (7.88 if not b else 3.88) - 0.06 * j, 42)
        for b in (8, 10, 12):
            kit(b, 36, 0.28, 56 if b == 12 else 65, 0)
    elif two_scrolls:
        # Let the room fill with a single guitar and a soft string swell.
        # The kick follows the speaker, leaving the strings under the question.
        for i, (root, notes) in enumerate(
            [
                (38, [54, 57, 62, 64]),
                (33, [52, 57, 61, 64]),
                (35, [54, 59, 62, 66]),
                (31, [55, 59, 62, 69]),
            ]
        ):
            b = 4 * i
            for j, idx in enumerate([0, 1, 3, 2, 1, 2]):
                guitar(
                    b + [0, 0.5, 1, 1.75, 2.5, 3.25][j],
                    notes[idx],
                    1.26,
                    [76, 62, 70, 60, 68, 55][j],
                )
            if i:
                bass(b, root, 3.48, 63 if i != 2 else 82)
                for j, note in enumerate(notes[:3]):
                    section(b + 0.08 * j, note, 3.8, 42 + 4 * i)
            else:
                piano(0.06, 50, 3.5, 62)
                spark(0.2, 69, 2.4, 52)
        for b in [8, 10, 12]:
            kit(b, 36, 0.3, 84 if b == 8 else 69, 0)
            kit(b + 1, 37, 0.2, 53)
        for j in range(9):
            kit(8 + 0.5 * j, 42, 0.15, 44 if j % 2 else 32)
        # Piano alone states the hook. Save the flute entrance for the tap.
        for t, pitch, length in [
            (3.5, 62, 0.44),
            (4, 64, 0.44),
            (4.5, 66, 0.9),
            (5.5, 66, 0.44),
            (6, 69, 0.45),
            (6.5, 71, 1.37),
        ]:
            piano(t / beat, pitch, length / beat, 90 if length > 0.5 else 82, 0)
        spark(15, 66, 1.3, 54)
    elif natural:
        phrase(3.5, 6.9, hook, [1, 1, 2, 1, 1, 2])
    elif v16:
        phrase(3.5, 5.5, hook, [1, 1, 2, 1, 1, 2])
        phrase(5.5, 7.75, answer, [1, 1, 1, 1, 1, 1, 3])
    if continuous:
        # Let the opening question hang. Six short, harmonized plucks follow
        # the tiles without restarting the vocal line. Leave space for the tap.
        for t, low, high, velocity in [
            (8.5, 57, 78, 79),
            (9, 54, 74, 72),
            (9.5, 50, 69, 83),
            (11, 54, 71, 73),
            (11.5, 59, 74, 76),
            (12, 55, 81, 87),
        ]:
            if pulse:
                continue
            spark(t / beat, high, 1.15, velocity, 0)
            piano(t / beat, low, 1.38, velocity - 6, 0)
        # A descending piano response changes register and slows into the song.
        for t, note, length, velocity in [
            (12.76, 78, 0.41, 68),
            (13.25, 74, 0.64, 77),
            (14, 69, 1.15, 74),
            (14.75, 66, 0.65, 62),
            (15.5, 64, 0.46, 61),
            (16, 62, 1.52, 71),
            (16.04, 69, 1.49, 62),
            (16.85, 57, 0.74, 55),
            (17.7, 59, 1.26, 62),
            (17.76, 66, 1.22, 58),
            (18.55, 74, 0.61, 57),
        ]:
            piano(t / beat, note, length / beat, velocity, 0)
    else:
        phrase(8.5, 13, hook, [1, 1, 3, 1, 1, 2], True)
        phrase(13, 15.5, answer, [1, 1, 1, 1, 1, 1, 4])
        phrase(16 if natural else 17.8, 19.4, hook, [1, 1, 2, 1, 1, 2])
    if steady:
        # One eighth-note clock from the tap to the end of the third line.
        # End on 躺 and omit the pickup into the next lyric.
        eighth = 0.415
        start = 19.27
        for tick, pitch, length, strength in [
            (0, 71, 1, 78),
            (1, 78, 1, 84),
            (2, 76, 1, 78),
            (3, 74, 1, 72),
            (4, 74, 1, 80),
            (5, 71, 1, 73),
            (6, 69, 4, 80),
            (10, 71, 1, 84),
            (11, 69, 1, 74),
            (12, 66, 1, 80),
            (13, 64, 1, 72),
            (14, 62, 2, 81),
            (16, 59, 1, 75),
            (17, 62, 1, 72),
            (18, 64, 2, 82),
            (20, 64, 1, 76),
            (21, 62, 1, 70),
            (22, 64, 2.5, 78),
        ]:
            t = start + tick * eighth
            piano(t / beat, pitch, length * eighth * 0.91 / beat, strength, 0)
            flute(
                (t + 0.018) / beat,
                pitch,
                length * eighth * 0.96 / beat,
                strength - 7,
                0,
            )
    else:
        # The player anticipates each line. Start its melody as the scroll settles.
        first = 23.34 if natural else 21.07
        phrase(19.4, first, answer, [1, 1, 1, 1, 1, 1, 4])
        third, fourth = (22.74, 24.41) if v16 else (22.32, 23.57)
        if natural:
            third, fourth = 25.93, 29.38
        phrase(first, third, [71, 69, 66, 64, 62], [1, 1, 1, 1, 2])
        phrase(
            third, fourth, [59, 62, 64, 64, 62, 64, 62, 64], [1, 1, 2, 1, 1, 2, 1, 1]
        )
        if two_scrolls:
            # Resolve the held last syllable into the phone turn.
            piano(fourth / beat, 66, 1.65, 74)
            flute(fourth / beat, 66, 1.54, 65)
        else:
            phrase(
                fourth,
                32.8 if natural else 26 if v16 else 24.82,
                [66, 66, 69, 71, 71, 78],
                [2, 1, 1, 2, 1, 1],
            )
        if natural and not two_scrolls:
            phrase(32.8, 34.25, [76, 74], [1, 2])
        if not v16:
            phrase(24.82, 26, [76, 74, 74, 76, 76, 74], [1, 1, 1, 1, 1, 3])

    # Keep the rhythm section on the original 120 BPM grid.
    d = (38, [54, 57, 62, 64])
    bm = (35, [54, 59, 62, 66])
    g = (31, [55, 59, 62, 66])
    a = (33, [52, 57, 61, 64])
    em = (40, [55, 59, 62, 64])
    ending = [g, d, em, a, bm] if v16 else [g, em, a, bm, d]
    if natural:
        # A quieter acoustic rhythm section follows the singer's pulse.
        for i, (root, notes) in enumerate([d, bm, g, d, g, em, d, a, bm, g]):
            if two_scrolls and i == 8:
                break
            b = ((start + (i - 2) * 4 * eighth) if steady else (16 + i * 1.7)) / beat
            bass(b, root, 3.06, 74)
            second(b, root + 12, 3.2, 62)
            for j, n in enumerate(notes[:3]):
                section(b + 0.05 * j, n, 3.2, 48 + j)
            for j, idx in enumerate([0, 2, 1, 3]):
                if not steady or i < 7 or j < 3:
                    guitar(
                        b + j * (eighth / beat if steady else 0.85),
                        notes[idx],
                        1.46,
                        [78, 66, 70, 60][j],
                    )
            if i % 2:
                spark(b + 1.7, notes[2] + 12, 1.3, 53)
    for i, (root, notes) in enumerate(
        [d, d, d, bm, g, bm, d, a, em, a, d, bm, d] + ending
    ):
        if natural and i >= 8:
            break
        b = 16 + i * 2
        bass(b, root, 1.77, 82)
        second(b, root + 12, 1.86, 65)
        for j, n in enumerate(notes[:3]):
            section(b + 0.03 * j, n, 1.86, 54 + j)
        for j, idx in enumerate([0, 2, 1, 3]):
            guitar(b + j / 2, notes[idx], 0.88, [76, 63, 68, 58][j])
    for b, notes in [(20, [54, 57, 62]), (31, [57, 61, 64, 69]), (34, [64, 61, 57])]:
        if (pulse and b == 20) or (natural and b >= 32):
            continue
        for j, n in enumerate(notes):
            spark(b + j * 0.37, n, 0.95, 67)
