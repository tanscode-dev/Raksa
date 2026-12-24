-- Raksa: foto & video bukti kasus (Konfirmasi, Komplain, Retur, Barang Rusak, Barang Masuk) diunggah langsung ke Google Drive pemilik (24/12/2026).
-- Database hanya menyimpan catatan file. Isi kasus lama dan link lama tidak diubah. Sambungan Drive memakai milik Tugas (tugas_svc).
-- kunci = 'grup:<uuid>' (dibuat saat mengisi formulir, disimpan di kasus sebagai buktiGrup) atau 'kasus:<id kasus>' (ditambahkan belakangan dari rincian kasus).
create table public.raksa_bukti (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  kunci text not null check (kunci ~ '^(grup|kasus):.{4,80}$'),
  kotak text not null check (kotak in ('BUKTI','PACKING','CCTV','UNBOXING','RETUR')),
  jenis text not null check (jenis in ('KONFIRMASI','KOMPLAIN','RETUR','RUSAK','MASUK')),
  acuan text,                                  -- nomor pesanan, atau SKU
  tanggal date,                                -- tanggal kasus (WIB), dipakai di nama folder
  urut int not null default 1,
  status text not null default 'MENGUNGGAH' check (status in ('MENGUNGGAH','AKTIF','DIHAPUS')),
  disimpan boolean not null default false,
  rapi boolean not null default false,         -- nama & folder di Drive sudah sesuai catatan ini
  nama text not null, nama_asli text, mime text, ukuran bigint,
  drive_id text, folder_id text,
  oleh uuid, oleh_nama text, dibuat timestamptz not null default now()
);
create index raksa_bukti_kunci on public.raksa_bukti(company_id, kunci);
create index raksa_bukti_acuan on public.raksa_bukti(company_id, acuan, kotak);
create index raksa_bukti_draf on public.raksa_bukti(company_id, dibuat) where (not disimpan or not rapi) and status <> 'DIHAPUS';
alter table public.raksa_bukti enable row level security;
revoke all on public.raksa_bukti from anon, authenticated;

create function private.raksa_bukti_wajib(out cid uuid, out uid uuid, out akses text) language plpgsql stable security definer set search_path to '' as $$
begin
  uid := auth.uid(); cid := public.raksa_usaha_saya(); akses := public.akses_saya();
  if uid is null or cid is null or akses is null or akses not in ('OWNER','ADMIN') then raise exception 'Akun ini tidak punya hak untuk foto bukti.' using errcode = '42501'; end if;
end $$;

-- contoh: 2612ABC - Bukti CCTV packing 01.mp4
create function private.raksa_bukti_nama(p_acuan text, p_jenis text, p_kotak text, p_urut int, p_asli text) returns text language sql immutable set search_path to '' as $$
  select coalesce(nullif(trim(left(regexp_replace(p_acuan, '[\\/:*?"<>|[:cntrl:]]+', '-', 'g'), 80)), ''), 'Belum disimpan') || ' - '
    || case p_kotak when 'PACKING' then 'Bukti packing' when 'CCTV' then 'Bukti CCTV packing' when 'RETUR' then 'Bukti retur' when 'UNBOXING' then case when p_jenis = 'RETUR' then 'Bukti unboxing retur' else 'Bukti unboxing pembeli' end else 'Bukti' end
    || ' ' || lpad(p_urut::text, greatest(2, length(p_urut::text)), '0') || coalesce('.' || lower(substring(p_asli from '\.([A-Za-z0-9]{1,8})$')), '') $$;

create function public.raksa_bukti_status() returns text language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.raksa_bukti_wajib();
  return coalesce((select drive_status from public.tugas_pengaturan where company_id = a.cid), 'belum');
end $$;

