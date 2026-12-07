-- Stock Opname (07/12/2026, permintaan pemilik):
-- 1) Penghitung bisa sekaligus memperbarui lokasi rak SKU. Lokasi baru langsung disimpan ke master SKU Raksa
--    (dokumen skus.rak → ikut ke Katalog lewat trigger kat_sinkron). Rak lama tetap dicatat di so_item.rak_awal + so_log.
-- 2) Riwayat hitung (hitung ke-1, 2, 3 …) menyimpan lokasi rak saat dihitung, untuk laporan / ekspor Excel.
alter table public.so_item add column if not exists rak_awal text, add column if not exists rak_ubah_oleh text, add column if not exists rak_ubah_pada timestamptz;
alter table public.so_hitung add column if not exists lokasi text;

drop function if exists public.so_input(uuid, integer, integer);
create or replace function public.so_input(p_item uuid, p_rak integer, p_gudang integer, p_lokasi text default null)
returns void language plpgsql security definer set search_path to '' as $$
declare i public.so_item; nm text := private.so_nama(); lok text := nullif(upper(regexp_replace(trim(coalesce(p_lokasi, '')), '\s+', ' ', 'g')), '');
begin
  perform private.so_wajib(array['OWNER','ADMIN','KARYAWAN']);
  select * into i from public.so_item where id = p_item and company_id = public.raksa_company() for update;
  if i.id is null then raise exception 'SKU tidak ditemukan.'; end if;
  if (select status from public.so_sesi where id = i.sesi_id) <> 'MENGHITUNG' then raise exception 'Sesi tidak sedang dihitung.'; end if;
  if not i.nol_ok then raise exception 'SKU % belum terkunci.', i.sku; end if;
  if p_rak is null or p_rak < 0 or coalesce(p_gudang, 0) < 0 then raise exception 'Jumlah tidak boleh kosong atau minus.'; end if;
  if i.sku_gudang is null then p_gudang := 0; elsif p_gudang is null then raise exception 'Isi juga jumlah di gudang (boleh 0).'; end if;
  if lok is not null and length(lok) > 40 then raise exception 'Nama rak terlalu panjang (maks. 40 huruf).'; end if;

  -- lokasi rak berubah → simpan ke master SKU Raksa (Katalog ikut lewat trigger)
  if lok is not null and lok is distinct from upper(coalesce(i.rak, '')) then
    update public.dokumen set data = jsonb_set(data, '{rak}', to_jsonb(lok)), diubah_pada = now(), diubah_oleh = auth.uid()
     where company_id = i.company_id and koleksi = 'skus' and id = i.sku and not dihapus;
    if not found then raise exception 'SKU % tidak ada di master Raksa, rak tidak bisa diubah.', i.sku; end if;
    update public.so_item set rak_awal = coalesce(rak_awal, rak, ''), rak = lok, rak_ubah_oleh = nm, rak_ubah_pada = now() where id = p_item;
    perform private.so_catat(i.sesi_id, 'Rak ' || i.sku || ': ' || coalesce(nullif(i.rak, ''), '(kosong)') || ' → ' || lok);
    i.rak := lok;
  end if;

  if i.hitung_ke > 0 and not i.minta_ulang then
    update public.so_item set hitung_rak = p_rak, hitung_gudang = p_gudang, hitung_oleh = nm, hitung_pada = now() where id = p_item;
    update public.so_hitung set rak = p_rak, gudang = p_gudang, oleh = nm, user_id = auth.uid(), pada = now(), lokasi = i.rak
     where id = (select max(id) from public.so_hitung where item_id = p_item);
  else
    update public.so_item set hitung_rak = p_rak, hitung_gudang = p_gudang, hitung_ke = i.hitung_ke + 1, minta_ulang = false,
      hitung_oleh = nm, hitung_pada = now() where id = p_item;
    insert into public.so_hitung(item_id, sesi_id, company_id, ke, rak, gudang, oleh, user_id, lokasi)
    values (p_item, i.sesi_id, i.company_id, i.hitung_ke + 1, p_rak, p_gudang, nm, auth.uid(), i.rak);
  end if;
  update public.so_sesi set diubah = now() where id = i.sesi_id;
end $$;
revoke all on function public.so_input(uuid, integer, integer, text) from public;
grant execute on function public.so_input(uuid, integer, integer, text) to authenticated;

-- Daftar nama rak yang sudah dipakai di master SKU (pilihan saat ubah rak).
create or replace function public.so_daftar_rak() returns text[] language plpgsql stable security definer set search_path to '' as $$
begin
  perform private.so_wajib(array['OWNER','ADMIN','KARYAWAN']);
  return coalesce((select array_agg(r order by r) from (
    select distinct upper(trim(data->>'rak')) r from public.dokumen
     where company_id = public.raksa_company() and koleksi = 'skus' and not dihapus and coalesce(trim(data->>'rak'), '') <> '') x), '{}');
end $$;
revoke all on function public.so_daftar_rak() from public;
grant execute on function public.so_daftar_rak() to authenticated;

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
    'minta_ulang', i.minta_ulang, 'catatan', i.catatan,
    'tunda_kini', private.so_tunda(i.sku), 'g_tunda_kini', case when i.sku_gudang is null then 0 else private.so_tunda(i.sku_gudang) end,
    'riwayat', (select jsonb_agg(jsonb_build_object('ke', h.ke, 'rak', h.rak, 'gudang', h.gudang, 'oleh', h.oleh, 'pada', h.pada, 'lokasi', h.lokasi) order by h.ke) from public.so_hitung h where h.item_id = i.id),
    'kirim_delta', i.kirim_delta, 'kirim_g_delta', i.kirim_g_delta, 'akhir_tersedia', i.akhir_tersedia, 'akhir_g', i.akhir_g,
    'akhir_tunda', i.akhir_tunda, 'akhir_g_tunda', i.akhir_g_tunda, 'cek_ok', i.cek_ok, 'cek_pesan', i.cek_pesan
  ) order by i.rak nulls last, i.sku) from public.so_item i where i.sesi_id = p_sesi and i.company_id = public.raksa_company()), '[]'::jsonb);
end $$;
