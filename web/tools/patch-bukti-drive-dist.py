#!/usr/bin/env python3
"""Foto & video bukti diunggah langsung ke Google Drive (24 Des 2026), menggantikan kotak tempel link.
Formulir Konfirmasi, Komplain, Retur, Barang Rusak, Barang Masuk, dan rincian kasusnya. Pending tetap seperti semula.
Kasus lama & link lamanya tidak diubah. Pemakaian (dari web/): python3 tools/patch-bukti-drive-dist.py
"""
import pathlib, subprocess, sys

APP = pathlib.Path("dist/app.js"); s = APP.read_text(encoding="utf-8")
if "RkBukti" in s: sys.exit("[bukti-drive] sudah dipasang")
def ganti(lama, baru, ket):
    global s
    n = s.count(lama)
    if n != 1: sys.exit(f"[bukti-drive] '{ket}' ditemukan {n}x")
    s = s.replace(lama, baru)

# 1) pembungkus React
ganti("function $ve({jenis:e8,onDone:t,prefill:r}){var te;",
      'function RkBuktiKotak(p){const r=w.useRef(null),k=w.useRef(p);k.current=p;w.useEffect(()=>window.RkBukti.pasang(r.current,()=>k.current),[p.kunci.join("|")]);return f.jsx("div",{ref:r,className:p.className})}'
      "function $ve({jenis:e8,onDone:t,prefill:r}){var te;const[rkG]=w.useState(()=>window.RkBukti.baru());", "formulir input")
# 2) kotak link -> kotak unggah (Pending tetap link)
i = s.index('children:[e8==="KOMPLAIN"?f.jsxs(f.Fragment,{children:[f.jsxs(de,{label:"Link video/foto packing"')
j = s.index('f.jsxs(de,{label:"Link foto/video bukti"', i)
s = (s[:i] + 'children:[e8!=="PENDING"?f.jsx(RkBuktiKotak,{formulir:!0,boleh:!0,pemilik:o,kunci:[rkG],jenis:e8,acuan:rkAcuan(),className:"md:col-span-2",'
     'kotak:e8==="KOMPLAIN"?[{k:"PACKING",judul:"Bukti packing"},{k:"CCTV",judul:"Bukti CCTV packing",link:!1},{k:"UNBOXING",judul:"Bukti unboxing dari pembeli"}]:e8==="RETUR"?[{k:"RETUR",judul:"Bukti retur"},{k:"UNBOXING",judul:"Bukti unboxing retur",link:!1},{k:"PACKING",judul:"Bukti packing",link:!1},{k:"CCTV",judul:"Bukti CCTV packing",link:!1}]:[{k:"BUKTI",judul:"Foto/video bukti"}],'
     'tautan:{PACKING:p.linkPacking,UNBOXING:p.linkUnboxing,BUKTI:p.linkBukti,RETUR:p.linkBukti},setTautan:(Q,q)=>g(J=>({...J,[{PACKING:"linkPacking",UNBOXING:"linkUnboxing",BUKTI:"linkBukti",RETUR:"linkBukti"}[Q]]:q}))}):' + s[j:])
# 3) simpan: tahan selama masih mengunggah, tandai kasus, beri nama file sesuai pesanan
ganti("ee=Q=>{const q=L();if(C(q),!q){", "rkAcuan=()=>(u||\"\").trim()||p.sku||\"\",ee=Q=>{const q=L()||window.RkBukti.tahan(rkG);if(C(q),!q){", "pemeriksaan sebelum simpan")
ganti("__drf.forEach(D=>a.hapusKasus(D.id)),a.addCases(F),",
      '__drf.forEach(D=>a.hapusKasus(D.id)),a.addCases(window.RkBukti.ada(rkG)?F.map(D=>({...D,buktiGrup:rkG})):F),window.RkBukti.ada(rkG)&&window.RkBukti.simpan(rkG,e8,rkAcuan(),F[0]&&F[0].tanggal),', "simpan kasus")
# 4) rincian kasus: satu kartu bukti, menggantikan baris link
ganti('S("Link packing",v.linkPacking||"-"),S("Link unboxing",v.linkUnboxing||"-"),', "", "baris link komplain")
ganti('S("Link bukti",v.linkBukti||"-"),', "", "baris link retur")
ganti('v.jenis!=="RETUR"&&v.linkBukti&&S("Link bukti",f.jsx(ah,{text:v.linkBukti,label:"Buka link"})),', 'v.jenis==="PENDING"&&v.linkBukti&&S("Link bukti",f.jsx(ah,{text:v.linkBukti,label:"Buka link"})),', "baris link lain")
ganti('f.jsxs("details",{className:"group rounded-xl border border-n-200 [&_summary::-webkit-details-marker]:hidden",children:[f.jsxs("summary",{className:"flex cursor-pointer items-center justify-between px-4 py-3 text-[13.5px] font-semibold text-n-800",children:["Rincian lengkap",',
      'v.jenis!=="PENDING"&&l.peran!=="KARYAWAN"&&f.jsxs("div",{className:"rounded-xl border border-n-200 p-3","data-rk":"bukti",children:[f.jsx("div",{className:"mb-2 text-[13.5px] font-semibold text-n-800",children:"Foto & video bukti"}),'
      'f.jsx(RkBuktiKotak,{boleh:!0,pemilik:a,kunci:["kasus:"+v.id,...v.buktiGrup?[v.buktiGrup]:[]],jenis:v.jenis,acuan:v.nomor||v.sku||"",'
      'kotak:v.jenis==="KOMPLAIN"?[{k:"PACKING",judul:"Bukti packing"},{k:"CCTV",judul:"Bukti CCTV packing"},{k:"UNBOXING",judul:"Bukti unboxing dari pembeli"},...v.linkBukti?[{k:"BUKTI",judul:"Lainnya"}]:[]]:v.jenis==="RETUR"?[{k:"RETUR",judul:"Bukti retur"},{k:"UNBOXING",judul:"Bukti unboxing retur"},{k:"PACKING",judul:"Bukti packing"},{k:"CCTV",judul:"Bukti CCTV packing"}]:[{k:"BUKTI",judul:""}],tautan:{PACKING:v.linkPacking,UNBOXING:v.linkUnboxing,BUKTI:v.linkBukti,RETUR:v.linkBukti}},v.id)]}),'
      'f.jsxs("details",{className:"group rounded-xl border border-n-200 [&_summary::-webkit-details-marker]:hidden",children:[f.jsxs("summary",{className:"flex cursor-pointer items-center justify-between px-4 py-3 text-[13.5px] font-semibold text-n-800",children:["Rincian lengkap",', "rincian kasus")
# 5) mesin unggah di depan app.js
import shutil
esb = shutil.which("esbuild") or "tugas/node_modules/.bin/esbuild"
s = subprocess.run([esb, "src/bukti.js", "--minify", "--target=es2020"], capture_output=True, text=True, check=True).stdout.rstrip() + "\n" + s
APP.write_text(s, encoding="utf-8"); print("[bukti-drive] terpasang")
