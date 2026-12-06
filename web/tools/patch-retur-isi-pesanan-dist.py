# Raksa 1.0.2612061700 — retur kombinasi mengikuti isi pesanan + peringatan paket kembali tidak utuh (06/12/2026).
# 1) Box kombinasi yang kembali dipecah memakai isi pesanan (comps dari ekspor BigSeller per Sub SKU Gudang),
#    baru resep kombinasi bila isi pesanan tidak ada. Jadi "seharusnya" sama persis dengan yang dikurangi BigSeller.
# 2) Gagal kirim / batal setelah dikirim: peringatan bila yang kembali kurang dari yang dikirim.
#    Retur pembeli sebagian (beli 10, retur 2) tetap tanpa peringatan.
# 3) Box kombinasi dengan kondisi "Sebagian rusak": diminta dicatat per isi box.
# Tidak mengubah data. Jalankan dari web/: python3 tools/patch-retur-isi-pesanan-dist.py
import pathlib

APP = pathlib.Path("dist/app.js")
s = APP.read_text()

# 1) pecah box: isi pesanan dulu, resep kemudian
lama1 = ('rkUraiKomb=(c.kembali||[]).filter(r=>r.sku&&+r.qty>0).flatMap(r=>{const kk=Object.entries((komb[r.sku]||{}).komponen||{}).filter(([s,q])=>s&&+q>0);'
         'if(!kk.length||c.kondisi==="SEBAGIAN_RUSAK"||a.o&&(dipesan[r.sku]||0)>0&&!kk.every(([s])=>s in dipesan))return[r];'
         'return kk.map(([s,q])=>({...r,sku:s,qty:(+r.qty||0)*(+q||0),rusak:0,dariKomb:r.sku}))})')
assert s.count(lama1) == 1, "rkUraiKomb tidak ditemukan"
baru1 = ('boxRusak=[],rkUraiKomb=(c.kembali||[]).filter(r=>r.sku&&+r.qty>0).flatMap(r=>{'
         'const lnO=a.o?(a.o.lines||[]).find(l=>l.sku===r.sku&&+l.qty>0&&(l.comps||[]).some(x=>x.sku&&x.sku!==l.sku)):null,'
         'kkO=lnO?lnO.comps.filter(x=>x.sku&&+x.qty>0).map(x=>[x.sku,(+x.qty||0)/(+lnO.qty)]):[],'
         'kk=kkO.length?kkO:Object.entries((komb[r.sku]||{}).komponen||{}).filter(([s,q])=>s&&+q>0);'
         'if(kk.length&&c.kondisi==="SEBAGIAN_RUSAK"){boxRusak.push({sku:r.sku,isi:kk[0][0]});return[r]}'
         'if(!kk.length||a.o&&(dipesan[r.sku]||0)>0&&!kk.every(([s])=>s in dipesan))return[r];'
         'return kk.map(([s,q])=>({...r,sku:s,qty:(+r.qty||0)*(+q||0),rusak:0,dariKomb:r.sku}))})')
s = s.replace(lama1, baru1)

# teks info: "sesuai resep kombinasi" -> "sesuai isi box"
lama2 = 'dihitung per komponen sesuai resep kombinasi ('
assert s.count(lama2) == 1, "teks info kombinasi tidak ditemukan"
s = s.replace(lama2, 'dihitung per isi box (')

# 2) + 3) peringatan baru, sebelum pengecekan konfirmasi
lama3 = '),konf.forEach(k=>{rows.some(r=>r.sku===k.skuAwal)'
assert s.count(lama3) == 1, "titik sisip peringatan tidak ditemukan"
baru3 = ('),(jenis==="GAGAL_KIRIM"||jenis==="BATAL_SETELAH_KIRIM"||!jenis&&a.kode==="GAGAL_KIRIM")&&a.o&&!bukan&&boxRusak.length===0&&(()=>{'
         'const kb={};rows.forEach(r=>{kb[r.sku]=(kb[r.sku]||0)+r.qty});'
         'const kurang=Object.entries(dikirim).filter(([s2,q])=>q>0&&(kb[s2]||0)<q).map(([s2,q])=>`${s2} ${kb[s2]||0}/${q}`),'
         'tk=Object.values(dikirim).reduce((t,q)=>t+(q>0?q:0),0),tb=rows.reduce((t,r)=>t+r.qty,0);'
         'kurang.length&&tb<tk&&add("warn",`Paket kembali ${tb} dari ${tk} pcs yang dikirim (${kurang.join(", ")}). Untuk gagal kirim / batal setelah dikirim, seharusnya seluruh paket kembali. Cek ke kurir.`)})(),'
         'boxRusak.forEach(x=>add("warn",`${x.sku} adalah box kombinasi. Kalau rusak sebagian, catat per isi box (mis. ${x.isi}) dengan jumlah rusaknya, supaya cocok dengan Stock-In BigSeller.`))'
         ',konf.forEach(k=>{rows.some(r=>r.sku===k.skuAwal)')
s = s.replace(lama3, baru3)

# 4) box kombinasi rusak sebagian belum dipecah: jangan bandingkan angka (hanya minta dicatat per isi box)
lama4 = 'lewatBS?(stokBS==="SUDAH"&&qtyBS!==harusBS&&add("bad"'
assert s.count(lama4) == 1, "cek Stock-In tidak ditemukan"
s = s.replace(lama4, 'lewatBS?(stokBS==="SUDAH"&&qtyBS!==harusBS&&boxRusak.length===0&&add("bad"')
lama5 = 'rows.filter(r=>r.diPesanan&&r.sku in dikirim&&r.qty>Math.max(dikirim[r.sku],dipesan[r.sku]||0))'
assert s.count(lama5) == 1, "cek kembali>dikirim tidak ditemukan"
s = s.replace(lama5, 'rows.filter(r=>r.diPesanan&&r.sku in dikirim&&!boxRusak.some(x=>x.sku===r.sku)&&r.qty>Math.max(dikirim[r.sku],dipesan[r.sku]||0))')

APP.write_text(s)

LAMA, BARU = "1.0.2612061615", "1.0.2612061700"
for f in ["dist/sw.js", "dist/index.html", "dist/boot.js", "dist/raksa/index.html"]:
    p = pathlib.Path(f); t = p.read_text()
    if LAMA in t: p.write_text(t.replace(LAMA, BARU))
print("ok")
