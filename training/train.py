"""Trains the heartbeat network. Copyright (c) 2026 Mohammed Aflah. MIT Licence.

python training/train.py old_inputs        trains one of the SETUPS three times and saves the results
python training/train.py choose            picks the best setup on the validation patients and writes model/

The test patients are not read here. training/evaluate.mjs scores them once, after the choice is made.
"""

import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import NamedTuple

import numpy as np
import torch
import torch.nn.functional as F
from recordings import GROUP, MORE_TRAIN, MORE_VALID, POINTS, TRAIN, VALID, beats, gather, load
from torch import nn

ROOT = Path(__file__).resolve().parents[1]
RUNS = ROOT / "training" / "runs"
CLASSES = ["Normal", "Early beat from above", "Beat from the ventricles"]
SEEDS, EPOCHS, BATCH = (1, 2, 3), 12, 128

# 30 seconds each, from this many seconds in. Chosen by what the doctors marked, before looking at any model.
STRIPS = ((100, 840), (200, 1080), (232, 670), (221, 995), (103, 10))


class Setup(NamedTuple):
    all_inputs: bool  # the second curve and four more timing numbers
    more_patients: bool  # the supraventricular database as well
    width: int  # how many times wider the network is


SETUPS = {
    "old_inputs": Setup(False, False, 1),
    "new_inputs": Setup(True, False, 1),
    "old_inputs_more_patients": Setup(False, True, 1),
    "new_inputs_more_patients": Setup(True, True, 1),
    "wider_new_inputs_more_patients": Setup(True, True, 2),
}


