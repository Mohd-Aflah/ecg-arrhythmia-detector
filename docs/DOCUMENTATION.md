# ECG Arrhythmia Detector: documentation

## Files

| File | Purpose |
|---|---|
| `src/ecg.js` | Beat finding, preparation, the network and file reading |
| `src/main.js` | The page: the ECG paper, the results, the test people and the designs |
| `site/` | Menu, address and chapters of the site, and `build.mjs`, which writes the documentation pages |
| `docs/PAPER.md` | The research paper: question, method, data, results, limits and references |
| `kit/` | Shared frame, typeface and icons |
| `model/` | Trained weights and test results |
| `samples/` | Five 30-second strips, 360 values a second, 16-bit, in microvolts |
| `training/download.sh` | Downloads both databases and checks their hashes |
| `training/recordings.py` | Reads recordings and splits the people |
| `training/train.py` | Trains the five designs and chooses one |
| `training/comparison.json` | Validation results of every run |
| `training/evaluate.mjs` | Tests the whole browser version on the database |
| `test/ecg.test.js` | Tests |

## Opening your own recording

Use a text or CSV file with one voltage in millivolts per line. If a line has several numbers, the last one is used. Enter how many values there are per second. The first minute is shown.

## Training it yourself

```bash
sh training/download.sh
pip install -r training/requirements.txt
for setup in old_inputs new_inputs old_inputs_more_patients new_inputs_more_patients wider_new_inputs_more_patients; do
  python training/train.py $setup
done
python training/train.py choose
node training/evaluate.mjs
```

`requirements.txt` lists exact files for Python 3.13 on Linux. On other systems, install `numpy` and `torch` instead.

The Train workflow in `.github/workflows/train.yml` does the same on GitHub, one design per computer. Start it by hand.

## How the data was split

| Use | People | Source |
|---|---|---|
| Training | 17 | Arrhythmia database |
| Training | 62 | Supraventricular database |
| Validation | 5 | Arrhythmia database |
| Validation | 16 | Supraventricular database, every fifth recording |
| Test | 21 | Arrhythmia database, the usual test set in research |

Whole recordings were kept together, so no person is in both training and test. Record 202 is left out because PhysioNet says it belongs to the same person as record 201.

The first version had already been scored on these 21 people, and its weak early row is why this work was done. So the test people were not used to choose anything, but the goal was not set blind.


## Support

support@aflah.xyz

Copyright © 2026 Mohammed Aflah
