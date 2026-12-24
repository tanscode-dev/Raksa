-- Raksa: bukti dibuka langsung di Google Drive ("siapa saja yang punya tautan", hanya lihat), supaya tidak memakai trafik Supabase (24/12/2026).
alter table public.raksa_bukti add column publik boolean not null default false;
create or replace function public.raksa_bukti_daftar(p_kunci text[]) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.raksa_bukti_wajib();
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'kunci', b.kunci, 'kotak', b.kotak, 'nama', b.nama, 'mime', b.mime, 'ukuran', b.ukuran, 'oleh', b.oleh_nama, 'dibuat', b.dibuat, 'saya', b.oleh = a.uid, 'drive', case when b.publik then b.drive_id end) order by b.kotak, b.dibuat)
    from public.raksa_bukti b where b.company_id = a.cid and b.kunci = any(p_kunci[1:20]) and b.status = 'AKTIF'), '[]');
end $$;

create or replace function public.raksa_bukti_svc(p_aksi text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path to '' as $$
declare f public.raksa_bukti; c uuid := nullif(p->>'company_id', '')::uuid; r record; buang uuid[] := '{}'; namai uuid[] := '{}'; ks jsonb;
begin
  if p_aksi = 'file' then
    select * into f from public.raksa_bukti where id = (p->>'id')::uuid;
    return case when f.id is null then null else to_jsonb(f) || jsonb_build_object('tgl', to_char(coalesce(f.tanggal, (f.dibuat at time zone 'Asia/Jakarta')::date), 'DD-MM-YYYY')) end;
  elsif p_aksi = 'rapi' then
    update public.raksa_bukti set rapi = true, folder_id = p->>'folder_id', publik = coalesce((p->>'publik')::boolean, publik) where id = (p->>'id')::uuid; return 'true';
  elsif p_aksi = 'selesai' then
    update public.raksa_bukti set status = 'AKTIF', drive_id = p->>'drive_id', folder_id = p->>'folder_id', ukuran = coalesce((p->>'ukuran')::bigint, ukuran), mime = coalesce(p->>'mime', mime) where id = (p->>'id')::uuid and status = 'MENGUNGGAH' returning * into f;
    return to_jsonb(f.id is not null);
  elsif p_aksi = 'sisa' then
    -- formulir yang ditinggalkan lebih dari 2 hari: bila kasusnya ternyata ada, filenya dipertahankan; bila tidak, dibuang ke Sampah Drive
    for r in select distinct kunci from public.raksa_bukti where company_id = c and not disimpan and status <> 'DIHAPUS' and dibuat < now() - interval '2 days' limit 20 loop
      select data into ks from public.dokumen where company_id = c and koleksi = 'cases' and not dihapus and data->>'buktiGrup' = r.kunci limit 1;
      if ks is not null then namai := namai || private.raksa_bukti_tetapkan(c, r.kunci, ks->>'jenis', coalesce(nullif(ks->>'nomor', ''), nullif(ks->>'sku', ''), nullif(ks->>'skuAwal', '')), (coalesce(nullif(ks->>'tanggal', ''), ks->>'dibuatPada')::timestamptz at time zone 'Asia/Jakarta')::date);
      else
        with u as (update public.raksa_bukti set status = 'DIHAPUS' where company_id = c and kunci = r.kunci and not disimpan and status <> 'DIHAPUS' and dibuat < now() - interval '2 days' returning id) select buang || coalesce(array_agg(id), '{}') into buang from u;
      end if;
    end loop;
    -- yang gagal dipindah tadi (Drive sibuk, koneksi putus) dicoba lagi
    namai := namai || coalesce((select array_agg(x.id) from (select id from public.raksa_bukti where company_id = c and disimpan and not rapi and status = 'AKTIF' and dibuat < now() - interval '10 minutes' and not id = any(namai) order by dibuat limit 20) x), '{}');
    return jsonb_build_object('buang', to_jsonb(buang), 'namai', to_jsonb(namai));
  end if;
  raise exception 'aksi tidak dikenal';
end $$;

-- file yang sudah terunggah ikut dibagikan saat dirapikan pada unggahan berikutnya
update public.raksa_bukti set rapi = false where status = 'AKTIF' and disimpan;
