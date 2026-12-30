# ECG Arrhythmia Detector

Finds every heartbeat in an ECG recording and marks the ones that look unusual, drawn on real ECG paper in your browser. For learning only, not for diagnosis.

![A recording with every beat marked](docs/pictures/recording.png)

**Live:** https://ecg.aflah.xyz/ · **Documentation:** https://ecg.aflah.xyz/documentation/ · **Paper:** [docs/PAPER.md](docs/PAPER.md)

| Every test person on their own | Five designs compared, dark theme | Documentation in the site |
|---|---|---|
| ![Every test person on their own](docs/pictures/people.png) | ![Five designs compared, dark theme](docs/pictures/designs-dark.png) | ![Documentation in the site](docs/pictures/documentation.png) |

## Features

- Finds beats and sorts them into normal, early and ventricular
- Drawn to scale on ECG paper, where a small square is 0.04 seconds and 0.1 millivolts
- Five real recordings included, checked against the marks made by doctors
- Open your own recording as a text or CSV file
- Runs on your device, so recordings are never uploaded
- Full training code, with patients kept apart between training and testing
- Compared five designs on validation patients before one test on 21 other people

## Run it

It is a static site, so any web server works:

```bash
npx serve .
```

Then open the address it prints.

### Results

Measured on 47,576 beats in 21 recordings from people who were not used for training or for choosing settings. The whole browser version was tested, including finding the beats. It found 99.8% of them. Brackets hold 95% ranges, from drawing the 21 people again 10,000 times.

| Kind of beat | In the test | Found | First version | Right when marked | First version |
|---|---|---|---|---|---|
| Normal | 42,198 | 93.6% (89.6% to 97.0%) | 97.2% | 96.7% (91.2% to 99.8%) | 95.4% |
| Early, from above the ventricles | 1,782 | 36.2% (28.1% to 79.4%) | 26.9% | 24.7% (4.4% to 53.6%) | 39.7% |
| From the ventricles | 3,589 | 89.4% (73.0% to 98.4%) | 75.2% | 79.8% (57.4% to 91.6%) | 82.2% |

**It is better at some things and worse at others.** It finds clearly more ventricular beats and more early beats than the first version. But it also raises more false alarms: three in four of its early marks are wrong. Both together (F1), early beats became slightly worse, from 0.321 to 0.294. The share of all beats sorted rightly fell too, from 92.9% to 91.2%.

**One person decides the early row.** Record 232 holds 1,382 of the 1,782 early beats. Without it, the model finds 67.3% of early beats (first version 54.5%) and 12.1% of its early marks are right (first version 23.1%). The recording "Many early beats" comes from this person and shows the weakness.

### How the design was chosen

Five designs were trained three times each and compared on 21 validation people. The score is the average F1 over the three kinds of beat and two databases:

| Design | Average | Each run |
|---|---|---|
| First version: one curve, three timing numbers | 0.569 | 0.602 0.561 0.543 |
| Two curves, seven timing numbers | 0.714 | 0.717 0.719 0.707 |
| First version, 62 more people | 0.712 | 0.726 0.703 0.708 |
| New inputs, 62 more people | 0.791 | 0.774 0.788 0.810 |
| New inputs, 62 more people, larger network | 0.812 | 0.810 0.822 0.804 |

The last one was chosen before the test people were scored. Its gain was much smaller on them than on the validation people. Nothing was changed after seeing the test result.

## Test it

```bash
npm test
```

The tests compare the browser model with PyTorch beat by beat, check beat finding against the doctors' marks, recompute the reported results, and check odd input such as a flat line.

## How it works

![Architecture of ECG Arrhythmia Detector](docs/architecture.svg)

`src/ecg.js` finds beats from how fast the line moves. For each beat, a small neural network of 22,387 numbers looks at the shape of the beat, how that shape differs from its neighbours, and seven timing numbers, such as whether it came sooner than usual.

## Limits

- Not a medical device. If you have chest pain, a racing heart or feel faint, get medical help
- It was trained and tuned on short recordings of 100 people
- It expects lead II. Other leads, and most smartwatch files, may be misread
- It does not name conditions such as atrial fibrillation or a heart attack
- Recordings with a pacemaker were left out of training and testing
- Record 202 was left out of the test, because it comes from the same person as record 201 in the training set

## Documentation

| Page | What it answers |
|---|---|
| [Overview](https://ecg.aflah.xyz/documentation/overview/) | What the detector does and how it reads one beat. |
| [Run it and results](https://ecg.aflah.xyz/documentation/results/) | Start it on your computer, and what 47,576 test beats say about it. |
| [Data](https://ecg.aflah.xyz/documentation/data/) | Which people were used for training, for choosing and for the one test, and how to open your own file. |
| [Training and code](https://ecg.aflah.xyz/documentation/training/) | Train the five designs again, and where everything is. |
| [Limits](https://ecg.aflah.xyz/documentation/limits/) | What it must not be used for, and where it goes wrong. |
| [Research paper](https://ecg.aflah.xyz/documentation/paper/) | Question, method, data, results, failures and references. |

The pages are built from this file and [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md) by `node site/build.mjs`, and the tests fail when they are out of date.

## Credits

- Typeface [Public Sans](https://github.com/uswds/public-sans), SIL Open Font Licence, and icons from [Phosphor](https://phosphoricons.com), MIT
- Data: [MIT-BIH Arrhythmia Database](https://physionet.org/content/mitdb/1.0.0/), Moody and Mark, 2001, on PhysioNet, [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/). The five strips in `samples/` come from it
- More training data: [MIT-BIH Supraventricular Arrhythmia Database](https://physionet.org/content/svdb/1.0.0/), Greenwald, 1990, on PhysioNet, Open Data Commons Attribution License 1.0
- PhysioNet: Goldberger et al., Circulation 101(23), 2000

## Support

Questions or bugs: [support@aflah.xyz](mailto:support@aflah.xyz)

## Licence and copyright

Copyright © 2026 Mohammed Aflah ([aflah.xyz](https://aflah.xyz)). Released under the [MIT Licence](LICENSE). Third-party parts keep their own licences.
