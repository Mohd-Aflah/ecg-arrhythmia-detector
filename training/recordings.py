"""Reads the PhysioNet recordings and turns beats into numbers. Copyright (c) 2026 Mohammed Aflah. MIT Licence.

Expects the two databases in training/data/mitdb and training/data/svdb. src/ecg.js does the same sums as beats().
"""

from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parent / "data"

# The three AAMI groups. Fusion beats count as ventricular.
GROUP = {**dict.fromkeys("NLRej", 0), **dict.fromkeys("AaJS", 1), **dict.fromkeys("VEF", 2)}
CODES = {1: "N", 2: "L", 3: "R", 4: "a", 5: "V", 6: "F", 7: "J", 8: "A", 9: "S", 10: "E", 11: "j", 12: "/"}
CODES |= {13: "Q", 34: "e", 38: "f"}

# The usual split between patients (de Chazal and others, 2004). Paced recordings 102, 104, 107 and 217 are left out.
# 202 is left out of the test because it is the same person as 201, which is used for training.
TRAIN = [101, 106, 108, 109, 112, 115, 116, 119, 122, 124, 201, 203, 205, 208, 209, 215, 220]
VALID = [114, 118, 207, 223, 230]
TEST = [100, 103, 105, 111, 113, 117, 121, 123, 200, 210, 212, 213, 214, 219, 221, 222, 228, 231, 232, 233, 234]

# The supraventricular database: every fifth recording helps to choose settings, the others train. None is a test.
MORE = [*range(800, 813), *range(820, 830), *range(840, 895)]
MORE_VALID = MORE[::5]
MORE_TRAIN = [r for r in MORE if r not in MORE_VALID]

NEAR, WIDE, BEFORE, POINTS = 10, 32, 50, 128


def load(record):
    """Signal in millivolts at 360 values a second, with beat positions and symbols."""
    base = DATA / ("svdb" if record >= 800 else "mitdb") / str(record)
    header = base.with_suffix(".hea").read_text().splitlines()
    rate, length = int(header[0].split()[2]), int(header[0].split()[3])
    leads = [line.split() for line in header[1:3]]
    lead = next((i for i, fields in enumerate(leads) if fields[-1] == "MLII"), 0)

    raw = np.fromfile(base.with_suffix(".dat"), np.uint8)[: length * 3].reshape(-1, 3).astype(int)
    value = (raw[:, 0] | (raw[:, 1] & 15) << 8) if lead == 0 else (raw[:, 2] | (raw[:, 1] >> 4) << 8)
    value = np.where(value > 2047, value - 4096, value)
    if (int(value.sum()) - int(leads[lead][6])) % 65536:
        raise ValueError(f"{record}: damaged file")

    gain = float(leads[lead][2].split("(")[0].split("/")[0]) or 200.0  # a gain of 0 means the default of 200
    signal = (value - int(leads[lead][4])) / gain
    at, symbols = marks(base.with_suffix(".atr"))
    if rate == 360:
        return signal, at, symbols
    count = (length - 1) * 360 // rate + 1
    signal = np.interp(np.arange(count) * rate / 360, np.arange(length), signal)
    return signal, at * 360 // rate, symbols


def marks(path):
    """Beat positions and symbols from an annotation file."""
    words = np.fromfile(path, "<u2").astype(int)
    at, i, where, symbols = 0, 0, [], []
    while i < len(words) and words[i]:
        code, step = words[i] >> 10, words[i] & 1023
        i += 1
        if code == 59:
            skip = (words[i] << 16) + words[i + 1]
            at += skip - (1 << 32) if skip >> 31 else skip
            i += 2
        elif code == 63:
            i += (step + 1) // 2
        elif code < 50:
            at += step
            if code in CODES:
                where.append(at)
                symbols.append(CODES[code])
    return np.array(where), symbols


def beats(signal, at):
    """Two curves of 128 points at 180 a second, and seven timing numbers, for each beat.

    The first curve is the beat. The second is how it differs from the average of its neighbours.
    """
    x = signal[: len(signal) // 2 * 2].reshape(-1, 2).mean(1)
    where = at // 2
    total = np.concatenate([[0], np.cumsum(x)])
    index = np.arange(len(x))
    low, high = np.maximum(0, index - 54), np.minimum(len(x), index + 55)
    level = x - (total[high] - total[low]) / (high - low)
    padded = np.pad(level, (BEFORE, POINTS))  # a mark may sit just after the last value
    shape = np.stack([padded[p : p + POINTS] for p in where])
    shape = shape / max(np.median(np.ptp(shape, 1)), 0.05)

    running = np.concatenate([np.zeros((1, POINTS)), np.cumsum(shape, 0)])
    k = np.arange(len(where))
    low, high = np.maximum(0, k - WIDE), np.minimum(len(where), k + WIDE + 1)
    typical = (running[high] - running[low]) / (high - low)[:, None]
    return np.stack([shape, shape - typical], 1).astype(np.float32), timing(where)


def timing(where):
    """Gaps between beats: compared with the usual gap nearby and further away, in seconds, and how steady they are."""
    gap = np.diff(where).clip(1)
    out = np.zeros((len(where), 7), np.float32)
    for k in range(len(where)):
        near, wide = gap[max(0, k - NEAR) : k + NEAR], gap[max(0, k - WIDE) : k + WIDE]
        usual = np.median(near) if len(near) else 1
        last = gap[k - 1] if k else usual
        following = gap[k] if k < len(gap) else usual
        earlier = gap[k - 2] if k > 1 else usual
        out[k] = [
            last / usual,
            following / usual,
            last / following if 0 < k < len(gap) else 1,
            last / (np.median(wide) if len(wide) else 1),
            last / 180 if k else 1,
            earlier / usual,
            1 + (np.median(np.abs(near - usual)) / usual if len(near) else 0),
        ]
    return out.clip(0, 3) - 1


def gather(records):
    """All labelled beats of some recordings: curves, timing and group."""
    curves, times, groups = [], [], []
    for record in records:
        signal, at, symbols = load(record)
        group = np.array([GROUP.get(s, -1) for s in symbols])
        curve, time = beats(signal, at)
        curves.append(curve[group >= 0])
        times.append(time[group >= 0])
        groups.append(group[group >= 0])
    return np.concatenate(curves), np.concatenate(times), np.concatenate(groups)
