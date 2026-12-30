# Sorting heartbeats with 22,387 numbers: what a better validation score was worth on 21 new people

Mohammed Aflah, 2026. Technical report, not peer reviewed.

## Abstract

This report describes a small detector that finds the heartbeats in an ECG recording and sorts them into normal beats, early beats from above the ventricles, and beats from the ventricles. A first version found few early beats. The question was whether a second input curve, more timing numbers and more training patients would repair this. Five designs were trained three times each and compared on 21 validation people. The mean F1 score rose from 0.569 to 0.812. The chosen design was then scored once on 47,576 beats of 21 other people, with beat finding included. It found more ventricular beats than the first version (89.4% against 75.2%) and more early beats (36.2% against 26.9%). But its early marks were right less often (24.7% against 39.7%), and it marked more normal beats wrongly. The large gain on the validation people did not carry over in full. One test person holds 1,382 of the 1,782 early beats, which makes the early figures very uncertain. The network runs in the browser in plain JavaScript. It is for learning only.

## Introduction

A long ECG recording holds thousands of beats, and only a few of them may be unusual. A program that sorts beats can save reading time, but only if it works on people it has never seen. The electrical signal differs a lot between people. A test that mixes beats of one person into both training and testing looks far better than real use would be.

This work asks:

1. Which of three changes helps a small beat classifier: richer inputs, more patients, or a wider network?
2. How much of the gain on validation people is left on new people?

The parts are known: beat shapes, times between beats, a small convolutional network and a split between patients. What this project adds is the full account. All fifteen training runs are recorded. The error counts of every test person are published. The whole program is scored, including the step that finds the beats, and the new version is compared with the old one on the same people, also where it got worse.

## Related work

The MIT-BIH Arrhythmia Database is the common test bed for this task [1, 2], and it is shared through PhysioNet [3]. De Chazal et al. proposed the split between patients that is used here, with features from the beat shape and the intervals between beats [4]. Luz et al. survey the methods for this task and the ways they are tested [5].

Pan and Tompkins described the classic real-time method for finding beats from the slope of the signal [6]. The finder used here follows the same idea with its own simple rules.

Neural networks for single beats include the patient-specific one-dimensional networks of Kiranyaz et al. [7], which learn from some beats of the patient under test. The present work never does that. Hannun et al. trained a much deeper network on a large private set of single-lead recordings and compared it with cardiologists [8].

## Data

| Use | People | Source |
|---|---|---|
| Training | 17 | MIT-BIH Arrhythmia Database |
| Training | 62 | MIT-BIH Supraventricular Arrhythmia Database [9] |
| Validation | 5 | Arrhythmia Database |
| Validation | 16 | Supraventricular Database, every fifth recording |
| Test | 21 | Arrhythmia Database |

Both databases are published on PhysioNet under the Open Data Commons Attribution License 1.0.

Training used 40,135 beats without the second database and 188,121 beats with it. The test holds 42,198 normal beats, 1,782 early beats and 3,589 ventricular beats. Another 7 beats have other marks. They count when the finding of beats is scored, but not in the sorting.

Whole recordings stay together. Four recordings with a pacemaker were left out. Record 202 was left out of the test because it belongs to the same person as record 201 in the training set.

**Groups.** Normal beats and bundle branch block beats form the first group. Early atrial and junctional beats form the second. Ventricular beats, ventricular escape beats and fusion beats form the third. Many papers keep fusion beats apart, so the third group here is not directly comparable with theirs.

**Reading.** The lead named MLII is used where present. Every signal is brought to 360 values a second.

## Method

**Finding beats.** The signal is averaged to 180 values a second. The slope over five points is squared and averaged over 18 points, or 0.1 seconds. A peak counts as a beat when it reaches 0.38 times the usual peak height nearby and at least a small fixed level. Peaks closer than 0.25 seconds are joined. The beat is placed at the largest distance from the local average.

**Inputs for one beat.**

- Curve 1: 128 points at 180 a second around the beat, with slow drift removed, divided by the median beat height of the recording.
- Curve 2: curve 1 minus the average curve of up to 32 beats before and 32 beats after it.
- Seven timing numbers. Let g be the gap before the beat, n the gap after it, and u the median of about 20 gaps nearby:

```
g / u,  n / u,  g / n,  g / (median of about 64 gaps),
g in seconds,  (gap before g) / u,  1 + median(|gap - u|) / u
```

Each timing number is cut to the range from 0 to 3, and 1 is subtracted. The old inputs are curve 1 and the first three timing numbers only.

