-- Pantau Retur (22/12/2026): scan paket retur saat diterima dari kurir (tahap 1),
-- daftar retur yang seharusnya kembali + umur & tindakan ke CS. Tahap 2 (buka & cek) tetap "Input retur" di Raksa.
-- Semua akses lewat RPC security definer; tabel tidak bisa dibaca/ditulis langsung.

create table if not exists public.retur_terima (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  kode text not null,                 -- yang discan / diketik (resi, nomor pesanan, atau kode paket)
  nomor text,                         -- nomor pesanan bila ketemu di data pesanan Raksa
  tiba_pada timestamptz not null default now(),
  tiba_oleh uuid,
  tiba_nama text,
  catatan text,
  dihapus boolean not null default false,
  dihapus_oleh uuid,
  dihapus_nama text,
  dihapus_pada timestamptz,
  dihapus_alasan text
);
create unique index if not exists retur_terima_nomor_uq on public.retur_terima (company_id, nomor) where nomor is not null and not dihapus;
create unique index if not exists retur_terima_kode_uq on public.retur_terima (company_id, upper(kode)) where nomor is null and not dihapus;
create index if not exists retur_terima_tiba_idx on public.retur_terima (company_id, tiba_pada desc);

create table if not exists public.retur_tindak (
  id bigserial primary key,
  company_id uuid not null,
  nomor text not null,
  aksi text not null check (aksi in ('CS_MARKETPLACE','CS_KURIR','KLAIM','HILANG','ABAIKAN','BUKA_LAGI','CATATAN')),
  catatan text,
  oleh uuid,
  nama text,
  pada timestamptz not null default now()
);
create index if not exists retur_tindak_idx on public.retur_tindak (company_id, nomor, pada desc);

alter table public.retur_terima enable row level security;
alter table public.retur_tindak enable row level security;
revoke all on public.retur_terima, public.retur_tindak from anon, authenticated;

-- peran Raksa akun ini di usaha aktifnya: OWNER / ADMIN / KARYAWAN / null
create or replace function public.retur_akses()
returns text language sql stable security definer set search_path = '' as $$
  select public.raksa_akses_anggota(auth.uid(), public.raksa_usaha_saya())
$$;

create or replace function private.retur_wajib(p_peran text[])
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare c uuid := public.raksa_usaha_saya(); r text;
begin
  if c is null then raise exception 'Akun ini belum punya akses Raksa.'; end if;
  r := public.raksa_akses_anggota(auth.uid(), c);
  if r is null or not (r = any(p_peran)) then raise exception 'Akun ini tidak punya hak untuk tindakan ini.'; end if;
  return c;
end $$;

-- isi pesanan tanpa harga/modal
create or replace function private.retur_isi(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('sku', l->>'sku', 'qty', l->'qty', 'variasi', l->>'variasi', 'nama', l->>'nama')), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p, '[]'::jsonb)) l
$$;

