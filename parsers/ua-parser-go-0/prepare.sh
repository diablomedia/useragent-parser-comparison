#!/usr/bin/env bash
set -euo pipefail

adapter_dir="$(cd "$(dirname "$0")" && pwd)"
"$adapter_dir/../_shared/prepare-uap-core.sh" "$adapter_dir/data/uap-core"
cd "$adapter_dir"
go mod download
go build -o build/parse ./scripts
