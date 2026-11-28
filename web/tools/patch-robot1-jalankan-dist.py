#!/usr/bin/env python3
"""Robot 1: tombol "Jalankan sekarang" di Raksa benar-benar menjalankan robot (28 Nov 2026).

Sebelumnya tombol hanya membuka halaman GitHub Actions. Sekarang memanggil RPC
public.robot1_jalankan (Business Manager) -> private.robot_picu -> GitHub workflow_dispatch
robot1.yml (3 hari terakhir), sama seperti jadwal 09.00/13.00. Hanya Owner/Admin.
Riwayat dimuat ulang tiap 15 detik selama 6 menit supaya status & captcha langsung tampil.

Pemakaian: python3 tools/patch-robot1-jalankan-dist.py dist/app.js
"""
import sys

p = sys.argv[1]
s = open(p, encoding="utf-8").read()
if "robot1_jalankan" in s:
    sys.exit("[robot1-jalankan] sudah dipasang")


def ganti(lama, baru, n=1, ket=""):
    global s
    c = s.count(lama)
    if c != n:
        sys.exit(f"[robot1-jalankan] '{ket or lama[:60]}' ditemukan {c}x, diharapkan {n}x")
    s = s.replace(lama, baru)


# 1) state + fungsi jalankan di komponen kartu Robot 1
ganti(
    'function RaksaRobot1Cloud(){const R=window.__RAKSA,[runs,setRuns]=w.useState(null),[sibuk,setSibuk]=w.useState(!1),',
    'function RaksaRobot1Cloud(){const R=window.__RAKSA,{toast:toast1}=gt(),[minta1,setMinta1]=w.useState(!1),[runs,setRuns]=w.useState(null),[sibuk,setSibuk]=w.useState(!1),',
    ket="awal komponen Robot 1",
)
ganti(
    'muat=async()=>setRuns(await R.riwayatRobot1());',
    'muat=async()=>setRuns(await R.riwayatRobot1()),jalankan1=async()=>{setMinta1(!0);try{const{data,error}=await R.sb.rpc("robot1_jalankan",{p_hari:3});'
    'const pesan=error?String(error.message||error):data;toast1&&toast1(pesan||"Robot 1 diminta jalan",error?"warn":void 0);'
    'if(!error){let n=0;const t=setInterval(()=>{n++,muat(),n>=24&&clearInterval(t)},15e3)}}finally{setMinta1(!1)}};',
    ket="fungsi muat Robot 1",
)

# 2) tautan GitHub diganti tombol
ganti(
    '__h("a",{href:R.githubActions,target:"_blank",rel:"noopener",className:"inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-n-200 hover:bg-n-50"},"Jalankan sekarang di GitHub")',
    '__h(be,{size:"sm",variant:"secondary",disabled:minta1,onClick:jalankan1},minta1?"Meminta\\u2026":"Jalankan Robot 1 sekarang")',
    ket="tautan GitHub Robot 1",
)

open(p, "w", encoding="utf-8").write(s)
print("[robot1-jalankan] OK")