**Network.** Four one-dimensional convolutions with kernels of 7, 5, 5 and 5, each followed by a ReLU and a maximum over 2 points. A linear layer reduces the result to a short list. The timing numbers, multiplied by 4, join there. Two more linear layers give three scores. The chosen network is twice as wide as the basic one and has 22,387 numbers.

**Training.** The loss is cross entropy. Each group is weighted by the square root of (all beats / beats in the group), and the weights are divided by their mean. The optimiser is AdamW [10] with weight decay 0.02 and a one-cycle learning rate with a peak of 0.003. There are 12 passes with batches of 128. Dropout is 0.4. The curves are shifted by up to 3 points, scaled by a factor from 0.8 to 1.2 and given small noise, and the timing numbers get small noise too.

## Experiments

**Choosing the design.** Each of the five designs was trained with seeds 1, 2 and 3. After every pass the F1 score was computed for each group:

```
found = right marks of the group / beats of the group
right = right marks of the group / all marks of the group
F1    = 2 * found * right / (found + right)
```

The score of a run is the mean F1 of the three groups, computed for each database apart and then averaged. The best pass of each run is kept. The design with the best mean over three seeds wins, and its best seed is used.

**Final test.** The browser version finds the beats itself and then sorts them. A found beat matches a mark of the doctors when they are at most 0.15 seconds apart. A missed beat counts as not found in its group.

**Uncertainty.** Beats of one person are alike, so the 21 people are drawn again with replacement 10,000 times, not the beats [11]. The 2.5 and 97.5 percent points are given as 95% ranges.

**Blindness.** The test people were not used to choose anything in this round. But the first version had already been scored on them, and its weak early row was the reason for this work. The goal was therefore not set blind.

**Simple baseline.** Marking every beat as normal would be right for 88.7% of the sorted beats (42,198 of 47,569) and would find no unusual beat at all.

## Results

**Validation, mean F1**

| Design | Mean | Seeds 1, 2, 3 |
|---|---|---|
| Old inputs | 0.569 | 0.602, 0.561, 0.543 |
| New inputs | 0.714 | 0.717, 0.719, 0.707 |
| Old inputs, 62 more people | 0.712 | 0.726, 0.703, 0.708 |
| New inputs, 62 more people | 0.791 | 0.774, 0.788, 0.810 |
| New inputs, 62 more people, twice as wide | 0.812 | 0.810, 0.822, 0.804 |

![The five designs compared, as the site shows them](pictures/designs-dark.png)

**Test, 21 people.** The beat finder found 99.8% of the beats, and 0.5% of its beats do not exist.

| Group | Found | 95% range | First version |
|---|---|---|---|
| Normal | 93.6% | 89.6 to 97.0% | 97.2% |
| Early | 36.2% | 28.1 to 79.4% | 26.9% |
| Ventricular | 89.4% | 73.0 to 98.4% | 75.2% |

| Group | Right when marked | 95% range | First version |
|---|---|---|---|
| Normal | 96.7% | 91.2 to 99.8% | 95.4% |
| Early | 24.7% | 4.4 to 53.6% | 39.7% |
| Ventricular | 79.8% | 57.4 to 91.6% | 82.2% |

**Change from the first version, in points, on the same people**

| Group | Found, 95% range of the change | Right when marked, 95% range of the change |
|---|---|---|
| Normal | -6.5 to -1.3 | +0.4 to +2.4 |
| Early | +7.1 to +25.0 | -24.6 to -2.3 |
| Ventricular | +4.1 to +24.3 | -13.4 to +6.7 |

**One F1 per group.** Computed for this report from the published counts, F1 on the test people is 0.951 for normal, 0.294 for early and 0.844 for ventricular beats. The first version had 0.963, 0.321 and 0.785. The share of all beats sorted rightly fell from 92.9% to 91.2%.

**One person.** Record 232 holds 1,382 of the 1,782 early beats, and 985 of them were marked normal. Without that record the network finds 67.3% of the early beats, and 12.1% of its early marks are right. For the first version the same figures are 54.5% and 23.1%.

**Where false early marks come from.** Record 219 alone gives 613 normal beats marked early, and record 222 gives 380.

![Every test person on their own](pictures/people.png)

## Discussion

On the validation people both changes helped by themselves, new inputs and more patients, and together they helped more. The extra width gave a small further gain, and the runs overlap: the best run of the narrower network (0.810) is as good as the middle run of the wider one.

On the test people the picture is mixed. The ventricular group improved clearly in what is found, and its F1 rose. The early group shows a trade: more beats found, many more false marks, and a slightly lower F1. Overall accuracy fell. Someone who looks only at the share found would call this progress. Someone who has to check each early mark would not.