-- Tahap 1: scan paket retur saat diterima dari kurir (semua peran Raksa)
create or replace function public.retur_scan(p_kode text, p_catatan text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c uuid := private.retur_wajib(array['OWNER','ADMIN','KARYAWAN']);
  k text := upper(regexp_replace(coalesce(p_kode, ''), '\s', '', 'g'));
  o jsonb; ada public.retur_terima; kasus jsonb; hasil text;
begin
  if length(k) < 5 then raise exception 'Kode terlalu pendek. Scan resi atau ketik nomor pesanan.'; end if;
  select d.data into o from public.dokumen d
   where d.company_id = c and d.koleksi = 'orders' and not d.dihapus
     and (upper(d.data->>'nomor') = k or upper(d.data->>'resi') = k or upper(d.data->>'paket') = k)
   order by (d.data->>'status' in ('DIBATALKAN','PENGEMBALIAN')) desc, d.diubah_pada desc
   limit 1;
  if o is not null then
    select * into ada from public.retur_terima where company_id = c and nomor = o->>'nomor' and not dihapus;
    if ada.id is null then
      insert into public.retur_terima (company_id, kode, nomor, tiba_oleh, tiba_nama, catatan)
      values (c, k, o->>'nomor', auth.uid(), private.so_nama(), nullif(trim(p_catatan), '')) returning * into ada;
      hasil := 'BARU';
    else hasil := 'SUDAH'; end if;
    select jsonb_build_object('id', d.id, 'status', d.data->>'status', 'tglTerima', d.data->>'tglTerima') into kasus
      from public.dokumen d where d.company_id = c and d.koleksi = 'cases' and not d.dihapus
       and d.data->>'jenis' = 'RETUR' and d.data->>'status' <> 'DITOLAK' and d.data->>'nomor' = o->>'nomor' limit 1;
    return jsonb_build_object('hasil', hasil, 'id', ada.id, 'nomor', o->>'nomor', 'toko', o->>'toko', 'resi', o->>'resi',
      'status', o->>'status', 'alasan', o->>'alasanBatal',
      'diharapkan', (o->>'status' = 'PENGEMBALIAN' or (o->>'status' = 'DIBATALKAN' and nullif(o->>'dikirim', '') is not null)),
      'isi', private.retur_isi(o->'lines'), 'kasus', kasus, 'tiba_pada', ada.tiba_pada, 'tiba_nama', ada.tiba_nama);
  end if;
  select * into ada from public.retur_terima where company_id = c and nomor is null and upper(kode) = k and not dihapus;
  if ada.id is null then
    insert into public.retur_terima (company_id, kode, tiba_oleh, tiba_nama, catatan)
    values (c, k, auth.uid(), private.so_nama(), nullif(trim(p_catatan), '')) returning * into ada;
    hasil := 'TIDAK_DIKENAL';
  else hasil := 'SUDAH_TIDAK_DIKENAL'; end if;
  return jsonb_build_object('hasil', hasil, 'id', ada.id, 'kode', k, 'tiba_pada', ada.tiba_pada, 'tiba_nama', ada.tiba_nama);
end $$;

-- scan terakhir (untuk layar penerima; tanpa nilai uang)
create or replace function public.retur_scan_terakhir(p_jam int default 48)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c uuid := private.retur_wajib(array['OWNER','ADMIN','KARYAWAN']);
begin
  return coalesce((select jsonb_agg(x order by x.tiba_pada desc) from (
    select t.id, t.kode, t.nomor, t.tiba_pada, t.tiba_nama, t.catatan, d.data->>'toko' toko,
      exists (select 1 from public.dokumen k where k.company_id = c and k.koleksi = 'cases' and not k.dihapus and k.data->>'jenis' = 'RETUR'
              and k.data->>'status' <> 'DITOLAK' and k.data->>'nomor' = t.nomor) dicek
    from public.retur_terima t
    left join lateral (select o.data from public.dokumen o where o.company_id = c and o.koleksi = 'orders' and not o.dihapus and o.data->>'nomor' = t.nomor limit 1) d on true
    where t.company_id = c and not t.dihapus and t.tiba_pada > now() - make_interval(hours => greatest(1, least(p_jam, 720)))
    limit 300) x), '[]'::jsonb);
end $$;

-- Daftar pantau (Owner/Admin): pesanan yang seharusnya kembali 120 hari terakhir + yang sudah discan tiba
create or replace function public.retur_pantau()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c uuid := private.retur_wajib(array['OWNER','ADMIN']); abaikan jsonb;
begin
  select coalesce(d.data->'v'->'returAbaikan', '{}'::jsonb) into abaikan
    from public.dokumen d where d.company_id = c and d.koleksi = '_tunggal' and d.id = 'settings' limit 1;
  abaikan := coalesce(abaikan, '{}'::jsonb);
  return jsonb_build_object('sekarang', now(), 'pesanan', coalesce((
    with o as (
      select d.data from public.dokumen d
       where d.company_id = c and d.koleksi = 'orders' and not d.dihapus
         and ((d.data->>'status' = 'DIBATALKAN' and nullif(d.data->>'dikirim', '') is not null) or d.data->>'status' = 'PENGEMBALIAN')
         and coalesce(nullif(d.data->>'batal', ''), nullif(d.data->>'selesai', ''), nullif(d.data->>'dikirim', '')) > to_char((now() - interval '120 days') at time zone 'UTC', 'YYYY-MM-DD')
      union
      select d.data from public.dokumen d join public.retur_terima t on t.company_id = c and t.nomor = d.data->>'nomor' and not t.dihapus
       where d.company_id = c and d.koleksi = 'orders' and not d.dihapus
    )
    select jsonb_agg(jsonb_build_object(
      'nomor', o.data->>'nomor', 'toko', o.data->>'toko', 'marketplace', o.data->>'marketplace', 'resi', o.data->>'resi', 'paket', o.data->>'paket',
      'status', o.data->>'status', 'statusMP', o.data->>'statusMP', 'alasan', o.data->>'alasanBatal', 'pembatal', o.data->>'pembatal',
      'dikirim', o.data->>'dikirim', 'batal', o.data->>'batal', 'selesai', o.data->>'selesai',
      'isi', private.retur_isi(o.data->'lines'),
      'kasus', (select jsonb_build_object('id', k.data->>'id', 'status', k.data->>'status', 'tglTerima', k.data->>'tglTerima', 'kondisi', k.data->>'kondisi')
                from public.dokumen k where k.company_id = c and k.koleksi = 'cases' and not k.dihapus and k.data->>'jenis' = 'RETUR'
                 and k.data->>'status' <> 'DITOLAK' and k.data->>'nomor' = o.data->>'nomor' limit 1),
      'tiba', (select jsonb_build_object('id', t.id, 'pada', t.tiba_pada, 'nama', t.tiba_nama, 'kode', t.kode, 'catatan', t.catatan)
               from public.retur_terima t where t.company_id = c and t.nomor = o.data->>'nomor' and not t.dihapus limit 1),
      'tindak', (select jsonb_agg(jsonb_build_object('aksi', a.aksi, 'catatan', a.catatan, 'nama', a.nama, 'pada', a.pada) order by a.pada desc)
                 from public.retur_tindak a where a.company_id = c and a.nomor = o.data->>'nomor'),
      'abaikanRaksa', abaikan ? (o.data->>'nomor')
    )) from o), '[]'::jsonb),
  'tidakDikenal', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'kode', t.kode, 'pada', t.tiba_pada, 'nama', t.tiba_nama, 'catatan', t.catatan) order by t.tiba_pada desc)
      from public.retur_terima t where t.company_id = c and t.nomor is null and not t.dihapus), '[]'::jsonb));
