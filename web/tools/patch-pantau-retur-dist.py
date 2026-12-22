#!/usr/bin/env python3
"""Pantau Retur (22 Des 2026): menu "Pantau Retur" di Raksa membuka halaman /raksa/retur/
(scan paket retur saat diterima dari kurir + daftar retur yang belum sampai, dengan pesan untuk CS).

- Menu kiri: item "Pantau Retur" untuk Owner, Admin, dan Karyawan (karyawan hanya scan terima).
- go("pantauretur") pindah ke /raksa/retur/ (halaman terpisah, seperti Stock Opname).
- Notifikasi "retur lebih dari 7 hari belum diterima gudang" tombolnya membuka Pantau Retur.

Pemakaian: python3 tools/patch-pantau-retur-dist.py dist/app.js
"""
import sys

p = sys.argv[1]
s = open(p, encoding="utf-8").read()
if '"pantauretur"' in s:
    sys.exit("[pantau-retur] sudah dipasang")


def ganti(lama, baru, n=1, ket=""):
    global s
    c = s.count(lama)
    if c != n:
        sys.exit(f"[pantau-retur] '{ket or lama[:60]}' ditemukan {c}x, diharapkan {n}x")
    s = s.replace(lama, baru)


# 1) item menu setelah Retur
ganti('{id:"retur",label:"Retur",icon:kj,roles:["OWNER","ADMIN"],jenis:"RETUR"},',
      '{id:"retur",label:"Retur",icon:kj,roles:["OWNER","ADMIN"],jenis:"RETUR"},{id:"pantauretur",label:"Pantau Retur",icon:kj,roles:["OWNER","ADMIN","KARYAWAN"]},',
      ket="menu Retur")

# 2) navigasi ke halaman terpisah
ganti('go:(Y,j)=>{var F;o(j||null),s(Y),g(!1),',
      'go:(Y,j)=>{var F;if(Y==="pantauretur"){location.href="/raksa/retur/";return}o(j||null),s(Y),g(!1),',
      ket="go()")

# 3) notifikasi retur > 7 hari: buka Pantau Retur (rincian resi, kurir, pesan CS)
ganti('retur lebih dari 7 hari belum diterima gudang`,apa:"Paket seharusnya sudah kembali. Cek fisik barang di gudang lalu input di menu Retur. Kalau paket hilang, ajukan klaim ke marketplace.",aksi:"Lihat pesanan",daftar:p7.map(k=>({nomor:k.nomor,ket:k.toko+" \\xB7 "+Math.floor((Date.now()-Date.parse(k.batal||k.dibuat))/864e5)+" hari"}))}',
      'retur lebih dari 7 hari belum diterima gudang`,apa:"Paket seharusnya sudah kembali. Buka Pantau Retur: cek mana yang sudah discan tiba, lalu salin pesan untuk CS marketplace / kurir dari rinciannya. Kalau paket hilang, ajukan klaim.",aksi:"Buka Pantau Retur",page:"pantauretur"}',
      ket="notif retur 7 hari")

open(p, "w", encoding="utf-8").write(s)
print("[pantau-retur] terpasang")
