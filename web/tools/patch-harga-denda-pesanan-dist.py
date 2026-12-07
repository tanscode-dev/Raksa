# Raksa 1.0.2612071700 (07/12/2026, keputusan pemilik):
# 1) Harga denda mengikuti data pesanan, bukan harga master.
#    Urutan: median harga pesanan satuan 30 hari sebelum kejadian (semua toko) -> harga pesanan satuan terakhir
#    sebelum kejadian -> proporsional dari box kombinasi -> harga master (hanya bila SKU belum pernah ada di pesanan).
#    Denda yang sudah dipotong gaji dikunci di dendaMeta (nilaiTetap/hargaTetap) supaya tidak berubah.
# 2) Nama penghitung label wajib nama karyawan: "GA ADA NAMA"/"TANPA NAMA"/"-" ditolak; label QR yang namanya
#    tidak dikenali meminta pilih nama.
# Jalankan dari web/: python3 tools/patch-harga-denda-pesanan-dist.py
import pathlib
APP = pathlib.Path("dist/app.js"); s = APP.read_text()

def ganti(lama, baru, n=1):
    global s
    assert s.count(lama) == n, ("tidak ditemukan", lama[:90], s.count(lama))
    s = s.replace(lama, baru)

HD = ('const rkHDCache=new WeakMap();'
      'function rkHargaIdx(orders){orders=orders||{};let x=rkHDCache.get(orders);if(x)return x;x={satuan:{},box:{}};'
      'for(const o of Object.values(orders)){const w=new Date(o.dibuat||0).getTime()||0;for(const l of o.lines||[]){const c=l.comps||[],h=+l.harga||0;if(!(h>0))continue;'
      'if(!c.length||c.length===1&&c[0].sku===l.sku){(x.satuan[l.sku]||(x.satuan[l.sku]=[])).push([w,h,o.toko||""])}'
      'else{const tot=c.reduce((a9,q)=>a9+(+q.qty||0),0);if(tot>0)for(const q of c)q.sku&&q.sku!==l.sku&&(x.box[q.sku]||(x.box[q.sku]=[])).push([w,h*(+l.qty||1)/tot,l.sku])}}}'
      'for(const k in x.satuan)x.satuan[k].sort((p9,q9)=>p9[0]-q9[0]);for(const k in x.box)x.box[k].sort((p9,q9)=>p9[0]-q9[0]);rkHDCache.set(orders,x);return x}'
      'function rkHD(sku,tgl,t){const x=rkHargaIdx(t&&t.orders),w=new Date(tgl||Date.now()).getTime()||Date.now(),s9=x.satuan[sku]||[],'
      'tg=d=>new Date(d).toLocaleDateString("id-ID",{timeZone:"Asia/Jakarta",day:"2-digit",month:"2-digit",year:"numeric"});'
      'if(s9.length){const a30=s9.filter(e=>e[0]<=w&&e[0]>=w-30*864e5).map(e=>e[1]);if(a30.length)return{harga:Math.round(FX(a30)),sumber:"Median harga pesanan 30 hari"};'
      'const sb=s9.filter(e=>e[0]<=w),e=sb.length?sb[sb.length-1]:s9[0];return{harga:Math.round(e[1]),sumber:`Harga pesanan ${tg(e[0])}${e[2]?" \\xB7 "+e[2]:""}`}}'
      'const b9=x.box[sku]||[];if(b9.length){const sb=b9.filter(e=>e[0]<=w),e=sb.length?sb[sb.length-1]:b9[0];return{harga:Math.round(e[1]),sumber:`Proporsional dari ${e[2]} (${tg(e[0])})`}}'
      'const m9=t&&t.skus&&t.skus[sku];return{harga:(m9&&+m9.jual)||0,sumber:"Harga master (belum ada di pesanan)"}}')
ganti('function Ul(e8,t,{orders:r,kombinasi:n,skus:a}){', HD + 'function Ul(e8,t,{orders:r,kombinasi:n,skus:a}){')
ganti('return{harga:((s=a[t])==null?void 0:s.jual)||0,sumber:"Harga master"}}',
      'return rkHD(t,i&&i.dibuat,{orders:r,skus:a})}')