end $$;

-- Catat tindakan untuk satu atau beberapa pesanan (Owner/Admin)
create or replace function public.retur_tindak_catat(p_nomor text[], p_aksi text, p_catatan text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare c uuid := private.retur_wajib(array['OWNER','ADMIN']); n int;
begin
  if p_aksi not in ('CS_MARKETPLACE','CS_KURIR','KLAIM','HILANG','ABAIKAN','BUKA_LAGI','CATATAN') then raise exception 'Tindakan tidak dikenal'; end if;
  if p_aksi in ('ABAIKAN','HILANG','CATATAN') and coalesce(trim(p_catatan), '') = '' then raise exception 'Isi keterangan dulu.'; end if;
  if coalesce(array_length(p_nomor, 1), 0) = 0 then raise exception 'Pilih pesanannya dulu.'; end if;
  insert into public.retur_tindak (company_id, nomor, aksi, catatan, oleh, nama)
  select c, x, p_aksi, nullif(trim(p_catatan), ''), auth.uid(), private.so_nama() from unnest(p_nomor) x where coalesce(trim(x), '') <> '';
  get diagnostics n = row_count;
  return n;
end $$;

-- Hubungkan scan yang tidak dikenal ke nomor pesanan (Owner/Admin)
create or replace function public.retur_hubungkan(p_id uuid, p_kode text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c uuid := private.retur_wajib(array['OWNER','ADMIN']); k text := upper(regexp_replace(coalesce(p_kode, ''), '\s', '', 'g')); v_nomor text;
begin
  select d.data->>'nomor' into v_nomor from public.dokumen d where d.company_id = c and d.koleksi = 'orders' and not d.dihapus
    and (upper(d.data->>'nomor') = k or upper(d.data->>'resi') = k or upper(d.data->>'paket') = k) limit 1;
  if v_nomor is null then raise exception 'Pesanan % tidak ditemukan di data Raksa.', p_kode; end if;
  if exists (select 1 from public.retur_terima where company_id = c and retur_terima.nomor = v_nomor and not dihapus and id <> p_id) then
    raise exception 'Pesanan % sudah tercatat tiba.', v_nomor; end if;
  update public.retur_terima set nomor = v_nomor, catatan = concat_ws(' · ', catatan, 'dihubungkan oleh ' || private.so_nama())
   where id = p_id and company_id = c and not dihapus and retur_terima.nomor is null;
  if not found then raise exception 'Scan tidak ditemukan.'; end if;
  return jsonb_build_object('nomor', v_nomor);
end $$;

-- Batalkan catatan tiba (salah scan) — tidak dihapus, hanya ditandai (Owner/Admin)
create or replace function public.retur_batal_tiba(p_id uuid, p_alasan text)
returns void language plpgsql security definer set search_path = '' as $$
declare c uuid := private.retur_wajib(array['OWNER','ADMIN']);
begin
  if coalesce(trim(p_alasan), '') = '' then raise exception 'Isi alasan dulu.'; end if;
  update public.retur_terima set dihapus = true, dihapus_oleh = auth.uid(), dihapus_nama = private.so_nama(), dihapus_pada = now(), dihapus_alasan = trim(p_alasan)
   where id = p_id and company_id = c and not dihapus;
  if not found then raise exception 'Scan tidak ditemukan.'; end if;
end $$;

revoke all on function public.retur_akses(), public.retur_scan(text, text), public.retur_scan_terakhir(int), public.retur_pantau(),
  public.retur_tindak_catat(text[], text, text), public.retur_hubungkan(uuid, text), public.retur_batal_tiba(uuid, text) from public, anon;
grant execute on function public.retur_akses(), public.retur_scan(text, text), public.retur_scan_terakhir(int), public.retur_pantau(),
  public.retur_tindak_catat(text[], text, text), public.retur_hubungkan(uuid, text), public.retur_batal_tiba(uuid, text) to authenticated;
revoke all on function private.retur_wajib(text[]), private.retur_isi(jsonb) from public, anon, authenticated;
