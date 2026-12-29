"""Train the heartbeat classifier. Copyright (c) 2026 Mohammed Aflah. MIT Licence.

python training/train.py path/to/mitdb
Writes model/weights.bin, model/model.json and samples/. No patient in the test set is ever used for training or choosing settings.
"""

import json, sys, time
from pathlib import Path
import numpy as np, torch
from torch import nn
import torch.nn.functional as F

ROOT, SEED, EPOCHS = Path(__file__).resolve().parents[1], 7, 12
CLASSES = ["Normal", "Early beat from above", "Beat from the ventricles"]
GROUP = {
    **dict.fromkeys("NLRej", 0),
    **dict.fromkeys("AaJS", 1),
    **dict.fromkeys("VEF", 2),
}  # AAMI groups, with fusion beats counted as ventricular
# The usual split between patients (de Chazal and others, 2004). Paced recordings 102, 104, 107 and 217 are left out.
FIRST = [
    101,
    106,
    108,
    109,
    112,
    114,
    115,
    116,
    118,
    119,
    122,
    124,
    201,
    203,
    205,
    207,
    208,
    209,
    215,
    220,
    223,
    230,
]
TEST = [
    100,
    103,
    105,
    111,
    113,
    117,
    121,
    123,
    200,
    210,
    212,
    213,
    214,
    219,
    221,
    222,
    228,
    231,
    232,
    233,
    234,
]  # 202 is left out: it is the same person as 201, which is in TRAIN
VALID = [114, 118, 207, 223, 230]
TRAIN = [r for r in FIRST if r not in VALID]
CODES = {
    1: "N",
    2: "L",
    3: "R",
    4: "a",
    5: "V",
    6: "F",
    7: "J",
    8: "A",
    9: "S",
    10: "E",
    11: "j",
    12: "/",
    13: "Q",
    34: "e",
    38: "f",
}
torch.manual_seed(SEED)
np.random.seed(SEED)
torch.set_num_threads(2)


def load(folder, rec):
    """Signal in millivolts from lead MLII, with beat positions and symbols."""
    head = (folder / f"{rec}.hea").read_text().splitlines()
    n = int(head[0].split()[3])
    lines = [l.split() for l in head[1:3]]
    k = next(i for i, l in enumerate(lines) if l[-1] == "MLII")
    b = np.fromfile(folder / f"{rec}.dat", np.uint8)[: n * 3].reshape(-1, 3).astype(int)
    v = (b[:, 0] | (b[:, 1] & 15) << 8) if k == 0 else (b[:, 2] | (b[:, 1] >> 4) << 8)
    v = np.where(v > 2047, v - 4096, v)
    check = (int(v.sum()) - int(lines[k][6]) + 32768) % 65536 - 32768
    assert check == 0, f"{rec}: damaged file"
    a, at, i, pos, sym = np.fromfile(folder / f"{rec}.atr", "<u2").astype(int), 0, 0, [], []
    while i < len(a) and a[i]:
        code, step = a[i] >> 10, a[i] & 1023
        i += 1
        if code == 59:
            s = (a[i] << 16) + a[i + 1]
            at += s - (1 << 32) if s >> 31 else s
            i += 2
        elif code == 63:
            i += (step + 1) // 2
        elif code < 50:
            at += step
            if code in CODES:
                pos.append(at)
                sym.append(CODES[code])
    return (v - int(lines[k][4])) / float(lines[k][2].split("(")[0].split("/")[0]), np.array(pos), sym


