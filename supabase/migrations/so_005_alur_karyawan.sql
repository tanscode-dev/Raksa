-- Alur SO untuk karyawan (30/11/2026, permintaan pemilik):
-- 1. Karyawan tidak boleh melihat stok yang dikunci (stok BigSeller); pemilik & yang berwenang boleh.
-- 2. SKU boleh dipilih pemilik/berwenang ATAU karyawan (saat Draf).
-- 3. Kunci stok hanya pemilik & yang berwenang (tetap: so_kunci OWNER/ADMIN).
-- 4. Karyawan hanya input hasil hitung.
-- 5. Karyawan mengirim hasil (so_selesai_hitung); setelah terkirim tidak bisa diubah, kecuali dikembalikan (so_hitung_ulang).
-- 6. Setelah disetujui pemilik baru dikirim ke BigSeller (tetap: so_setujui OWNER).

-- 2. karyawan boleh membuat sesi & memilih SKU saat Draf
do $$ declare f text; d text; begin
  foreach f in array array['public.so_buat(text)', 'public.so_tambah_sku(uuid,text[])', 'public.so_cari_sku(uuid,text,integer)',
                           'public.so_judul(uuid,text)', 'public.so_hapus_item(uuid)', 'public.so_selesai_hitung(uuid)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if position('so_wajib(array[''OWNER'',''ADMIN''])' in d) = 0 then raise exception 'pola peran tidak ditemukan di %', f; end if;
    execute replace(d, 'so_wajib(array[''OWNER'',''ADMIN''])', 'so_wajib(array[''OWNER'',''ADMIN'',''KARYAWAN''])');
  end loop;
end $$;

-- karyawan: judul & hapus SKU hanya selama Draf
do $$ declare d text; begin
  d := pg_get_functiondef('public.so_judul(uuid,text)'::regprocedure);
  d := replace(d, 'so_wajib(array[''OWNER'',''ADMIN'',''KARYAWAN'']);',
    'so_wajib(array[''OWNER'',''ADMIN'',''KARYAWAN'']);
  if public.so_akses() = ''KARYAWAN'' and (select status from public.so_sesi where id = p_sesi) is distinct from ''DRAF'' then
    raise exception ''Judul hanya bisa diubah saat Draf.'';
  end if;');
  execute d;
  d := pg_get_functiondef('public.so_hapus_item(uuid)'::regprocedure);
  d := replace(d, '  if i.id is null then return; end if;',
    '  if i.id is null then return; end if;
  if public.so_akses() = ''KARYAWAN'' and (select status from public.so_sesi where id = i.sesi_id) <> ''DRAF'' then
    raise exception ''SKU hanya bisa dihapus saat Draf.'';
  end if;');
  execute d;
  d := pg_get_functiondef('public.so_selesai_hitung(uuid)'::regprocedure);
  d := replace(d, 'perform private.so_catat(p_sesi, ''Selesai hitung, masuk review'');', 'perform private.so_catat(p_sesi, ''Hasil hitung dikirim, masuk review'');');
  execute d;
end $$;

-- daftar SKU sesi Draf tanpa angka stok (untuk karyawan)
create or replace function public.so_daftar_draf(p_sesi uuid)
returns table(id uuid, sku text, sku_gudang text, nama text, rak text, foto text, ada_di_bs boolean, g_ada_di_bs boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.so_wajib(array['OWNER','ADMIN','KARYAWAN']);
  return query select i.id, i.sku, i.sku_gudang, i.nama, i.rak, i.foto, i.ada_di_bs, i.g_ada_di_bs
    from public.so_item i join public.so_sesi s on s.id = i.sesi_id
   where i.sesi_id = p_sesi and i.company_id = public.raksa_company() and s.status = 'DRAF'
   order by i.sku;
end $$;
grant execute on function public.so_daftar_draf(uuid) to authenticated;

-- 1. status robot: catatan & hasil (berisi angka stok) hanya untuk pemilik & yang berwenang
do $$ declare d text; begin
  d := pg_get_functiondef('public.so_robot_status(uuid)'::regprocedure);
  if position('''hasil'', r.hasil, ''log'', right(coalesce(r.log, ''''), 4000)' in d) = 0 then raise exception 'pola so_robot_status tidak ditemukan'; end if;
  d := replace(d, '''hasil'', r.hasil, ''log'', right(coalesce(r.log, ''''), 4000)',
    '''hasil'', case when public.so_akses() in (''OWNER'',''ADMIN'') or r.status = ''GAGAL'' and r.aksi <> ''UJI'' then r.hasil end,
    ''log'', case when public.so_akses() in (''OWNER'',''ADMIN'') then right(coalesce(r.log, ''''), 4000) end');
  execute d;
end $$;