class Net(nn.Module):
    """Four small convolutions over the curves. Timing joins late, so 128 shape values cannot drown it."""

    def __init__(self, setup):
        super().__init__()
        self.curves, self.times = (2, 7) if setup.all_inputs else (1, 3)
        w = setup.width
        sizes = [(self.curves, 12 * w, 7), (12 * w, 16 * w, 5), (16 * w, 16 * w, 5), (16 * w, 16 * w, 5)]
        self.convs = nn.ModuleList([nn.Conv1d(a, b, k, padding=k // 2) for a, b, k in sizes])
        self.shape = nn.Linear(16 * w * POINTS // 16, 12 * w)
        self.join = nn.Linear(12 * w + self.times, 24 * w)
        self.out = nn.Linear(24 * w, 3)

    def forward(self, x, times):
        x = x[:, : self.curves]
        for conv in self.convs:
            x = F.max_pool1d(F.relu(conv(x)), 2)
        x = F.relu(self.shape(F.dropout(x.flatten(1), 0.4, self.training)))
        return self.out(F.relu(self.join(torch.cat([x, times[:, : self.times] * 4], 1))))

    def layers(self):
        return (*self.convs, self.shape, self.join, self.out)


def scores(truth, guess):
    """The share found, the share right when marked and the average F1 over the three groups."""
    table = np.zeros((3, 3), int)
    np.add.at(table, (truth, guess), 1)
    found = table.diagonal() / table.sum(1)
    right = table.diagonal() / np.maximum(table.sum(0), 1)
    f1 = 2 * found * right / np.maximum(found + right, 1e-9)
    return {"found": found.tolist(), "right_when_marked": right.tolist(), "f1": float(f1.mean())}


def validate(net, groups):
    """Scores each database apart and averages them, so the larger one does not decide alone."""
    net.eval()
    with torch.no_grad():
        parts = {name: scores(y, net(x, t).argmax(1).numpy()) for name, (x, t, y) in groups.items()}
    return {"f1": float(np.mean([p["f1"] for p in parts.values()])), **parts}


def shake(x):
    """Small shifts, changes of size and noise, so the network does not learn one machine by heart."""
    size = 1 + 0.4 * (torch.rand(len(x), 1, 1) - 0.5)
    return torch.roll(x, int(torch.randint(-3, 4, ())), 2) * size + torch.randn_like(x) * 0.03


def tensors(records):
    curves, times, groups = gather(records)
    return torch.tensor(curves), torch.tensor(times), groups


def train(name, seed):
    """One training run. Keeps the pass that does best on the validation patients."""
    torch.manual_seed(seed)
    torch.set_num_threads(1)
    setup = SETUPS[name]
    x, times, truth = tensors(TRAIN + (MORE_TRAIN if setup.more_patients else []))
    valid = {"arrhythmia": tensors(VALID), "supraventricular": tensors(MORE_VALID)}
    target = torch.tensor(truth)
    weight = torch.tensor((len(truth) / np.bincount(truth)) ** 0.5).float()
    weight /= weight.mean()

    net = Net(setup)
    steps = len(truth) // BATCH
    adam = torch.optim.AdamW(net.parameters(), 1e-3, weight_decay=2e-2)
    pace = torch.optim.lr_scheduler.OneCycleLR(adam, 3e-3, total_steps=EPOCHS * steps)
    best, kept = {"f1": -1.0}, None
    for epoch in range(EPOCHS):
        net.train()
        began = time.time()
        for i in torch.randperm(len(truth))[: steps * BATCH].split(BATCH):
            guess = net(shake(x[i]), times[i] + torch.randn(len(i), times.shape[1]) * 0.03)
            loss = F.cross_entropy(guess, target[i], weight=weight)
            adam.zero_grad()
            loss.backward()
            adam.step()
            pace.step()
        now = validate(net, valid)
        print(f"{name} seed {seed} pass {epoch + 1}: F1 {now['f1']:.3f}, {time.time() - began:.0f} s", flush=True)
        if now["f1"] > best["f1"]:
            best, kept = now, {k: v.clone() for k, v in net.state_dict().items()}
    RUNS.mkdir(exist_ok=True)
    torch.save(kept, RUNS / f"{name}-{seed}.pt")
    return {"seed": seed, "beats": len(truth), **best}


def compare(name):
    with ProcessPoolExecutor(len(SEEDS)) as pool:
        runs = list(pool.map(train, [name] * len(SEEDS), SEEDS))
    (RUNS / f"{name}.json").write_text(json.dumps(runs))


def choose():
    """The setup with the best average over its seeds, then the best seed of that setup."""
    runs = {name: json.loads((RUNS / f"{name}.json").read_text()) for name in SETUPS}
    average = {name: float(np.mean([run["f1"] for run in found])) for name, found in runs.items()}
    name = max(average, key=average.get)
    seed = max(runs[name], key=lambda run: run["f1"])["seed"]
    net = Net(SETUPS[name])
    net.load_state_dict(torch.load(RUNS / f"{name}-{seed}.pt", weights_only=True))
    comparison = {"chosen": name, "seed": seed, "average_f1": average, "runs": runs}
    (ROOT / "training" / "comparison.json").write_text(json.dumps(comparison, indent=1) + "\n")
    save(net.eval(), SETUPS[name])


def save(net, setup):
    """Writes the weights, the network's sizes and the scores the browser version has to reproduce."""
    parts = [p.detach().reshape(-1) for layer in net.layers() for p in (layer.weight, layer.bias)]
    weights = torch.cat(parts).numpy().astype("<f4")
    weights.tofile(ROOT / "model" / "weights.bin")
    info = {
        "classes": CLASSES,
        "rate": 360,
        "parameters": int(weights.size),
        "curves": net.curves,
        "times": net.times,
        "width": setup.width,
        "samples": [strip(net, record, start) for record, start in STRIPS],
    }
    (ROOT / "model" / "model.json").write_text(json.dumps(info))


def strip(net, record, start):
    signal, at, symbols = load(record)
    first, last = start * 360, start * 360 + 10800
    inside = (at > first + 100) & (at < last - 200)
    part, peaks = signal[first:last], at[inside] - first
    (np.round(part * 1000)).astype("<i2").tofile(ROOT / "samples" / f"{record}.bin")
    curves, times = beats(part, peaks)
    with torch.no_grad():
        expected = net(torch.tensor(curves), torch.tensor(times)).softmax(1).numpy()
    labels = [GROUP.get(s, -1) for s, keep in zip(symbols, inside, strict=True) if keep]
    return {
        "record": record,
        "start": start,
        "peaks": peaks.tolist(),
        "labels": labels,
        "expected": np.round(expected, 5).tolist(),
    }


if __name__ == "__main__":
    choice = sys.argv[1] if len(sys.argv) == 2 else ""
    if choice == "choose":
        choose()
    elif choice in SETUPS:
        compare(choice)
    else:
        sys.exit(f"Give one of: choose, {', '.join(SETUPS)}")