def beats(x, pos):
    """One row per beat: 128 points around it at 180 a second, and three timing ratios. src/ecg.js does exactly the same."""
    x = x[: len(x) // 2 * 2].reshape(-1, 2).mean(1)
    p = pos // 2
    w = 54
    c = np.concatenate([[0], np.cumsum(x)])
    i = np.arange(len(x))
    lo, hi = np.maximum(0, i - w), np.minimum(len(x), i + w + 1)
    x = x - (c[hi] - c[lo]) / (hi - lo)
    pad = np.pad(x, (50, 78))
    s = np.stack([pad[q : q + 128] for q in p])
    s = s / max(np.median(np.ptp(s, 1)), 0.05)
    rr = np.diff(p).clip(1)
    out = np.ones((len(p), 3))
    usual = np.array([np.median(rr[max(0, k - 10) : k + 10]) if len(rr) else 1 for k in range(len(p))])
    out[1:, 0] = rr / usual[1:]
    out[:-1, 1] = rr / usual[:-1]
    out[1:-1, 2] = rr[:-1] / rr[1:]
    return s.astype(np.float32), out.clip(0, 3).astype(np.float32) - 1


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.convs = nn.ModuleList(
            [
                nn.Conv1d(1, 12, 7, padding=3),
                nn.Conv1d(12, 16, 5, padding=2),
                nn.Conv1d(16, 16, 5, padding=2),
                nn.Conv1d(16, 16, 5, padding=2),
            ]
        )
        self.a, self.b, self.c = nn.Linear(16 * 8, 12), nn.Linear(12 + 3, 24), nn.Linear(24, 3)

    def forward(self, x, r):
        x = x[:, None]
        for c in self.convs:
            x = F.max_pool1d(F.relu(c(x)), 2)
        x = F.relu(self.a(F.dropout(x.flatten(1), 0.4, self.training)))
        return self.c(
            F.relu(self.b(torch.cat([x, r * 4], 1)))
        )  # timing joins late, so 128 shape values cannot drown it


def gather(folder, recs):
    X, R, Y = [], [], []
    for r in recs:
        x, p, s = load(folder, r)
        y = np.array([GROUP.get(c, -1) for c in s])
        a, b = beats(x, p)
        X.append(a[y >= 0])
        R.append(b[y >= 0])
        Y.append(y[y >= 0])
    return torch.tensor(np.concatenate(X)), torch.tensor(np.concatenate(R)), np.concatenate(Y)


def measure(y, p):
    m = np.zeros((3, 3), int)
    np.add.at(m, (y, p), 1)
    rec = m.diagonal() / m.sum(1)
    pre = m.diagonal() / np.maximum(m.sum(0), 1)
    f = 2 * rec * pre / np.maximum(rec + pre, 1e-9)
    return dict(
        accuracy=float(m.trace() / m.sum()),
        found=rec.tolist(),
        right_when_flagged=pre.tolist(),
        f1=float(f.mean()),
        confusion=m.tolist(),
    )


def main(folder):
    folder = Path(folder)
    (xt, rt, yt), (xv, rv, yv), (xs, rs, ys) = (gather(folder, r) for r in (TRAIN, VALID, TEST))
    print("beats", len(yt), len(yv), len(ys), np.bincount(yt), np.bincount(yv), np.bincount(ys), flush=True)
    net = Net()
    T = torch.tensor(yt)
    w = torch.tensor((len(yt) / np.bincount(yt)) ** 0.5).float()
    w /= w.mean()
    opt = torch.optim.AdamW(net.parameters(), 1e-3, weight_decay=2e-2)
    steps = len(yt) // 128
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=EPOCHS * steps)
    best = (-1, None)

    @torch.no_grad()
    def guess(x, r):
        net.eval()
        return net(x, r).argmax(1).numpy()

    for e in range(EPOCHS):
        net.train()
        t = time.time()
        for i in torch.randperm(len(yt))[: steps * 128].split(128):
            x = (
                torch.roll(xt[i], int(np.random.randint(-3, 4)), 1)
                * (1 + 0.4 * (torch.rand(len(i), 1) - 0.5))
                + torch.randn(len(i), 128) * 0.03
            )
            loss = F.cross_entropy(net(x, rt[i] + torch.randn(len(i), 3) * 0.03), T[i], weight=w)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
        v = measure(yv, guess(xv, rv))
        print(
            f"epoch {e + 1:2d}  validation F1 {v['f1']:.3f}  found {[round(q, 2) for q in v['found']]}  {time.time() - t:.0f}s",
            flush=True,
        )
        if v["f1"] > best[0]:
            best = (v["f1"], {k: q.clone() for k, q in net.state_dict().items()})
    net.load_state_dict(best[1])
    raw = (
        torch.cat(
            [q.detach().reshape(-1) for l in (*net.convs, net.a, net.b, net.c) for q in (l.weight, l.bias)]
        )
        .numpy()
        .astype("<f4")
    )
    (ROOT / "model").mkdir(exist_ok=True)
    raw.tofile(ROOT / "model/weights.bin")
    strips = []
    (ROOT / "samples").mkdir(
        exist_ok=True
    )  # 30 seconds each, chosen by what the doctors marked, before looking at the model
    for rec, want in ((100, 1), (200, 2), (232, 1), (221, 2), (103, 0)):
        x, p, s = load(folder, rec)
        y = np.array([GROUP.get(c, -1) for c in s])
        L = 10800
        starts = range(0, len(x) - L, 1800)
        st = (
            max(starts, key=lambda q: ((y == want) & (p > q + 360) & (p < q + L - 360)).sum())
            if want
            else 3600
        )
        k = (p > st + 100) & (p < st + L - 200)
        part = x[st : st + L]
        pos = p[k] - st
        a, b = beats(part, pos)
        with torch.no_grad():
            out = net.eval()(torch.tensor(a), torch.tensor(b)).softmax(1).numpy()
        (np.round(part * 1000)).astype("<i2").tofile(ROOT / f"samples/{rec}.bin")
        strips.append(
            dict(
                record=rec,
                start=round(st / 360),
                peaks=pos.tolist(),
                labels=y[k].tolist(),
                expected=np.round(out, 5).tolist(),
            )
        )
    info = dict(
        classes=CLASSES,
        rate=360,
        parameters=int(raw.size),
        patients=dict(train=TRAIN, validation=VALID, test=TEST),
        test_beats=len(ys),
        test=measure(ys, guess(xs, rs)),
        validation_f1=best[0],
        samples=strips,
    )
    (ROOT / "model/model.json").write_text(json.dumps(info))
    print(json.dumps(info["test"]))


if __name__ == "__main__":
    main(sys.argv[1])
