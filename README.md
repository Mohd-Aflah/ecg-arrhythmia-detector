# ECG Arrhythmia Detector

Finds every heartbeat in an ECG recording and marks the ones that look unusual, drawn on real ECG paper in your browser. For learning only, not for diagnosis.

![ECG Arrhythmia Detector screenshot](docs/screenshot.png)

**Live demo:** https://mohd-aflah.github.io/ecg-arrhythmia-detector/

## Features

- Finds beats and sorts them into normal, early and ventricular
- Drawn to scale on ECG paper, where a small square is 0.04 seconds and 0.1 millivolts
- Five real recordings included, checked against the marks made by doctors
- Open your own recording as a text or CSV file
- Runs on your device, so recordings are never uploaded
- Full training code, with patients kept apart between training and testing

## Run it

It is a static site, so any web server works:

```bash
npx serve .
```

Then open the address it prints.

### Results

Measured on 47,576 beats in 21 recordings from people who were not in the training set. The whole browser version was tested, including finding the beats. It found 99.8% of them.

| Kind of beat | In the test | Found | Right when marked |
|---|---|---|---|
| Normal | 42,198 | 97.2% | 95.4% |
| Early, from above the ventricles | 1,782 | 26.9% | 39.7% |
| From the ventricles | 3,589 | 75.2% | 82.2% |

**It misses most early beats from above the ventricles**, and about one ventricular beat in four. In the included recording "Many early beats" it gets most beats wrong. That recording is there to show the weakness.

## Test it

```bash
npm test
```

The tests compare the browser model with PyTorch beat by beat, check beat finding against the doctors' marks, and check odd input such as a flat line.

## How it works

`src/ecg.js` finds beats from how fast the line moves. For each beat, a small neural network of 5,671 numbers looks at the shape of the beat and at three timing ratios, such as whether it came sooner than usual.

More detail is in [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md).

## Limits

- Not a medical device. If you have chest pain, a racing heart or feel faint, get medical help
- It was trained and tuned on recordings from only 22 people, made between 1975 and 1979
- It expects lead II. Other leads, and most smartwatch files, may be misread
- It does not name conditions such as atrial fibrillation or a heart attack
- Recordings with a pacemaker were left out of training and testing
- Record 202 was left out of the test, because it comes from the same person as record 201 in the training set

## Credits

- Data: [MIT-BIH Arrhythmia Database](https://physionet.org/content/mitdb/1.0.0/), Moody and Mark, 2001, on PhysioNet, [Open Data Commons Attribution License 1.0](https://opendatacommons.org/licenses/by/1-0/). The five strips in `samples/` come from it
- PhysioNet: Goldberger et al., Circulation 101(23), 2000

## Support

Questions or bugs: [support@aflah.xyz](mailto:support@aflah.xyz)

## Licence and copyright

Copyright © 2026 Mohammed Aflah ([aflah.xyz](https://aflah.xyz)). Released under the [MIT Licence](LICENSE). Third-party parts keep their own licences.
