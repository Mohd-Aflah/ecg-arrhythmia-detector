#!/bin/sh
# Downloads both databases from PhysioNet's public mirror into training/data. Copyright (c) 2026 Mohammed Aflah. MIT Licence.
set -eu
cd "$(dirname "$0")"
for name in mitdb svdb; do
  site="https://physionet-open.s3.amazonaws.com/$name/1.0.0"
  mkdir -p "data/$name"
  cd "data/$name"
  curl -sSf --retry 3 -O "$site/RECORDS" -O "$site/SHA256SUMS.txt"
  tr -d '\r' < RECORDS | grep . | while read -r record; do
    for kind in hea dat atr; do echo "$site/$record.$kind"; done
  done | xargs -n 1 -P 8 curl -sSf --retry 3 -O
  grep -E ' [0-9]+\.(hea|dat|atr)$' SHA256SUMS.txt | sha256sum --check --quiet
  cd ../..
done
