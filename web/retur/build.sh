#!/usr/bin/env bash
# Membangun halaman Pantau Retur ke dist/retur/ (dibuka di Business Manager: /raksa/retur/).
# Butuh: npm i @supabase/supabase-js@2 esbuild (di folder ini atau NODE_PATH).
set -euo pipefail
cd "$(dirname "$0")"
VERSI="${RETUR_VERSI:-$(date +%y%m%d%H%M)}"
mkdir -p ../dist/retur
npx esbuild retur.js --bundle --minify --target=es2020 --format=iife --outfile=../dist/retur/retur.js --log-level=warning
sed "s/__VERSI__/$VERSI/g" index.html > ../dist/retur/index.html
echo "Pantau Retur $VERSI siap di dist/retur/"
