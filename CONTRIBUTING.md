# Contributing

Thank you for helping. This project is for learning only. It is not a medical device, and the notices that say so must stay as they are.

## Set up

You need Node.js. The tests on GitHub run with Node.js 22.

```bash
npm ci --ignore-scripts
```

## Check your change

```bash
npm run site -- --check
npm test
```

The first command fails when the documentation pages are out of date. `npm run site` writes them again from `README.md` and `docs/`.

The second command runs every file in `test/`. It takes a few seconds.

Both must pass. GitHub runs the same commands on every push.

## Look at it

```bash
npx serve .
```

Then open the address it prints.

## Rules

- Add a test for what you change. A fix starts with a test that fails
- Formatting follows `.prettierrc`. To format a file: `npx prettier@3 --write test/beats.test.js`
- Write texts in short, plain sentences
- The figures in `README.md` and `docs/PAPER.md` come from `model/model.json`, `training/previous.json` and `training/comparison.json`. `test/texts.test.js` compares them, so do not change one without the other
- `src/ecg.js` and `beats()` in `training/recordings.py` must do the same sums. If you change one, change the other and train again
- The files in `model/` and `samples/` come from training. Do not edit them by hand
- The pages in `documentation/` are written by `site/build.mjs`. Change `README.md` or `docs/` and build them again
- Training needs Python with PyTorch and the two databases. It is not part of `npm test`
- Do not commit `node_modules/`, `training/data/` or `training/runs/`

## Security

Do not report a security problem in a public issue. See [SECURITY.md](SECURITY.md).
