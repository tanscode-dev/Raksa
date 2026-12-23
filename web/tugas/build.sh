#!/usr/bin/env bash
# Membangun halaman Tugas ke dist/tugas/ (dibuka di Business Manager: /raksa/tugas/).
# Butuh: npm i @supabase/supabase-js@2 esbuild (di folder ini atau NODE_PATH).
set -euo pipefail
cd "$(dirname "$0")"
VERSI="${TUGAS_VERSI:-$(date +%y%m%d%H%M)}"
mkdir -p ../dist/tugas
npx esbuild tugas.js --bundle --minify --target=es2020 --format=iife --outfile=../dist/tugas/tugas.js --log-level=warning
sed "s/__VERSI__/$VERSI/g" index.html > ../dist/tugas/index.html
cp sw.js ../dist/tugas/sw.js
echo "Tugas $VERSI siap di dist/tugas/"
