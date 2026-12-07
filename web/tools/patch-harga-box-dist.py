# Raksa 1.0.2612071530 — harga jual SKU baru tidak lagi diambil dari harga box kombinasi (07/12/2026).
# Dulu: SKU yang pertama kali muncul sebagai isi box (mis. CEBEN-INFI-GOLD-19 di 1BOX-CEBEN-INFI-GOLD-(15-19))
# mendapat harga jual = harga 1 box (Rp240.000), sehingga denda "Harga master" kemahalan.
# Sekarang: harga hanya diambil dari baris penjualan satuan (SKU pesanan = SKU gudang); SKU yang sudah ada dengan
# harga 0 diisi saat ada penjualan satuan. Data lama dibetulkan lewat SQL (cadangan private.perbaikan_harga_jual_20261207).
import pathlib
APP = pathlib.Path("dist/app.js"); s = APP.read_text()
lama = ('ge?(me.rak&&me.rak!=="Default Shelf"&&me.rak!==ge.rak)&&(Q[me.skuGudang]={...ge,rak:me.rak}):'
        '(Q[me.skuGudang]={sku:me.skuGudang,nama:me.nama||me.skuGudang,modal:me.modal?Math.round(me.modal/(me.alokasi||me.jumlah||1)):0,jual:me.harga,rak:me.rak,aktif:!0},q++),'
        'Q[me.sku]||(Q[me.sku]={sku:me.sku,nama:me.nama||me.sku,modal:0,jual:me.harga,rak:"",aktif:!0},q++)')
assert s.count(lama) == 1, "kode upload SKU tidak ditemukan"
baru = ('const rkSatuan=me.sku===me.skuGudang&&+me.harga>0;'
        'ge?(()=>{let x=ge;me.rak&&me.rak!=="Default Shelf"&&me.rak!==ge.rak&&(x={...x,rak:me.rak});rkSatuan&&!(+x.jual>0)&&(x={...x,jual:+me.harga});x!==ge&&(Q[me.skuGudang]=x)})():'
        '(Q[me.skuGudang]={sku:me.skuGudang,nama:me.nama||me.skuGudang,modal:me.modal?Math.round(me.modal/(me.alokasi||me.jumlah||1)):0,jual:rkSatuan?me.harga:0,rak:me.rak,aktif:!0},q++),'
        'Q[me.sku]||(Q[me.sku]={sku:me.sku,nama:me.nama||me.sku,modal:0,jual:me.harga,rak:"",aktif:!0},q++)')
s = s.replace(lama, baru); APP.write_text(s)
LAMA, BARU = "1.0.2612070930", "1.0.2612071530"
for f in ["dist/sw.js", "dist/index.html", "dist/boot.js", "dist/raksa/index.html"]:
    p = pathlib.Path(f); t = p.read_text()
    if LAMA in t: p.write_text(t.replace(LAMA, BARU))
print("ok")
