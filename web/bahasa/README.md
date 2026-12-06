# Multi bahasa (EN / 中文 + pinyin) untuk semua aplikasi Business Manager

- `bm-terjemah.js` — mesin penerjemah layar. Dimuat oleh BM (layout) dan `bm-bar.js` (Seller, Raksa, SO, Invoice, Hitung)
  dari `/raksa/bahasa/bm-terjemah.js`. Bahasa dari cookie `bm-lang` (id/en/zh), pinyin dari `data-pinyin` di `<html>`.
- `tr/*.tsv` — kamus: `teks Indonesia<TAB>English<TAB>中文`. `{0}` `{1}` untuk angka/nama. Terjemahan natural, bukan harfiah.
- Bangun: `cd web/bahasa && NODE_PATH=... node bangun.js` → `web/bahasa/bm-kamus.json` (build.sh menyalin ke dist/bahasa) (pinyin otomatis dari pinyin-pro,
  polifon dikoreksi di `betulkan()`), lalu salin `bm-terjemah.js` ke `web/dist/bahasa/`.
- Teks yang belum ada di kamus tetap tampil dalam Bahasa Indonesia.
