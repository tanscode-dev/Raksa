# Raksa 1.0.2612070930 — persetujuan hanya untuk yang penting (07/12/2026, keputusan pemilik).
# 1) Retur barang di luar pesanan yang memang barang pengganti dari konfirmasi (status tidak ditolak, qty cukup,
#    tanpa peringatan merah) tidak perlu persetujuan: stoknya tetap ditambah lewat Raksa.
# 2) Kondisi retur baru "Paket kembali kosong / hilang": tidak ada stok yang ditambah, tidak perlu persetujuan,
#    muncul pengingat klaim ke kurir.
# Jalankan dari web/: python3 tools/patch-approval-penting-dist.py
import pathlib

APP = pathlib.Path("dist/app.js")
s = APP.read_text()

def ganti(lama, baru, n=1):
    global s
    assert s.count(lama) == n, ("tidak ditemukan", lama[:80], s.count(lama))
    s = s.replace(lama, baru)

# 1) barang pengganti konfirmasi
ganti('if(r.raksa.length)return(r.perluCek?"Cek BigSeller dulu \\xB7 ":"")+',
      'const rkPg={};(ctx.cases||[]).forEach(k=>{k.jenis==="KONFIRMASI"&&k.nomor===c.nomor&&k.status!=="DITOLAK"&&k.skuGanti&&(rkPg[k.skuGanti]=(rkPg[k.skuGanti]||0)+(+k.qtyGanti||0))});'
      'const rkJmlR={};r.raksa.forEach(x=>{rkJmlR[x.sku]=(rkJmlR[x.sku]||0)+(+x.layak||+x.qty||0)});'
      'const rkDariKonf=r.raksa.length>0&&!r.perluCek&&r.lewatBS&&Object.entries(rkJmlR).every(([k2,q2])=>rkPg[k2]>=q2)&&!r.peringatan.some(p=>p.tingkat==="bad");'
      'if(r.raksa.length&&!rkDariKonf)return(r.perluCek?"Cek BigSeller dulu \\xB7 ":"")+')

# 2) kondisi PAKET_KOSONG
OPS = '{value:"BUKAN_BARANG_TOKO",label:"Bukan barang toko"}'
ganti(OPS, OPS + ',{value:"PAKET_KOSONG",label:"Paket kembali kosong / hilang"}', 2)
ganti('RK_KONDISI={LAYAK_JUAL:"Layak jual",SEBAGIAN_RUSAK:"Sebagian rusak",RUSAK:"Rusak",BUKAN_BARANG_TOKO:"Bukan barang toko"}',
      'RK_KONDISI={LAYAK_JUAL:"Layak jual",SEBAGIAN_RUSAK:"Sebagian rusak",RUSAK:"Rusak",BUKAN_BARANG_TOKO:"Bukan barang toko",PAKET_KOSONG:"Paket kosong / hilang"}')
ganti('{name:"Bukan barang toko",value:R("BUKAN_BARANG_TOKO")}',
      '{name:"Bukan barang toko",value:R("BUKAN_BARANG_TOKO")},{name:"Paket kosong / hilang",value:R("PAKET_KOSONG")}')
# pengingat klaim kurir (warn, tidak memblokir)
ganti('),konf.forEach(k=>{rows.some(r=>r.sku===k.skuAwal)',
      '),c.kondisi==="PAKET_KOSONG"&&add("warn","Paket kembali kosong / hilang: tidak ada stok yang ditambah. Pastikan klaim ke kurir / marketplace sudah diajukan."),konf.forEach(k=>{rows.some(r=>r.sku===k.skuAwal)')

APP.write_text(s)

LAMA, BARU = "1.0.2612061700", "1.0.2612070930"
for f in ["dist/sw.js", "dist/index.html", "dist/boot.js", "dist/raksa/index.html"]:
    p = pathlib.Path(f); t = p.read_text()
    if LAMA in t: p.write_text(t.replace(LAMA, BARU))
print("ok")
