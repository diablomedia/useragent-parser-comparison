#!/usr/bin/env bash
set -euo pipefail

adapter_dir="$(cd "$(dirname "$0")" && pwd)"
source_dir="$adapter_dir/source"
revision="bc4494ccd1a7ff474d13b5c3e3cf37a6d2c72f52"

"$adapter_dir/../_shared/prepare-uap-core.sh" "$adapter_dir/data/uap-core"
if [[ ! -d "$source_dir/.git" ]]; then
    mkdir -p "$source_dir"
    git -C "$source_dir" init -q
    git -C "$source_dir" remote add origin https://github.com/ua-parser/uap-cpp.git
fi
if [[ "$(git -C "$source_dir" rev-parse HEAD 2>/dev/null || true)" != "$revision" ]]; then
    git -C "$source_dir" fetch -q --depth 1 origin "$revision"
    git -C "$source_dir" checkout -q --detach FETCH_HEAD
fi
cmake -S "$adapter_dir" -B "$adapter_dir/build" -DCMAKE_BUILD_TYPE=Release
cmake --build "$adapter_dir/build" --config Release -j 2
