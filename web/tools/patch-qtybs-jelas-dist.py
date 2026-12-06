# Raksa 1.0.2612061615 — isian "Jumlah yang ditambahkan di BigSeller" diperjelas (06/12/2026).
# Kasus K-0470-9qnc: admin mengisi 4, padahal mutasi stok BigSeller +1. Admin sekarang:
#  - melihat petunjuk: samakan dengan kolom "Perubahan" di Mutasi Stok BigSeller, hitung per unit SKU (1 box = 1);
#  - melihat peringatan langsung bila angkanya beda dengan barang layak jual yang sesuai pesanan.
# Tidak mengubah data; hanya tampilan form. Jalankan dari web/: python3 tools/patch-qtybs-jelas-dist.py
import pathlib, re

APP = pathlib.Path("dist/app.js")
s = APP.read_text()

HINT = "Jumlahkan kolom \\u201CPerubahan\\u201D di Mutasi Stok BigSeller untuk pesanan ini (semua baris Penambahan Stok / Hasil Retur). SKU kombinasi (mis. 1BOX isi 36) masuk sebagai isinya."
CEK = ('(+value.qtyBS>0&&rQ.harusBS>0&&+value.qtyBS!==rQ.harusBS)&&__h("div",{className:"text-[12.5px] font-semibold text-rose-700","data-rk":"qty-bs-beda"},'
       '`\\u26D4 Menurut Raksa seharusnya ${rQ.harusBS} pcs (barang layak jual sesuai pesanan), isian ${+value.qtyBS}. Cek lagi Mutasi Stok BigSeller sebelum menyimpan.`)')

# 1) Form admin (bukan owner)
lama1 = ('if(!isOwner)return __h(ze,{title:"Stock-In di BigSeller",sub:"Wajib diisi. Catat yang terlihat & dilakukan di BigSeller untuk pesanan ini."},'
         '__h("div",{className:"space-y-3","data-rk":"stokin-bs"},__h(RkPilihJenisBS,{value,onChange}),'
         'tombolStok(k=>onChange({stokBS:k,qtyBS:k==="SUDAH"?value.stokBS==="SUDAH"?value.qtyBS:"":0}),null),'
         '!tidakAda&&value.stokBS==="SUDAH"&&__h(de,{label:"Jumlah yang ditambahkan di BigSeller (pcs)",req:!0},'
         '__h(Fe,{type:"number",min:"1",value:value.qtyBS??"",onChange:e8=>onChange({qtyBS:e8.target.value}),"data-rk":"qty-bs",className:"!w-32"}))));')
assert s.count(lama1) == 1, "form admin tidak ditemukan"
baru1 = ('if(!isOwner){const rQ=(()=>{try{return rkRuteRetur({...c,jenisReturBS:value.jenisReturBS,stokBS:value.stokBS,qtyBS:value.qtyBS},db2)}catch(e){return{harusBS:0}}})();'
         'return __h(ze,{title:"Stock-In di BigSeller",sub:"Wajib diisi. Catat yang terlihat & dilakukan di BigSeller untuk pesanan ini."},'
         '__h("div",{className:"space-y-3","data-rk":"stokin-bs"},__h(RkPilihJenisBS,{value,onChange}),'
         'tombolStok(k=>onChange({stokBS:k,qtyBS:k==="SUDAH"?value.stokBS==="SUDAH"?value.qtyBS:"":0}),null),'
         '!tidakAda&&value.stokBS==="SUDAH"&&__h(de,{label:"Jumlah pcs yang ditambahkan di BigSeller",req:!0,hint:"' + HINT + '"},'
         '__h(Fe,{type:"number",min:"1",value:value.qtyBS??"",onChange:e8=>onChange({qtyBS:e8.target.value}),"data-rk":"qty-bs",className:"!w-32"})),'
         '!tidakAda&&value.stokBS==="SUDAH"&&' + CEK + '))}')
s = s.replace(lama1, baru1)

# 2) Form owner: label & petunjuk sama (peringatan owner sudah ada di RkDaftarPeringatan)
lama2 = 'label:"Jumlah yang ditambahkan di BigSeller (pcs)",hint:"Total pcs yang dipilih \\u201CPenambahan Stok\\u201D di Stock-In/Retur."}'
assert s.count(lama2) == 1, "form owner tidak ditemukan"
s = s.replace(lama2, 'label:"Jumlah pcs yang ditambahkan di BigSeller",hint:"' + HINT + '"}')

APP.write_text(s)

# versi
LAMA, BARU = "1.0.2611281345", "1.0.2612061615"
for f in ["dist/sw.js", "dist/index.html", "dist/boot.js", "dist/raksa/index.html"]:
    p = pathlib.Path(f); t = p.read_text()
    if LAMA in t: p.write_text(t.replace(LAMA, BARU))
print("ok")