# pending (3x)
ganti('const m=((l=t.skus[p.sku])==null?void 0:l.jual)||0;', 'const rkH=rkHD(p.sku,p.waktuTerima||h.tanggal,t),m=rkH.harga;', 3)
ganti('harga:m,sumberHarga:"Harga master"', 'harga:m,sumberHarga:rkH.sumber', 3)
# rusak (2x)
ganti('const p=((o=t.skus[h.sku])==null?void 0:o.jual)||0;', 'const rkH=rkHD(h.sku,h.tanggal,t),p=rkH.harga;')
ganti('const p=((u=t.skus[h.sku])==null?void 0:u.jual)||0;', 'const rkH=rkHD(h.sku,h.tanggal,t),p=rkH.harga;')
ganti('harga:p,sumberHarga:"Harga master"', 'harga:p,sumberHarga:rkH.sumber', 2)
# kunci nilai denda yang sudah dipotong (dendaMeta.nilaiTetap / hargaTetap)
ganti('h.koreksi=p.koreksi||null,h.status=p.status||"AKTIF",',
      'p.nilaiTetap!=null&&(h.nilai=+p.nilaiTetap,p.hargaTetap!=null&&(h.harga=+p.hargaTetap),h.sumberHarga=(h.sumberHarga||"")+" \\xB7 dikunci saat dipotong"),h.koreksi=p.koreksi||null,h.status=p.status||"AKTIF",')

# 2) nama penghitung wajib karyawan
ganti('function rkNamaPenghitung(nm,kar){const u=String(nm||"").trim().toUpperCase();return rkCocokNama(u,kar)||u}',
      'const RK_BUKAN_NAMA=/^(-+|GA ADA NAMA|GAK ADA NAMA|TIDAK ADA NAMA|TANPA NAMA|NONE|NULL)$/i;'
      'function rkNamaPenghitung(nm,kar){const u=String(nm||"").trim().toUpperCase();if(!u||RK_BUKAN_NAMA.test(u))return"";return rkCocokNama(u,kar)||""}')
ganti('function rkOpsiNama(daftar,kini){const n=(daftar||[]).filter(k=>k.aktif!==!1).map(k=>k.nama);return kini&&!n.includes(kini)?[...n,kini]:n}',
      'function rkOpsiNama(daftar,kini){const n=(daftar||[]).filter(k=>k.aktif!==!1&&!RK_BUKAN_NAMA.test(String(k.nama||"").trim())).map(k=>k.nama);return kini&&!n.includes(kini)&&!RK_BUKAN_NAMA.test(String(kini).trim())?[...n,kini]:n}')
ganti('rkX=rkQ?rkQ.penghitung:x;if(z&&!rkX.trim())return n("Jumlah beda dengan label: isi nama penghitung yang tertulis di label","warn");',
      'rkX=rkQ?rkNamaPenghitung(rkQ.penghitung,a.karyawan)||x:x;if(rkX&&RK_BUKAN_NAMA.test(rkX.trim()))return n("Pilih nama karyawan penghitung label (tidak boleh tanpa nama)","warn");'
      'if(z&&!rkX.trim())return n("Jumlah beda dengan label: pilih nama karyawan penghitung yang tertulis di label","warn");')
ganti('!(t.labelQr&&t.labelQr.length)&&f.jsx(de,{label:"Nama penghitung yang tertulis di label"',
      '!(t.labelQr&&t.labelQr.length&&t.labelQr.every(L9=>rkNamaPenghitung(L9.penghitung,a.karyawan)))&&f.jsx(de,{label:"Nama penghitung yang tertulis di label"')
ganti('x&&(K.penghitungAwal=x.toUpperCase()),',
      'x&&!RK_BUKAN_NAMA.test(x.trim())&&(K.penghitungAwal=x.toUpperCase()),')

APP.write_text(s)
LAMA, BARU = "1.0.2612071530", "1.0.2612071700"
for f in ["dist/sw.js", "dist/index.html", "dist/boot.js", "dist/raksa/index.html"]:
    p = pathlib.Path(f); t = p.read_text()
    if LAMA in t: p.write_text(t.replace(LAMA, BARU))
print("ok")
