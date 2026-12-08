-- Stock Opname (08/12/2026, permintaan pemilik):
-- 1) Hitung rak dan hitung gudang terpisah. Rak: karyawan/admin/pemilik. Gudang: hanya yang berwenang (OWNER = pemilik /
--    hak "Otorisasi SO"). Masing-masing punya tombol kirim sendiri; sesi masuk Review setelah keduanya terkirim.
-- 2) Pemilik bisa mengoreksi angka langsung (rak/gudang) saat review / hitung tanpa mengirim balik (tercatat di riwayat).
-- 3) Hitung ulang bisa per bagian (rak / gudang).
alter table public.so_sesi
  add column if not exists rak_selesai_pada timestamptz, add column if not exists rak_selesai_oleh text,
  add column if not exists gudang_selesai_pada timestamptz, add column if not exists gudang_selesai_oleh text;
alter table public.so_item
  add column if not exists gudang_ke int not null default 0, add column if not exists gudang_oleh text,
  add column if not exists gudang_pada timestamptz, add column if not exists minta_ulang_gudang boolean not null default false;
alter table public.so_hitung
  add column if not exists bagian text not null default 'SEMUA', add column if not exists koreksi boolean not null default false;

-- data lama: sesi yang sudah review/selesai → anggap kedua bagian sudah terkirim; gudang ikut hitungan lama
update public.so_item i set gudang_ke = i.hitung_ke, gudang_oleh = i.hitung_oleh, gudang_pada = i.hitung_pada
  from public.so_sesi s where s.id = i.sesi_id and s.status not in ('DRAF','MENGUNCI','MENGHITUNG') and i.sku_gudang is not null and i.gudang_ke = 0;
update public.so_sesi set rak_selesai_pada = coalesce(rak_selesai_pada, diubah), gudang_selesai_pada = coalesce(gudang_selesai_pada, diubah)
  where status not in ('DRAF','MENGUNCI','MENGHITUNG');
-- sesi yang sedang dihitung: angka gudang yang diisi karyawan (semuanya 0) tidak dipakai; gudang dihitung ulang oleh yang berwenang.
-- angka lama tetap ada di so_hitung (riwayat).
update public.so_item i set hitung_gudang = null, gudang_ke = 0
  from public.so_sesi s where s.id = i.sesi_id and s.status = 'MENGHITUNG' and i.sku_gudang is not null;

create or replace function private.so_cek_review(p_sesi uuid) returns void language plpgsql security definer set search_path to '' as $$
declare s public.so_sesi;
begin
  select * into s from public.so_sesi where id = p_sesi;
  if s.status = 'MENGHITUNG' and s.rak_selesai_pada is not null
     and (s.gudang_selesai_pada is not null or not exists (select 1 from public.so_item where sesi_id = p_sesi and nol_ok and sku_gudang is not null)) then
    update public.so_sesi set status = 'REVIEW', diubah = now() where id = p_sesi;
    perform private.so_catat(p_sesi, 'Hitung rak & gudang lengkap, masuk review');
  end if;
end $$;

