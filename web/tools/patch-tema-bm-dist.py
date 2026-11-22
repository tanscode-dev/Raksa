#!/usr/bin/env python3
"""Tema Raksa ikut Business Manager (22/11/2026).

Sebelumnya Raksa membaca pilihan tema lamanya sendiri ("raksa-raksa-theme") saat dibuka,
lalu MENIMPA tema BM dengan pilihan lama itu -> aplikasi lain ikut berubah / tidak seragam.
Sekarang bila bar BM (window.BMTema) ada, tema BM yang jadi acuan.
"""
import sys, pathlib

DIST = pathlib.Path(__file__).resolve().parent.parent / "dist"
LAMA, BARU = "1.0.2611201330", sys.argv[1] if len(sys.argv) > 1 else "1.0.2611221200"

def ganti(teks, a, b, n=1):
    c = teks.count(a)
    if c != n:
        raise SystemExit(f"Potongan ditemukan {c}x (harus {n}x): {a[:90]}")
    return teks.replace(a, b)

p = DIST / "boot.js"
s = p.read_text(encoding="utf-8")
s = ganti(s, 'try{let t=localStorage.getItem("raksa-raksa-theme");(t==="dark"||t==="light")&&(document.documentElement.dataset.theme=t)}catch{}',
             'try{if(window.BMTema)document.documentElement.dataset.theme=BMTema.gelap()?"dark":"light";else{let t=localStorage.getItem("raksa-raksa-theme");(t==="dark"||t==="light")&&(document.documentElement.dataset.theme=t)}}catch{}')
s = ganti(s, f'es="{LAMA}"', f'es="{BARU}"')
p.write_text(s, encoding="utf-8")

p = DIST / "app.js"
s = p.read_text(encoding="utf-8")
s = ganti(s, '[u,c]=w.useState(()=>{const Y=document.documentElement.dataset.theme;',
             '[u,c]=w.useState(()=>{if(window.BMTema)return BMTema.gelap()?"dark":"light";const Y=document.documentElement.dataset.theme;')
p.write_text(s, encoding="utf-8")

for f in ["sw.js", "index.html", "raksa/index.html"]:
    q = DIST / f
    t = q.read_text(encoding="utf-8")
    if t.count(LAMA) < 1:
        raise SystemExit(f"Versi lama tidak ada di {f}")
    q.write_text(t.replace(LAMA, BARU), encoding="utf-8")
print("OK", BARU)
