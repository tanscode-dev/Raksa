-- 24/12/2026: baca dokumen untuk KARYAWAN tidak lagi memanggil fungsi per baris (timeout >8 detik di HP Agung).
-- Aturan sama dengan public.karyawan_boleh(); fungsi itu hanya dipakai untuk dendaMeta. 5,5 dtk -> 0,4 dtk.
alter policy dok_baca on public.dokumen using ((company_id = (select raksa_usaha_saya())) AND CASE (select akses_saya())
  WHEN 'OWNER' THEN true
  WHEN 'ADMIN' THEN (koleksi <> 'skuModal')
  WHEN 'KARYAWAN' THEN CASE
     WHEN koleksi in ('skus','rakMap') THEN true
     WHEN koleksi = '_tunggal' THEN id in ('karyawan','rakHist','toko','settings')
     WHEN koleksi = 'cases' THEN data->>'jenis' = 'PENDING'
     WHEN koleksi = 'dendaMeta' THEN karyawan_boleh(koleksi, id, data)
     ELSE false END
  ELSE false END);
