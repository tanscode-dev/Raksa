#!/usr/bin/env bash
# Membangun halaman Stock Opname ke dist/so/ (dibuka di Business Manager: /raksa/so/).
# Butuh: npm i @supabase/supabase-js@2 esbuild (di folder ini atau NODE_PATH).
set -euo pipefail
cd "$(dirname "$0")"
VERSI="${SO_VERSI:-$(date +%y%m%d%H%M)}"
mkdir -p ../dist/so
npx esbuild so.js --bundle --minify --target=es2020 --format=iife --outfile=../dist/so/so.js --log-level=warning
sed "s/__VERSI__/$VERSI/g" index.html > ../dist/so/index.html
echo "Stock Opname $VERSI siap di dist/so/"