create function public.raksa_bukti_siap(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a record; f public.raksa_bukti; k text := p->>'kunci'; asli text := left(coalesce(nullif(trim(p->>'nama_asli'), ''), 'file'), 200); ext text; ac text := nullif(trim(left(p->>'acuan', 80)), ''); jn text := p->>'jenis'; ks jsonb; u int; tg date;
begin
  a := private.raksa_bukti_wajib();
  if coalesce((select drive_status from public.tugas_pengaturan where company_id = a.cid), 'belum') <> 'aktif' then raise exception 'Google Drive belum dihubungkan. Minta Pemilik menghubungkannya di Tugas, Pengaturan.'; end if;
  if coalesce((p->>'ukuran')::bigint, 0) not between 1 and 2147483648 then raise exception 'Ukuran file maksimal 2 GB.'; end if;
  ext := lower(substring(asli from '\.([A-Za-z0-9]{1,8})$'));
  if coalesce(p->>'mime', '') !~* '^(image/(jpeg|png|webp|gif|heic|heif|avif|bmp)|video/[a-z0-9.+-]+|application/pdf)$' and coalesce(ext, '') not in ('jpg','jpeg','png','webp','heic','heif','mp4','mov','avi','mkv','3gp','webm','m4v','pdf') then
    raise exception 'Bukti harus berupa foto, video, atau PDF.'; end if;
  if k like 'kasus:%' then
    select data into ks from public.dokumen where company_id = a.cid and koleksi = 'cases' and id = substr(k, 7) and not dihapus;
    if ks is null then raise exception 'Kasus ini belum tersimpan di server. Tunggu sebentar lalu coba lagi.'; end if;
    jn := ks->>'jenis'; ac := coalesce(nullif(ks->>'nomor', ''), nullif(ks->>'sku', ''), substr(k, 7)); tg := (coalesce(nullif(ks->>'tanggal', ''), ks->>'dibuatPada')::timestamptz at time zone 'Asia/Jakarta')::date;
  elsif k !~ '^grup:[0-9a-f-]{36}$' or k is null then raise exception 'Formulir tidak dikenal. Muat ulang halaman.';
  elsif exists (select 1 from public.raksa_bukti where company_id <> a.cid and kunci = k) then raise exception 'Formulir tidak dikenal. Muat ulang halaman.'; end if;
  if (select count(*) from public.raksa_bukti where company_id = a.cid and kunci = k and status = 'AKTIF') >= 40 then raise exception 'Maksimal 40 file per kasus.'; end if;
  perform pg_advisory_xact_lock(hashtext('raksa_bukti:' || a.cid));
  -- coba lagi sesudah gagal: nomor urut yang gagal dipakai ulang
  if coalesce(p->>'gagal', '') ~ '^[0-9a-f-]{36}$' then update public.raksa_bukti set status = 'DIHAPUS' where id = (p->>'gagal')::uuid and company_id = a.cid and oleh = a.uid and status = 'MENGUNGGAH'; end if;
  select coalesce(max(urut), 0) + 1 into u from public.raksa_bukti where company_id = a.cid and status <> 'DIHAPUS' and acuan is not distinct from ac and kotak = p->>'kotak' and (ac is not null or kunci = k);
  insert into public.raksa_bukti(company_id, kunci, kotak, jenis, acuan, tanggal, urut, disimpan, nama, nama_asli, mime, ukuran, oleh, oleh_nama)
  values (a.cid, k, p->>'kotak', jn, ac, tg, u, k like 'kasus:%' or exists (select 1 from public.raksa_bukti where company_id = a.cid and kunci = k and disimpan), private.raksa_bukti_nama(ac, jn, p->>'kotak', u, asli), asli, left(p->>'mime', 120), (p->>'ukuran')::bigint, a.uid, private.tugas_nama(a.uid)) returning * into f;
  return jsonb_build_object('id', f.id, 'nama', f.nama);
end $$;

create function public.raksa_bukti_daftar(p_kunci text[]) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.raksa_bukti_wajib();
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'kunci', b.kunci, 'kotak', b.kotak, 'nama', b.nama, 'mime', b.mime, 'ukuran', b.ukuran, 'oleh', b.oleh_nama, 'dibuat', b.dibuat, 'saya', b.oleh = a.uid) order by b.kotak, b.dibuat)
    from public.raksa_bukti b where b.company_id = a.cid and b.kunci = any(p_kunci[1:20]) and b.status = 'AKTIF'), '[]');
end $$;

