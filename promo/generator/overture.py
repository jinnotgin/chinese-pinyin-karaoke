"""A rhythm-section variation on Bloom. All times are quarter notes."""


def arrange(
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
    reveal_beat,
    lyric_bounces=False,
):
    # Retain Bloom's MIDI arrangement from bar seven. Render one continuous score.
    for track in tracks:
        track["events"][:] = [
            e for e in track["events"] if e[0] >= int(23.95 * B * rate)
        ]
    rhodes = instrument(4, 51, 28, -23, 105)
    mute = instrument(28, 86, 16, -26, 150)
    horn = instrument(61, 54, 30, -22, 130)
    vibes = instrument(11, 72, 35, -23, 165)
    # Bright pickup and the same A-B-F# motif that returns in the last chorus.
    chords = [
        (38, [54, 57, 62, 64]),
        (33, [52, 57, 61, 64]),
        (35, [54, 57, 62, 66]),
        (40, [55, 59, 62, 66]),
        (31, [55, 59, 62, 66]),
        (33, [55, 57, 61, 64]),
    ]
    for i, (root, voicing) in enumerate(chords):
        b = i * 4
        if i in (3, 4):
            chord(rhodes, b, voicing, 1.38, 63)
            bass(b, root, 1.42, 71)
            if i == 3:
                kit(b, 36, 0.34, 92)
                kit(b + 1, 37, 0.25, 71)
            else:
                chord(section, b + 0.1, [59, 62, 67], 3.62, 47, 0.045)
                kit(16.53, 44, 0.23, 54)
            continue
        for t, d, v in [
            (0, 0.69, 69),
            (0.79, 0.37, 54),
            (1.53, 0.61, 72),
            (2.76, 0.37, 58),
            (3.54, 0.31, 69),
        ]:
            if i == 0 and t == 0.79:
                continue
            chord(rhodes, b + t, voicing, d, v, 0.008)
        for t, n, d, v in [
            (0, root, 0.73, 94),
            (0.78, root + 12, 0.22, 73),
            (1.54, root + 7, 0.3, 83),
            (2, root, 0.58, 93),
            (2.79, root + 12, 0.18, 81),
            (3.54, [32, 34, 39, 0, 0, 31][i], 0.34, 72),
        ]:
            if i == 0 and t in (0.78, 2.79):
                continue
            bass(b + t, n, d, v)
        for t in [0.53, 1.28, 1.79, 2.54, 3.28]:
            if i == 0 and t < 2:
                continue
            chord(
                mute,
                b + t,
                [voicing[1], voicing[2], voicing[0] + 12],
                0.14,
                69 if t in (0.53, 2.54) else 53,
                0.009,
            )
        if i:
            for t in ([0, 2.52] if i == 1 else [0, 1.53, 2.52, 3.28]):
                kit(b + t, 36, 0.28, 103 if t == 0 else 86, 0.002)
            for t in [1, 3]:
                kit(b + t + 0.014, 38, 0.3, 94 if i != 1 else 78)
            for h in range(8):
                kit(
                    b + h * 0.5 + 0.024 * (h % 2),
                    46 if h == 7 else 42,
                    0.31,
                    [48, 64, 41, 56][h % 4],
                )
            kit(b + 2.28, 38, 0.16, 32)
    line(
        vibes,
        0,
        [
            (0.32, 69, 0.58),
            (1.04, 71, 0.9),
            (2.52, 78, 0.51),
            (3.04, 76, 1.28),
            (5, 73, 0.64),
            (6.52, 71, 0.33),
            (7, 69, 0.44),
        ],
        92,
    )
    for t, n, v in [
        (7.23, 48, 56),
        (7.51, 47, 69),
        (7.78, 43, 83),
        (19.25, 48, 57),
        (19.52, 47, 68),
        (19.78, 43, 86),
    ]:
        kit(t, n, 0.23, v)
    for b in (8, 20):
        kit(b, 49, 1.23, 63)
    # The horns anticipate the three landings, then trail off before the question.
    line(
        horn,
        8,
        [
            (0, 66, 0.45),
            (0.76, 69, 0.26),
            (1.53, 71, 0.59),
            (2.78, 78, 0.32),
            (3.54, 76, 0.31),
            (4, 71, 0.64),
        ],
        88,
    )
    for t, n in [(14, 69), (14.57, 71)]:
        vibes(t, n, 0.4, 69)
    pitches = [74, 76, 78] if lyric_bounces else [69, 71, 78]
    for j, n in enumerate(pitches):
        keys(reveal_beat + j, n, 0.87, 100, 0)
        vibes(reveal_beat + j, n, 0.73, 80, 0)
        spark(reveal_beat + j, n + 12, 0.69, 72, 0)
        guitar(reveal_beat + j, n - 12, 0.65, 86, 0)
    if lyric_bounces:
        # Let the brass answer in the gap. The second tile row lands on beats 22–24.
        chord(section, 20, [57, 62, 66], 3.67, 55, 0.045)
        line(horn, 20, [(0, 76, 0.82), (1, 74, 0.52)], 75)
        for j, n in enumerate([78, 81, 83]):
            at = reveal_beat + 5 + j
            keys(at, n, 1.62 if j == 2 else 0.89, 103, 0)
            vibes(at, n, 0.82, 85, 0)
            spark(at, n + 12, 0.69, 76, 0)
            guitar(at, n - 12, 0.65, 86, 0)
    else:
        # Pass the horn's descending phrase to the piano within the same A7 chord.
        chord(section, 20, [57, 61, 67], 3.67, 55, 0.045)
        line(horn, 20, [(0, 76, 0.91), (1.5, 73, 0.38), (2, 71, 0.52)], 80)
        line(keys, 20, [(1.52, 73, 0.46), (2, 71, 0.89), (3.52, 69, 1.39)], 88)
        line(guitar, 21, [(0.54, 61, 0.64), (1.54, 64, 0.71), (2.5, 57, 0.52)], 75)
        line(
            spark,
            23,
            [(0, 57, 0.63), (0.25, 61, 0.6), (0.5, 64, 0.57), (0.75, 69, 0.68)],
            70,
        )
    # A quiet rhythmic echo as the guitar takes over.
    for t, n in [(24.53, 61), (25.78, 64), (26.52, 66), (28.52, 62)]:
        mute(t, n, 0.18, 54)
