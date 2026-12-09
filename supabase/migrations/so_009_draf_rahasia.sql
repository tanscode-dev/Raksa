-- Stock Opname (09/12/2026, keputusan pemilik): karyawan tidak boleh tahu SKU yang akan di-SO sebelum stok dikunci,
-- dan tidak melihat keterangan robot / BigSeller. (Membalik so_005 poin 2: karyawan tidak lagi membuat/memilih SKU Draf.)
-- 1) Karyawan hanya melihat sesi yang sedang MENGHITUNG.
drop policy if exists so_sesi_baca on public.so_sesi;
create policy so_sesi_baca on public.so_sesi for select using (
  company_id = public.raksa_company()
  and (public.so_akses() in ('OWNER','ADMIN') or (public.so_akses() = 'KARYAWAN' and status = 'MENGHITUNG')));

-- 2) Membuat sesi, memilih / mencari / menghapus SKU, judul, daftar Draf, hapus Draf, status robot: hanya pemilik & yang berwenang.
do $$ declare f text; d text; begin
  foreach f in array array['public.so_buat(text)', 'public.so_tambah_sku(uuid,text[])', 'public.so_cari_sku(uuid,text,integer)',
                           'public.so_judul(uuid,text)', 'public.so_hapus_item(uuid)', 'public.so_daftar_draf(uuid)',
                           'public.so_hapus_draf(uuid)', 'public.so_robot_status(uuid)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if position('so_wajib(array[''OWNER'',''ADMIN'',''KARYAWAN''])' in d) = 0 then raise exception 'pola peran tidak ditemukan di %', f; end if;
    execute replace(d, 'so_wajib(array[''OWNER'',''ADMIN'',''KARYAWAN''])', 'so_wajib(array[''OWNER'',''ADMIN''])');
  end loop;
end $$;
