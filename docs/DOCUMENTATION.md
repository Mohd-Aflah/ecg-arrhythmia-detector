# ECG Arrhythmia Detector: documentation

## Files

| File | Purpose |
|---|---|
| `src/ecg.js` | Beat finding, preparation, the network and file reading |
| `src/main.js` | The page and the ECG paper |
| `model/` | Trained weights and test results |
| `samples/` | Five 30-second strips, 360 values a second, 16-bit, in microvolts |
| `training/train.py` | Training |
| `training/evaluate.mjs` | Tests the whole browser version on the database |
| `test/ecg.test.js` | Tests |

## Opening your own recording

Use a text or CSV file with one voltage in millivolts per line. If a line has several numbers, the last one is used. Enter how many values there are per second. The first minute is shown.

## Training it yourself

1. Download the [database](https://physionet.org/content/mitdb/1.0.0/) and unpack it.
2. Run:

```bash
pip install -r training/requirements.txt
python training/train.py path/to/mitdb
node training/evaluate.mjs path/to/mitdb
```

Training takes a few minutes without a graphics card.

## How the data was split

Whole recordings were kept together, so no person is in both training and test. The best pass was chosen on five validation recordings. An early version of the test included record 202, which PhysioNet says belongs to the same person as record 201. It was removed and the results measured again. The model did not change.

## Support

support@aflah.xyz

Copyright © 2026 Mohammed Aflah