-- ------------------------------------------------------------ input rak (karyawan / admin / pemilik)
drop function if exists public.so_input(uuid, integer, integer, text);
create or replace function public.so_input(p_item uuid, p_rak integer, p_gudang integer default null, p_lokasi text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare i public.so_item; s public.so_sesi; nm text := private.so_nama(); lok text := nullif(upper(regexp_replace(trim(coalesce(p_lokasi, '')), '\s+', ' ', 'g')), '');
begin
  perform private.so_wajib(array['OWNER','ADMIN','KARYAWAN']);
  select * into i from public.so_item where id = p_item and company_id = public.raksa_company() for update;
  if i.id is null then raise exception 'SKU tidak ditemukan.'; end if;
  select * into s from public.so_sesi where id = i.sesi_id;
  if s.status <> 'MENGHITUNG' then raise exception 'Sesi tidak sedang dihitung.'; end if;
  if s.rak_selesai_pada is not null and not i.minta_ulang then raise exception 'Hitungan rak sudah dikirim ke pemilik, tidak bisa diubah lagi.'; end if;
  if not i.nol_ok then raise exception 'SKU % belum terkunci.', i.sku; end if;
  if p_rak is null or p_rak < 0 then raise exception 'Jumlah di rak tidak boleh kosong atau minus.'; end if;
  if lok is not null and length(lok) > 40 then raise exception 'Nama rak terlalu panjang (maks. 40 huruf).'; end if;

  if lok is not null and lok is distinct from upper(coalesce(i.rak, '')) then
    update public.dokumen set data = jsonb_set(data, '{rak}', to_jsonb(lok)), diubah_pada = now(), diubah_oleh = auth.uid()
     where company_id = i.company_id and koleksi = 'skus' and id = i.sku and not dihapus;
    if not found then raise exception 'SKU % tidak ada di master Raksa, rak tidak bisa diubah.', i.sku; end if;
    update public.so_item set rak_awal = coalesce(rak_awal, rak, ''), rak = lok, rak_ubah_oleh = nm, rak_ubah_pada = now() where id = p_item;
    perform private.so_catat(i.sesi_id, 'Rak ' || i.sku || ': ' || coalesce(nullif(i.rak, ''), '(kosong)') || ' → ' || lok);
    i.rak := lok;
  end if;

  if i.hitung_ke > 0 and not i.minta_ulang then
    update public.so_item set hitung_rak = p_rak, hitung_oleh = nm, hitung_pada = now() where id = p_item;
    update public.so_hitung set rak = p_rak, oleh = nm, user_id = auth.uid(), pada = now(), lokasi = i.rak
     where id = (select max(id) from public.so_hitung where item_id = p_item and bagian in ('RAK','SEMUA'));
  else
    update public.so_item set hitung_rak = p_rak, hitung_ke = i.hitung_ke + 1, minta_ulang = false, hitung_oleh = nm, hitung_pada = now() where id = p_item;
    insert into public.so_hitung(item_id, sesi_id, company_id, ke, rak, gudang, oleh, user_id, lokasi, bagian)
    values (p_item, i.sesi_id, i.company_id, i.hitung_ke + 1, p_rak, null, nm, auth.uid(), i.rak, 'RAK');
  end if;
  update public.so_sesi set diubah = now() where id = i.sesi_id;
end $$;
revoke all on function public.so_input(uuid, integer, integer, text) from public;
grant execute on function public.so_input(uuid, integer, integer, text) to authenticated;

-- ------------------------------------------------------------ input gudang (hanya yang berwenang)
create or replace function public.so_input_gudang(p_item uuid, p_gudang integer)
returns void language plpgsql security definer set search_path to '' as $$
declare i public.so_item; s public.so_sesi; nm text := private.so_nama();
begin
  perform private.so_wajib(array['OWNER']);
  select * into i from public.so_item where id = p_item and company_id = public.raksa_company() for update;
  if i.id is null then raise exception 'SKU tidak ditemukan.'; end if;
  if i.sku_gudang is null then raise exception 'SKU % tidak punya SKU Gudang.', i.sku; end if;
  select * into s from public.so_sesi where id = i.sesi_id;
  if s.status <> 'MENGHITUNG' then raise exception 'Sesi tidak sedang dihitung.'; end if;
  if s.gudang_selesai_pada is not null and not i.minta_ulang_gudang then raise exception 'Hitungan gudang sudah dikirim. Pakai koreksi di review.'; end if;
  if not i.nol_ok then raise exception 'SKU % belum terkunci.', i.sku; end if;
  if p_gudang is null or p_gudang < 0 then raise exception 'Jumlah di gudang tidak boleh kosong atau minus.'; end if;
  if i.gudang_ke > 0 and not i.minta_ulang_gudang then
    update public.so_item set hitung_gudang = p_gudang, gudang_oleh = nm, gudang_pada = now() where id = p_item;
    update public.so_hitung set gudang = p_gudang, oleh = nm, user_id = auth.uid(), pada = now()
     where id = (select max(id) from public.so_hitung where item_id = p_item and bagian = 'GUDANG');
  else
    update public.so_item set hitung_gudang = p_gudang, gudang_ke = i.gudang_ke + 1, minta_ulang_gudang = false, gudang_oleh = nm, gudang_pada = now() where id = p_item;
    insert into public.so_hitung(item_id, sesi_id, company_id, ke, rak, gudang, oleh, user_id, bagian)
    values (p_item, i.sesi_id, i.company_id, i.gudang_ke + 1, null, p_gudang, nm, auth.uid(), 'GUDANG');
  end if;
  update public.so_sesi set diubah = now() where id = i.sesi_id;
end $$;
revoke all on function public.so_input_gudang(uuid, integer) from public;
grant execute on function public.so_input_gudang(uuid, integer) to authenticated;

-- ------------------------------------------------------------ daftar hitung per bagian
drop function if exists public.so_daftar_hitung(uuid);
create or replace function public.so_daftar_hitung(p_sesi uuid, p_bagian text default 'RAK')
returns table(id uuid, sku text, sku_gudang text, nama text, rak text, foto text, sudah boolean, minta_ulang boolean, hitung_ke int, rak_saya int, gudang_saya int)
language plpgsql stable security definer set search_path to '' as $$
begin
  if upper(p_bagian) = 'GUDANG' then
    perform private.so_wajib(array['OWNER']);
    return query
    select i.id, i.sku, i.sku_gudang, i.nama, i.rak, i.foto, (i.gudang_ke > 0 and not i.minta_ulang_gudang), i.minta_ulang_gudang, i.gudang_ke,
           null::int, case when i.minta_ulang_gudang then null else i.hitung_gudang end
      from public.so_item i join public.so_sesi s on s.id = i.sesi_id
     where i.sesi_id = p_sesi and i.company_id = public.raksa_company() and s.status = 'MENGHITUNG' and i.nol_ok and i.sku_gudang is not null
     order by i.sku;
  else
    perform private.so_wajib(array['OWNER','ADMIN','KARYAWAN']);
    return query
    select i.id, i.sku, i.sku_gudang, i.nama, i.rak, i.foto, (i.hitung_ke > 0 and not i.minta_ulang), i.minta_ulang, i.hitung_ke,
           case when i.minta_ulang then null else i.hitung_rak end, null::int
      from public.so_item i join public.so_sesi s on s.id = i.sesi_id
     where i.sesi_id = p_sesi and i.company_id = public.raksa_company() and s.status = 'MENGHITUNG' and i.nol_ok
     order by i.rak nulls last, i.sku;
  end if;
end $$;
revoke all on function public.so_daftar_hitung(uuid, text) from public;
grant execute on function public.so_daftar_hitung(uuid, text) to authenticated;

-- ------------------------------------------------------------ kirim hasil per bagian
drop function if exists public.so_selesai_hitung(uuid);
create or replace function public.so_selesai_hitung(p_sesi uuid, p_bagian text default 'RAK')
returns void language plpgsql security definer set search_path to '' as $$
declare sisa int; b text := upper(coalesce(p_bagian, 'RAK'));
begin
  if b = 'GUDANG' then perform private.so_wajib(array['OWNER']); else perform private.so_wajib(array['OWNER','ADMIN','KARYAWAN']); end if;
  if (select status from public.so_sesi where id = p_sesi and company_id = public.raksa_company() for update) <> 'MENGHITUNG' then raise exception 'Sesi tidak sedang dihitung.'; end if;
  if exists (select 1 from public.so_item where sesi_id = p_sesi and not nol_ok) then raise exception 'Masih ada SKU yang belum terkunci. Jalankan kunci lagi atau hapus dari sesi (batalkan sesi).'; end if;
  if b = 'GUDANG' then
    select count(*) into sisa from public.so_item where sesi_id = p_sesi and sku_gudang is not null and (gudang_ke = 0 or minta_ulang_gudang);
    if sisa > 0 then raise exception 'Masih ada % SKU gudang yang belum dihitung.', sisa; end if;
    update public.so_sesi set gudang_selesai_pada = now(), gudang_selesai_oleh = private.so_nama(), diubah = now() where id = p_sesi;
    perform private.so_catat(p_sesi, 'Hasil hitung gudang dikirim');
  else
    select count(*) into sisa from public.so_item where sesi_id = p_sesi and (hitung_ke = 0 or minta_ulang);
    if sisa > 0 then raise exception 'Masih ada % SKU rak yang belum dihitung.', sisa; end if;
    update public.so_sesi set rak_selesai_pada = now(), rak_selesai_oleh = private.so_nama(), diubah = now() where id = p_sesi;
    perform private.so_catat(p_sesi, 'Hasil hitung rak dikirim');
  end if;
  perform private.so_cek_review(p_sesi);
end $$;
revoke all on function public.so_selesai_hitung(uuid, text) from public;
grant execute on function public.so_selesai_hitung(uuid, text) to authenticated;

-- ------------------------------------------------------------ minta hitung ulang per bagian
drop function if exists public.so_hitung_ulang(uuid, uuid[], text);
create or replace function public.so_hitung_ulang(p_sesi uuid, p_item uuid[], p_catatan text default null, p_bagian text default 'RAK')
returns void language plpgsql security definer set search_path to '' as $$
declare b text := upper(coalesce(p_bagian, 'RAK')); n int;
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  if (select status from public.so_sesi where id = p_sesi and company_id = public.raksa_company() for update) not in ('REVIEW','MENGHITUNG') then raise exception 'Hitung ulang hanya saat review/hitung.'; end if;
  if b = 'GUDANG' then
    perform private.so_wajib(array['OWNER']);
    update public.so_item set minta_ulang_gudang = true, catatan = coalesce(nullif(trim(p_catatan), ''), catatan)
     where sesi_id = p_sesi and id = any(p_item) and sku_gudang is not null;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'SKU terpilih tidak punya stok gudang.'; end if;
    update public.so_sesi set status = 'MENGHITUNG', gudang_selesai_pada = null, gudang_selesai_oleh = null, diubah = now() where id = p_sesi;
    perform private.so_catat(p_sesi, 'Minta hitung ulang gudang ' || n || ' SKU');
  else
    update public.so_item set minta_ulang = true, catatan = coalesce(nullif(trim(p_catatan), ''), catatan) where sesi_id = p_sesi and id = any(p_item);
    get diagnostics n = row_count;
    update public.so_sesi set status = 'MENGHITUNG', rak_selesai_pada = null, rak_selesai_oleh = null, diubah = now() where id = p_sesi;
    perform private.so_catat(p_sesi, 'Minta hitung ulang rak ' || n || ' SKU');
  end if;
end $$;
revoke all on function public.so_hitung_ulang(uuid, uuid[], text, text) from public;
grant execute on function public.so_hitung_ulang(uuid, uuid[], text, text) to authenticated;

-- ------------------------------------------------------------ koreksi langsung oleh yang berwenang
create or replace function public.so_koreksi(p_item uuid, p_rak integer default null, p_gudang integer default null, p_catatan text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare i public.so_item; nm text := private.so_nama(); st text; ubah text[] := '{}';
begin
  perform private.so_wajib(array['OWNER']);
  select * into i from public.so_item where id = p_item and company_id = public.raksa_company() for update;
  if i.id is null then raise exception 'SKU tidak ditemukan.'; end if;
  select status into st from public.so_sesi where id = i.sesi_id;
  if st not in ('MENGHITUNG','REVIEW') then raise exception 'Koreksi hanya saat hitung / review.'; end if;
  if not i.nol_ok then raise exception 'SKU % belum terkunci.', i.sku; end if;
  if coalesce(p_rak, 0) < 0 or coalesce(p_gudang, 0) < 0 then raise exception 'Jumlah tidak boleh minus.'; end if;
  if p_rak is not null and (p_rak is distinct from i.hitung_rak or i.minta_ulang or i.hitung_ke = 0) then
    update public.so_item set hitung_rak = p_rak, hitung_ke = i.hitung_ke + 1, minta_ulang = false, hitung_oleh = nm, hitung_pada = now() where id = p_item;
    insert into public.so_hitung(item_id, sesi_id, company_id, ke, rak, oleh, user_id, lokasi, bagian, koreksi)
    values (p_item, i.sesi_id, i.company_id, i.hitung_ke + 1, p_rak, nm, auth.uid(), i.rak, 'RAK', true);
    ubah := ubah || ('rak ' || coalesce(i.hitung_rak::text, '–') || ' → ' || p_rak);
  end if;
  if p_gudang is not null and i.sku_gudang is not null and (p_gudang is distinct from i.hitung_gudang or i.minta_ulang_gudang or i.gudang_ke = 0) then
    update public.so_item set hitung_gudang = p_gudang, gudang_ke = i.gudang_ke + 1, minta_ulang_gudang = false, gudang_oleh = nm, gudang_pada = now() where id = p_item;
    insert into public.so_hitung(item_id, sesi_id, company_id, ke, gudang, oleh, user_id, bagian, koreksi)
    values (p_item, i.sesi_id, i.company_id, i.gudang_ke + 1, p_gudang, nm, auth.uid(), 'GUDANG', true);
    ubah := ubah || ('gudang ' || coalesce(i.hitung_gudang::text, '–') || ' → ' || p_gudang);
  end if;
  if array_length(ubah, 1) is null then return; end if;
  if nullif(trim(p_catatan), '') is not null then update public.so_item set catatan = trim(p_catatan) where id = p_item; end if;
  update public.so_sesi set diubah = now() where id = i.sesi_id;
  perform private.so_catat(i.sesi_id, 'Koreksi ' || i.sku || ': ' || array_to_string(ubah, ', '));
end $$;
revoke all on function public.so_koreksi(uuid, integer, integer, text) from public;
grant execute on function public.so_koreksi(uuid, integer, integer, text) to authenticated;

-- ------------------------------------------------------------ review: tambah status per bagian
create or replace function public.so_review(p_sesi uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', i.id, 'sku', i.sku, 'sku_gudang', i.sku_gudang, 'nama', i.nama, 'rak', i.rak, 'foto', i.foto,
    'rak_awal', i.rak_awal, 'rak_ubah_oleh', i.rak_ubah_oleh, 'rak_ubah_pada', i.rak_ubah_pada,
    'snap_onhand', i.snap_onhand, 'snap_alokasi', i.snap_alokasi, 'snap_tersedia', i.snap_tersedia, 'snap_promo', i.snap_promo,
    'snap_tunda', i.snap_tunda, 'snap_g', i.snap_g_tersedia, 'snap_g_tunda', i.snap_g_tunda, 'modal', i.snap_modal, 'g_modal', i.snap_g_modal,
    'nol_qty', i.nol_qty, 'nol_ok', i.nol_ok, 'nol_pesan', i.nol_pesan, 'ada_di_bs', i.ada_di_bs, 'g_ada_di_bs', i.g_ada_di_bs,
    'hitung_rak', i.hitung_rak, 'hitung_gudang', i.hitung_gudang, 'hitung_ke', i.hitung_ke, 'hitung_oleh', i.hitung_oleh, 'hitung_pada', i.hitung_pada,
    'gudang_ke', i.gudang_ke, 'gudang_oleh', i.gudang_oleh, 'gudang_pada', i.gudang_pada, 'minta_ulang_gudang', i.minta_ulang_gudang,
    'minta_ulang', i.minta_ulang, 'catatan', i.catatan,
    'tunda_kini', private.so_tunda(i.sku), 'g_tunda_kini', case when i.sku_gudang is null then 0 else private.so_tunda(i.sku_gudang) end,
    'riwayat', (select jsonb_agg(jsonb_build_object('ke', h.ke, 'rak', h.rak, 'gudang', h.gudang, 'oleh', h.oleh, 'pada', h.pada, 'lokasi', h.lokasi, 'bagian', h.bagian, 'koreksi', h.koreksi) order by h.pada, h.id) from public.so_hitung h where h.item_id = i.id),
    'kirim_delta', i.kirim_delta, 'kirim_g_delta', i.kirim_g_delta, 'akhir_tersedia', i.akhir_tersedia, 'akhir_g', i.akhir_g,
    'akhir_tunda', i.akhir_tunda, 'akhir_g_tunda', i.akhir_g_tunda, 'cek_ok', i.cek_ok, 'cek_pesan', i.cek_pesan
  ) order by i.rak nulls last, i.sku) from public.so_item i where i.sesi_id = p_sesi and i.company_id = public.raksa_company()), '[]'::jsonb);
end $$;