Two causes are likely, but neither was tested. The added patients come from a database made for supraventricular arrhythmias, so the network may have learned to expect early beats. And the same validation people were used to pick the pass, the design and the seed, so their score is too friendly.

The wide ranges are a result in themselves. With 21 people, and most early beats in one of them, a single early figure says little. Any work that reports one number for this group on this test set has the same problem.

## Limits

- 21 test people from one database.
- The early group rests on record 232 for most of its beats.
- Early versions of the model had been scored on the same test people.
- Pacemaker recordings were left out, so the behaviour on them is unknown.
- Only lead II was considered. Other leads and smartwatch files may be misread.
- The detector does not name conditions such as atrial fibrillation or a heart attack.
- The results of the first version are stored as counts in `training/previous.json`. The weights that gave them are not among the current files, so that row cannot be recomputed from them.

## Ethics and safe use

This is not a medical device. Anyone with chest pain, a racing heart or a feeling of faintness needs medical help and not a web page. Missed beats and false marks are both common, as the tables show, and the site says so.

Recordings opened on the site are read on the visitor's own device and are not uploaded. The databases are public and carry no names. The five sample strips were chosen by what the doctors had marked, before any model was looked at.

## Reproducing this work

`npm test` compares the browser network with the recorded PyTorch scores beat by beat, and recomputes the reported shares from the counts of each person.

To repeat the training on Linux with Python 3.13:

```
sh training/download.sh
pip install -r training/requirements.txt
python training/train.py old_inputs        (and the other four designs)
python training/train.py choose
node training/evaluate.mjs
```

The download script checks every file against the hashes of PhysioNet. The package versions are pinned with hashes. The workflow `.github/workflows/train.yml` does the training and the choice on GitHub. The test is started by hand afterwards. Validation results of the best pass of all fifteen runs are in `training/comparison.json`. The scores of the other passes were printed but not saved.

## References

1. G. B. Moody, R. G. Mark. The impact of the MIT-BIH Arrhythmia Database. IEEE Engineering in Medicine and Biology Magazine 20(3), 45-50, 2001. https://doi.org/10.1109/51.932724
2. G. Moody, R. Mark. MIT-BIH Arrhythmia Database. PhysioNet, 2005. https://doi.org/10.13026/C2F305
3. A. L. Goldberger et al. PhysioBank, PhysioToolkit, and PhysioNet. Circulation 101(23), 2000. https://doi.org/10.1161/01.CIR.101.23.e215
4. P. de Chazal, M. O'Dwyer, R. B. Reilly. Automatic Classification of Heartbeats Using ECG Morphology and Heartbeat Interval Features. IEEE Transactions on Biomedical Engineering 51(7), 1196-1206, 2004. https://doi.org/10.1109/TBME.2004.827359
5. E. J. da S. Luz, W. R. Schwartz, G. Cámara-Chávez, D. Menotti. ECG-based heartbeat classification for arrhythmia detection: A survey. Computer Methods and Programs in Biomedicine 127, 144-164, 2016. https://doi.org/10.1016/j.cmpb.2015.12.008
6. J. Pan, W. J. Tompkins. A Real-Time QRS Detection Algorithm. IEEE Transactions on Biomedical Engineering BME-32(3), 230-236, 1985. https://doi.org/10.1109/TBME.1985.325532
7. S. Kiranyaz, T. Ince, M. Gabbouj. Real-Time Patient-Specific ECG Classification by 1-D Convolutional Neural Networks. IEEE Transactions on Biomedical Engineering 63(3), 664-675, 2016. https://doi.org/10.1109/TBME.2015.2468589
8. A. Y. Hannun, P. Rajpurkar, M. Haghpanahi, G. H. Tison, C. Bourn, M. P. Turakhia, A. Y. Ng. Cardiologist-level arrhythmia detection and classification in ambulatory electrocardiograms using a deep neural network. Nature Medicine 25(1), 65-69, 2019. https://doi.org/10.1038/s41591-018-0268-3
9. S. D. Greenwald. The MIT-BIH Supraventricular Arrhythmia Database. PhysioNet, 1992. https://doi.org/10.13026/C2V30W
10. I. Loshchilov, F. Hutter. Decoupled Weight Decay Regularization. 2017. https://arxiv.org/abs/1711.05101
11. B. Efron. Bootstrap Methods: Another Look at the Jackknife. The Annals of Statistics 7(1), 1-26, 1979. https://doi.org/10.1214/aos/1176344552
