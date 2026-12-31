# Changelog

All notable changes to this project are written down here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). No numbered version has been released yet, so the earlier entries are grouped by the date of their commits.

## [Unreleased]

### Added

- Tests for beat finding and timing on made-up recordings, where the right answer is known: places, the gap in seconds, an early beat, other sampling rates, very short recordings and marks at the first and last values (`test/beats.test.js`)
- More tests for reading recording files (`test/files.test.js`)
- Tests that count the recorded shares and ranges again from the 21 test people, and check the figures in `README.md` and `docs/PAPER.md` against them (`test/texts.test.js`)
- Tests that the page has every element and every example recording the script uses (`test/page.test.js`)
- `CHANGELOG.md`, `CONTRIBUTING.md` and `SECURITY.md`

### Changed

- The files table in the documentation names the `test/` folder, not one test file

## 2026-12-31

### Changed

- The project has its own look and new pictures
- The texts were brought in line with the recorded results

## 2026-12-30

### Added

- A research paper about the project, `docs/PAPER.md`, linked from the documentation
- Documentation pages inside the site, built from `README.md` and `docs/` by `site/build.mjs`

### Changed

- The site was rebuilt as a tool with its documentation inside
- The first menu group is named Work
- Generated documentation pages are left out of the search for repeated code

## 2026-12-29

### Added

- A comparison of five training setups, with a second database and more timing numbers (`training/train.py`, `training/recordings.py`, `training/comparison.json`)
- The new model, with what got better and what got worse than the first version (`training/previous.json` holds the first version's counts)
- Tests on every push
- The project's own address, ecg.aflah.xyz

### Changed

- The browser reads the new inputs: two curves and seven timing numbers
- The code was formatted with Prettier
- The training packages are locked, and models are loaded strictly

### Fixed

- The training workflow
- A beat mark at the very end of a recording is allowed

## 2026-12-28

### Added

- ECG arrhythmia detector tested on separate patients: beat finding, the network in plain JavaScript, the page, the training code, the trained model and five example recordings
