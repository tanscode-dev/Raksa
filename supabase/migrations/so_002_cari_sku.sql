-- Pencarian SKU untuk memilih SKU di sesi SO (Katalog, tanpa SKU Gudang Besar karena ikut otomatis).
-- Dipasang 29/11/2026 (so_002_cari_sku + so_003_cari_sku_urutan).
create or replace function public.so_cari_sku(p_sesi uuid, p_q text, p_batas int default 100)
returns table(kode text, nama text, rak text, foto text, gudang text, di_sesi boolean, sesi_lain text)
language plpgsql stable security definer set search_path to '' as $$
declare c uuid := public.raksa_company(); q text := upper(trim(coalesce(p_q, ''))); kata text[];
begin
  perform private.so_wajib(array['OWNER','ADMIN']);
  if length(q) < 2 then return; end if;
  kata := regexp_split_to_array(q, '\s+');
  return query
  select k.kode, k.nama, k.rak, k.foto,
         (select g.kode from public.kat_sku g where g.company_id = c and g.jenis = 'gudang_besar' and g.untuk_id = k.id limit 1),
         exists (select 1 from public.so_item i where i.sesi_id = p_sesi and i.sku = k.kode),
         (select s.nomor from public.so_item i join public.so_sesi s on s.id = i.sesi_id
           where i.company_id = c and i.sku = k.kode and s.id <> p_sesi and s.status not in ('SELESAI','BATAL','PERLU_CEK') limit 1)
    from public.kat_sku k
   where k.company_id = c and k.jenis = 'gudang' and k.aktif
     and (select bool_and(upper(k.kode || ' ' || coalesce(k.nama, '')) like '%' || w || '%') from unnest(kata) w)
   order by (upper(k.kode) like q || '%') desc, (upper(k.kode) like kata[1] || '%') desc, k.kode
   limit least(greatest(coalesce(p_batas, 100), 1), 300);
end $$;
revoke all on function public.so_cari_sku(uuid, text, int) from public, anon;
grant execute on function public.so_cari_sku(uuid, text, int) to authenticated;
