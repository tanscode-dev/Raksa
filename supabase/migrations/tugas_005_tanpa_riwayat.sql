-- Tugas: riwayat perubahan tidak lagi disimpan (permintaan Pemilik 23/12/2026). 'log' tetap dikirim kosong supaya halaman lama yang masih terbuka tidak error.
create or replace function private.tugas_catat(p_t public.tugas, p_uid uuid, p_aksi text, p_isi text default null) returns void language sql security definer set search_path to '' as $$ select $$;

create or replace function public.tugas_detail(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record; t public.tugas;
begin
  a := private.tugas_wajib();
  t := private.tugas_lihat(p_id, a.cid, a.uid, a.atur);
  return private.tugas_json(t) || jsonb_build_object('bisa_nilai', private.tugas_bisa_nilai(t, a.uid, a.atur, a.periksa), 'milik_saya', t.penerima = a.uid, 'atur', a.atur or t.dibuat_oleh = a.uid,
    'berkas', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'peran', f.peran, 'bentuk', f.bentuk, 'status', f.status, 'nama', f.nama, 'nama_asli', f.nama_asli, 'mime', f.mime, 'ukuran', f.ukuran, 'tautan', f.tautan, 'sku', f.sku, 'urut', f.urut, 'revisi', f.revisi, 'nilai', f.nilai, 'oleh', f.oleh_nama, 'dibuat', f.dibuat) order by f.peran desc, f.sku nulls last, f.urut nulls last, f.dibuat), '[]')
       from public.tugas_file f where f.grup_id = t.grup_id and (f.tugas_id = t.id or f.peran = 'PANDUAN') and f.status in ('AKTIF','ULANG')),
    'sku', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'kode', k.kode, 'nama', k.nama, 'dari_atasan', k.dari_atasan, 'baru', not exists (select 1 from public.kat_sku c where c.company_id = t.company_id and c.kode = k.kode)) order by k.urut, k.dibuat), '[]') from public.tugas_sku k where k.tugas_id = t.id),
    'folder', case when a.atur then (select f.folder_id from public.tugas_file f where f.tugas_id = t.id and f.peran = 'HASIL' and f.status = 'AKTIF' and f.folder_id is not null order by f.dibuat desc limit 1) end,
    'log', '[]'::jsonb,
    'teman', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nama', x.penerima_nama, 'status', x.status)), '[]') from public.tugas x where a.atur and x.grup_id = t.grup_id and x.id <> t.id));
end $$;

drop table public.tugas_log;