-- dipakai saat kasus disimpan (dan saat membereskan file yang tertinggal): tetapkan nomor pesanan/SKU & tanggal, kembalikan file yang perlu dirapikan di Drive
create function private.raksa_bukti_tetapkan(p_company uuid, p_kunci text, p_jenis text, p_acuan text, p_tanggal date) returns uuid[] language plpgsql security definer set search_path to '' as $$
declare f public.raksa_bukti; ubah uuid[] := '{}'; ac text := nullif(trim(left(p_acuan, 80)), ''); u int;
begin
  perform pg_advisory_xact_lock(hashtext('raksa_bukti:' || p_company));
  for f in select * from public.raksa_bukti where company_id = p_company and kunci = p_kunci and status <> 'DIHAPUS' order by dibuat for update loop
    if f.acuan is distinct from ac and ac is not null then
      select coalesce(max(urut), 0) + 1 into u from public.raksa_bukti where company_id = p_company and status <> 'DIHAPUS' and acuan = ac and kotak = f.kotak;
      update public.raksa_bukti set disimpan = true, acuan = ac, urut = u, nama = private.raksa_bukti_nama(ac, jenis, kotak, u, nama_asli), rapi = false where id = f.id;
    end if;
    update public.raksa_bukti set disimpan = true, tanggal = coalesce(p_tanggal, tanggal), rapi = rapi and coalesce(p_tanggal, tanggal) is not distinct from tanggal and disimpan where id = f.id returning * into f;
    if not f.rapi and f.status = 'AKTIF' then ubah := ubah || f.id; end if;
  end loop;
  return ubah;
end $$;
create function public.raksa_bukti_simpan(p_kunci text, p_jenis text, p_acuan text, p_tanggal timestamptz default null) returns uuid[] language plpgsql security definer set search_path to '' as $$
declare a record;
begin
  a := private.raksa_bukti_wajib();
  if p_kunci not like 'grup:%' then raise exception 'Formulir tidak dikenal.'; end if;
  return private.raksa_bukti_tetapkan(a.cid, p_kunci, p_jenis, p_acuan, (coalesce(p_tanggal, now()) at time zone 'Asia/Jakarta')::date);
end $$;

-- belum disimpan: pengunggahnya. Sudah disimpan: Pemilik, atau pengunggahnya selama 24 jam pertama atau selama kasus belum disetujui.
create function public.raksa_bukti_hapus(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
declare a record; f public.raksa_bukti;
begin
  a := private.raksa_bukti_wajib();
  select * into f from public.raksa_bukti where id = p_id and company_id = a.cid and status <> 'DIHAPUS' for update;
  if f.id is null then raise exception 'File tidak ditemukan.'; end if;
  if a.akses <> 'OWNER' and f.oleh is distinct from a.uid then raise exception 'File ini diunggah %. Hanya dia atau Pemilik yang bisa menghapusnya.', coalesce(f.oleh_nama, 'orang lain') using errcode = '42501'; end if;
  if a.akses <> 'OWNER' and f.disimpan and f.dibuat < now() - interval '24 hours' and exists (select 1 from public.dokumen d where d.company_id = a.cid and d.koleksi = 'cases' and not d.dihapus and (('kasus:' || d.id) = f.kunci or d.data->>'buktiGrup' = f.kunci) and coalesce(d.data->>'status', '') not in ('BARU','DITOLAK')) then
    raise exception 'Kasus ini sudah disetujui dan buktinya sudah lebih dari 1 hari. Hanya Pemilik yang bisa menghapusnya.' using errcode = '42501'; end if;
  update public.raksa_bukti set status = 'DIHAPUS' where id = f.id;
end $$;

create function public.raksa_bukti_boleh(p_ids uuid[]) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.raksa_bukti_wajib();
  return coalesce((select jsonb_agg(id) from public.raksa_bukti where company_id = a.cid and id = any(p_ids[1:300]) and status = 'AKTIF'), '[]');
end $$;

create function public.raksa_bukti_svc(p_aksi text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path to '' as $$
declare f public.raksa_bukti; c uuid := nullif(p->>'company_id', '')::uuid; r record; buang uuid[] := '{}'; namai uuid[] := '{}'; ks jsonb;
begin
  if p_aksi = 'file' then
    select * into f from public.raksa_bukti where id = (p->>'id')::uuid;
    return case when f.id is null then null else to_jsonb(f) || jsonb_build_object('tgl', to_char(coalesce(f.tanggal, (f.dibuat at time zone 'Asia/Jakarta')::date), 'DD-MM-YYYY')) end;
  elsif p_aksi = 'rapi' then
    update public.raksa_bukti set rapi = true, folder_id = p->>'folder_id' where id = (p->>'id')::uuid; return 'true';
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

do $$ declare r record; begin
  for r in select p.oid::regprocedure f, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'raksa\_bukti%' and n.nspname in ('public','private') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' and r.proname <> 'raksa_bukti_svc' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;
grant execute on function public.raksa_bukti_svc(text, jsonb) to service_role;
