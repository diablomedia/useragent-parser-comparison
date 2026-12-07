#!/usr/bin/env bash
set -euo pipefail

destination="$1"
revision="286809e09706ea891b9434ed875574d65e0ff6b7"

if [[ -f "$destination/regexes.yaml" ]] &&
   [[ "$(git -C "$destination" rev-parse HEAD 2>/dev/null || true)" == "$revision" ]]; then
    exit 0
fi

mkdir -p "$destination"
if [[ ! -d "$destination/.git" ]]; then
    git -C "$destination" init -q
    git -C "$destination" remote add origin https://github.com/ua-parser/uap-core.git
fi
git -C "$destination" fetch -q --depth 1 origin "$revision"
git -C "$destination" checkout -q --detach FETCH_HEAD
