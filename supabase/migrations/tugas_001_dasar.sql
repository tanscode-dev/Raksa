-- Tugas (Business Manager /raksa/tugas/) — 22/12/2026
-- Semua akses lewat RPC tugas_* (security definer). Tabel tidak bisa dibaca langsung dari browser.
-- Hak: setiap akun aktif bisa mengerjakan tugasnya sendiri. bm.tugas.atur = buat, lihat semua & periksa;
--      bm.tugas.periksa = memeriksa tugas yang ditunjuk ke dia; bm.tugas.pengaturan = Google Drive & pengaturan. Pemilik: semua.

create table public.tugas_pengaturan (
  company_id uuid primary key references public.companies(id) on delete cascade,
  susunan text not null default 'bulan' check (susunan in ('bulan','toko','jenis','orang')),
  ingat_jam int[] not null default '{24,3}',
  periksa_jam int not null default 24 check (periksa_jam between 1 and 240),
  drive_status text not null default 'belum' check (drive_status in ('belum','aktif','putus')),
  drive_email text, drive_root text, drive_sejak timestamptz, drive_galat text,
  diubah timestamptz not null default now()
);
create sequence public.tugas_nomor_seq;
create table public.tugas_rutin (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  isi jsonb not null, ulang text not null check (ulang in ('HARIAN','MINGGUAN','BULANAN')),
  hari int[] not null default '{}', tenggat_hari int not null default 0 check (tenggat_hari between 0 and 60),
  tenggat_jam time not null default '17:00', aktif boolean not null default true, terakhir date,
  dibuat_oleh uuid not null, dibuat_nama text, dibuat timestamptz not null default now()
);
create table public.tugas (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  nomor bigint not null default nextval('public.tugas_nomor_seq'),
  grup_id uuid not null, rutin_id uuid references public.tugas_rutin(id) on delete set null,
  judul text not null check (char_length(judul) between 3 and 160),
  jenis text not null check (jenis in ('FOTO_PRODUK','UPLOAD_FOTO','UPLOAD_PRODUK','KONTEN','LAINNYA')),
  toko text, instruksi text,
  penerima uuid not null, penerima_nama text not null,
  pemeriksa uuid, pemeriksa_nama text,
  deadline timestamptz not null, prioritas text not null default 'BIASA' check (prioritas in ('TINGGI','BIASA')),
  target int check (target between 1 and 100000), progres int not null default 0,
  bukti text[] not null default '{}' check (bukti <@ array['FILE','TAUTAN','CATATAN']),
  status text not null default 'BARU' check (status in ('BARU','JALAN','PERIKSA','REVISI','SELESAI','BATAL')),
  catatan text, catatan_revisi text, revisi int not null default 0,
  dibuat_oleh uuid not null, dibuat_nama text not null, dibuat timestamptz not null default now(),
  mulai timestamptz, dikirim timestamptz, pertama_dikirim timestamptz, selesai timestamptz, selesai_oleh uuid, selesai_nama text,
  ingat jsonb not null default '{}', diubah timestamptz not null default now()
);
create index tugas_company_status on public.tugas(company_id, status, deadline);
create index tugas_penerima on public.tugas(penerima, status);
create index tugas_grup on public.tugas(grup_id);
create table public.tugas_file (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  grup_id uuid not null, tugas_id uuid references public.tugas(id) on delete cascade,
  peran text not null check (peran in ('PANDUAN','HASIL')),
  bentuk text not null default 'FILE' check (bentuk in ('FILE','TAUTAN')),
  status text not null default 'MENGUNGGAH' check (status in ('MENGUNGGAH','AKTIF','ULANG','DIGANTI','DIHAPUS')),
  drive_id text, folder_id text, tautan text,
  nama text not null, nama_asli text, mime text, ukuran bigint,
  sku text, urut int, revisi int not null default 1, ganti uuid,
  oleh uuid not null, oleh_nama text, dibuat timestamptz not null default now()
);
create index tugas_file_grup on public.tugas_file(grup_id);
create index tugas_file_tugas on public.tugas_file(tugas_id);
create table public.tugas_log (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  tugas_id uuid not null references public.tugas(id) on delete cascade,
  oleh uuid, nama text, aksi text not null, isi text, waktu timestamptz not null default now()
);
create index tugas_log_tugas on public.tugas_log(tugas_id, id);
create table public.tugas_notif (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null, tingkat text not null check (tingkat in ('TELAT','DEKAT','PERIKSA','REVISI','INFO')),
  judul text not null, isi text, tugas_id uuid references public.tugas(id) on delete cascade,
  dibaca timestamptz, waktu timestamptz not null default now()
);
create index tugas_notif_user on public.tugas_notif(user_id, id desc);
create table public.tugas_push (
  endpoint text primary key, user_id uuid not null, p256dh text not null, auth text not null, perangkat text, dibuat timestamptz not null default now()
);
create index tugas_push_user on public.tugas_push(user_id);
create table private.tugas_drive_token (company_id uuid primary key references public.companies(id) on delete cascade, refresh_token text not null, diubah timestamptz not null default now());
create table private.tugas_oauth_state (state uuid primary key default gen_random_uuid(), company_id uuid not null, user_id uuid not null, dibuat timestamptz not null default now());
create table private.tugas_folder (company_id uuid not null, jalur text not null, drive_id text not null, nama text, pemilik uuid, dibuat timestamptz not null default now(), primary key (company_id, jalur));
create table private.tugas_kunci (id int primary key default 1 check (id = 1), kunci text not null default encode(extensions.gen_random_bytes(32), 'hex'));
insert into private.tugas_kunci default values;

do $$ declare t text; begin
  foreach t in array array['tugas_pengaturan','tugas_rutin','tugas','tugas_file','tugas_log','tugas_notif','tugas_push'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on sequence public.tugas_nomor_seq from anon, authenticated;
alter table private.tugas_drive_token enable row level security;
alter table private.tugas_oauth_state enable row level security;
alter table private.tugas_folder enable row level security;
alter table private.tugas_kunci enable row level security;

-- ------------------------------------------------------------------ akses
create function private.tugas_nama(p_user uuid) returns text language sql stable security definer set search_path to '' as $$
  select coalesce(nullif(trim(p.full_name), ''), split_part(p.email, '@', 1), 'Pengguna') from public.profiles p where p.user_id = p_user $$;

-- usaha aktif & hak akun yang sedang masuk
create function private.tugas_akses(out cid uuid, out uid uuid, out atur boolean, out periksa boolean, out setelan boolean, out perlu_2fa boolean)
language plpgsql stable security definer set search_path to '' as $$
declare m public.memberships; p text[];
begin
  uid := auth.uid();
  if uid is null then return; end if;
  select x.* into m from public.memberships x left join public.profiles pr on pr.user_id = x.user_id
   where x.user_id = uid and x.status = 'active'
   order by (x.company_id = pr.default_company_id) desc nulls last, x.created_at limit 1;
  if m.id is null then return; end if;
  if m.role = 'owner' then
    if (private.jwt_aal2() or private.usaha_demo(m.company_id)) is not true then perlu_2fa := true; return; end if;
    cid := m.company_id; atur := true; periksa := true; setelan := true; return;
  end if;
  p := case when m.role = 'employee' then '{}'::text[] else private.member_perms(m.company_id, m.role, m.custom_role_id, m.role_ids) end;
  cid := m.company_id;
  p := coalesce(p, '{}'); atur := 'bm.tugas.atur' = any(p); periksa := atur or 'bm.tugas.periksa' = any(p); setelan := 'bm.tugas.pengaturan' = any(p);
end $$;

create function private.tugas_wajib(p_hak text default null) returns record language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  select * into a from private.tugas_akses();
  if a.cid is null then raise exception 'Akun ini belum bisa membuka Tugas.' using errcode = '42501'; end if;
  if (p_hak = 'atur' and a.atur is not true) or (p_hak = 'periksa' and a.periksa is not true) or (p_hak = 'setelan' and a.setelan is not true) then
    raise exception 'Anda tidak punya hak untuk tindakan ini.' using errcode = '42501';
  end if;
  return a;
end $$;

-- apakah anggota ini boleh memeriksa (dipakai untuk daftar pemeriksa & penerima notifikasi)
create function private.tugas_boleh_periksa(p_company uuid, p_user uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.memberships m where m.company_id = p_company and m.user_id = p_user and m.status = 'active' and (m.role = 'owner'
    or (m.role <> 'employee' and private.member_perms(m.company_id, m.role, m.custom_role_id, m.role_ids) && array['bm.tugas.atur','bm.tugas.periksa']))) $$;

create function private.tugas_lihat(p_id uuid, a_cid uuid, a_uid uuid, a_atur boolean) returns public.tugas language plpgsql stable security definer set search_path to '' as $$
declare t public.tugas;
begin
  select * into t from public.tugas where id = p_id and company_id = a_cid and (a_atur or penerima = a_uid or pemeriksa = a_uid or dibuat_oleh = a_uid);
  if t.id is null then raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002'; end if;
  return t;
end $$;

-- yang berhak menyetujui: bukan pelaksananya sendiri (kecuali Pemilik), dan punya hak periksa
create function private.tugas_bisa_nilai(t public.tugas, a_uid uuid, a_atur boolean, a_periksa boolean) returns boolean language sql stable security definer set search_path to '' as $$
  select (coalesce(a_atur, false) or (coalesce(a_periksa, false) and t.pemeriksa is not distinct from a_uid))
     and (t.penerima <> a_uid or exists (select 1 from public.memberships m where m.company_id = t.company_id and m.user_id = a_uid and m.role = 'owner' and m.status = 'active')) $$;

-- ------------------------------------------------------------------ catatan & notifikasi
create function private.tugas_catat(p_t public.tugas, p_uid uuid, p_aksi text, p_isi text default null) returns void language sql security definer set search_path to '' as $$
  insert into public.tugas_log(company_id, tugas_id, oleh, nama, aksi, isi)
  values (p_t.company_id, p_t.id, p_uid, case when p_uid is null then 'Sistem' else private.tugas_nama(p_uid) end, p_aksi, p_isi) $$;

create function private.tugas_beritahu(p_company uuid, p_user uuid, p_tingkat text, p_judul text, p_isi text, p_tugas uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_user is null or not exists (select 1 from public.memberships where company_id = p_company and user_id = p_user and status = 'active') then return; end if;
  insert into public.tugas_notif(company_id, user_id, tingkat, judul, isi, tugas_id) values (p_company, p_user, p_tingkat, left(p_judul, 160), left(p_isi, 300), p_tugas);
  -- kirim ke HP/laptop hanya bila orang ini sudah mengaktifkan notifikasi
  if exists (select 1 from public.tugas_push where user_id = p_user) then
    perform net.http_post(url := 'https://huewrdenasnocclygtwv.supabase.co/functions/v1/tugas-notif',
      body := jsonb_build_object('user_id', p_user, 'judul', left(p_judul, 160), 'isi', left(coalesce(p_isi, ''), 300), 'tingkat', p_tingkat, 'tugas_id', p_tugas),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-tugas-kunci', (select kunci from private.tugas_kunci)), timeout_milliseconds := 15000);
  end if;
end $$;
create function private.tugas_wib(t timestamptz) returns text language sql stable set search_path to '' as $$ select to_char(t at time zone 'Asia/Jakarta', 'DD/MM/YYYY HH24.MI') $$;
-- pemeriksa tugas: yang ditunjuk, atau pembuatnya bila tidak ditunjuk
create function private.tugas_pemeriksa(t public.tugas) returns uuid language sql stable set search_path to '' as $$ select coalesce(t.pemeriksa, t.dibuat_oleh) $$;

-- ------------------------------------------------------------------ baca
create function private.tugas_json(t public.tugas) returns jsonb language sql stable security definer set search_path to '' as $$
  select to_jsonb(t) - 'company_id' - 'ingat' || jsonb_build_object(
    'panduan', (select count(*) from public.tugas_file f where f.grup_id = t.grup_id and f.peran = 'PANDUAN' and f.status = 'AKTIF'),
    'file', (select count(*) from public.tugas_file f where f.tugas_id = t.id and f.peran = 'HASIL' and f.status in ('AKTIF','ULANG')),
    'gambar', (select coalesce(jsonb_agg(x.id), '[]') from (select f.id from public.tugas_file f where f.tugas_id = t.id and f.peran = 'HASIL' and f.status = 'AKTIF' and f.bentuk = 'FILE' and f.mime like 'image/%' order by f.urut nulls last, f.dibuat limit 3) x)) $$;

create function public.tugas_saya() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record; s public.tugas_pengaturan;
begin
  select * into a from private.tugas_akses();
  if a.cid is null then return jsonb_build_object('akses', false, 'perlu_2fa', coalesce(a.perlu_2fa, false)); end if;
  select * into s from public.tugas_pengaturan where company_id = a.cid;
  return jsonb_build_object('akses', true, 'uid', a.uid, 'nama', private.tugas_nama(a.uid), 'atur', a.atur, 'periksa', a.periksa, 'setelan', a.setelan,
    'usaha', (select name from public.companies where id = a.cid), 'demo', private.usaha_demo(a.cid),
    'drive', coalesce(s.drive_status, 'belum'), 'periksa_jam', coalesce(s.periksa_jam, 24), 'ingat_jam', to_jsonb(coalesce(s.ingat_jam, '{24,3}')), 'susunan', coalesce(s.susunan, 'bulan'),
    'drive_email', case when a.setelan then s.drive_email end, 'drive_root', case when a.setelan then s.drive_root end, 'drive_sejak', s.drive_sejak, 'drive_galat', case when a.setelan then s.drive_galat end);
end $$;

create function public.tugas_opsi() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.tugas_wajib('atur');
  return jsonb_build_object(
    'orang', (select coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'nama', private.tugas_nama(m.user_id), 'periksa', private.tugas_boleh_periksa(a.cid, m.user_id),
        'hp', exists (select 1 from public.tugas_push p where p.user_id = m.user_id)) order by private.tugas_nama(m.user_id)), '[]')
      from public.memberships m where m.company_id = a.cid and m.status = 'active'),
    'toko', (select coalesce(jsonb_agg(distinct o), '[]') from public.kelompok_usaha k, jsonb_array_elements_text(k.outlets) o where k.company_id = a.cid and k.aktif and o not like 'manual|%'),
    'libur', (select coalesce(jsonb_agg(jsonb_build_object('t', h.date, 'n', h.name)), '[]') from public.holidays h where (h.company_id is null or h.company_id = a.cid) and h.date between current_date and current_date + 400));
end $$;

create function public.tugas_daftar() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.tugas_wajib();
  return jsonb_build_object('kini', now(), 'belum_dibaca', (select count(*) from public.tugas_notif where user_id = a.uid and company_id = a.cid and dibaca is null),
    'tugas', coalesce((select jsonb_agg(private.tugas_json(t) order by t.deadline, t.nomor) from public.tugas t
      where t.company_id = a.cid and (a.atur or t.penerima = a.uid or t.pemeriksa = a.uid or t.dibuat_oleh = a.uid)
        and (t.status in ('BARU','JALAN','PERIKSA','REVISI') or (t.status = 'SELESAI' and t.selesai > now() - interval '21 days'))), '[]'));
end $$;

create function public.tugas_detail(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record; t public.tugas;
begin
  a := private.tugas_wajib();
  t := private.tugas_lihat(p_id, a.cid, a.uid, a.atur);
  return private.tugas_json(t) || jsonb_build_object('bisa_nilai', private.tugas_bisa_nilai(t, a.uid, a.atur, a.periksa), 'milik_saya', t.penerima = a.uid, 'atur', a.atur or t.dibuat_oleh = a.uid,
    'berkas', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'peran', f.peran, 'bentuk', f.bentuk, 'status', f.status, 'nama', f.nama, 'nama_asli', f.nama_asli, 'mime', f.mime, 'ukuran', f.ukuran, 'tautan', f.tautan, 'sku', f.sku, 'urut', f.urut, 'revisi', f.revisi, 'oleh', f.oleh_nama, 'dibuat', f.dibuat) order by f.peran desc, f.sku nulls last, f.urut nulls last, f.dibuat), '[]')
       from public.tugas_file f where f.grup_id = t.grup_id and (f.tugas_id = t.id or f.peran = 'PANDUAN') and f.status in ('AKTIF','ULANG')),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('nama', l.nama, 'aksi', l.aksi, 'isi', l.isi, 'waktu', l.waktu) order by l.id desc), '[]') from public.tugas_log l where l.tugas_id = t.id),
    'teman', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nama', x.penerima_nama, 'status', x.status)), '[]') from public.tugas x where a.atur and x.grup_id = t.grup_id and x.id <> t.id));
end $$;

-- ------------------------------------------------------------------ buat & ubah
create function private.tugas_buat_dari(p_company uuid, p jsonb, p_deadline timestamptz, p_oleh uuid, p_rutin uuid default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare g uuid := gen_random_uuid(); o uuid; t public.tugas; ids jsonb := '[]'; pm uuid := nullif(p->>'pemeriksa', '')::uuid; b text[]; daftar uuid[];
begin
  select array_agg(distinct x::uuid) into daftar from jsonb_array_elements_text(coalesce(p->'penerima', '[]')) x;
  if coalesce(cardinality(daftar), 0) = 0 then raise exception 'Pilih minimal satu orang yang mengerjakan.'; end if;
  if cardinality(daftar) > 30 then raise exception 'Maksimal 30 orang per tugas.'; end if;
  if char_length(trim(coalesce(p->>'judul', ''))) < 3 then raise exception 'Nama tugas minimal 3 huruf.'; end if;
  if pm is not null and not private.tugas_boleh_periksa(p_company, pm) then raise exception 'Pemeriksa yang dipilih tidak punya hak memeriksa.'; end if;
  select coalesce(array_agg(distinct x), '{}') into b from jsonb_array_elements_text(coalesce(p->'bukti', '[]')) x;
  foreach o in array daftar loop
    if not exists (select 1 from public.memberships where company_id = p_company and user_id = o and status = 'active') then raise exception 'Ada penerima yang akunnya tidak aktif.'; end if;
    insert into public.tugas(company_id, grup_id, rutin_id, judul, jenis, toko, instruksi, penerima, penerima_nama, pemeriksa, pemeriksa_nama, deadline, prioritas, target, bukti, dibuat_oleh, dibuat_nama)
    values (p_company, g, p_rutin, left(trim(p->>'judul'), 160), coalesce(p->>'jenis', 'LAINNYA'), nullif(left(trim(p->>'toko'), 80), ''), nullif(left(trim(p->>'instruksi'), 4000), ''), o, private.tugas_nama(o),
      pm, case when pm is not null then private.tugas_nama(pm) end, p_deadline, coalesce(p->>'prioritas', 'BIASA'), nullif(p->>'target', '')::int, b, p_oleh, private.tugas_nama(p_oleh))
    returning * into t;
    perform private.tugas_catat(t, case when p_rutin is null then p_oleh end, case when p_rutin is null then 'Membuat tugas' else 'Tugas rutin dibuat otomatis' end, null);
    if o <> p_oleh or p_rutin is not null then
      perform private.tugas_beritahu(p_company, o, 'INFO', 'Tugas baru: ' || t.judul, 'Deadline ' || private.tugas_wib(t.deadline) || ' WIB', t.id);
    end if;
    ids := ids || to_jsonb(t.id);
  end loop;
  return jsonb_build_object('grup', g, 'ids', ids);
end $$;

create function public.tugas_buat(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a record; d timestamptz;
begin
  a := private.tugas_wajib('atur');
  d := (p->>'deadline')::timestamptz;
  if d is null or d < now() then raise exception 'Deadline sudah lewat. Pilih tanggal atau jam berikutnya.'; end if;
  if d > now() + interval '400 days' then raise exception 'Deadline terlalu jauh.'; end if;
  return private.tugas_buat_dari(a.cid, p, d, a.uid);
end $$;

create function public.tugas_ubah(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare a record; t public.tugas; n public.tugas; d timestamptz; beda text[] := '{}'; o uuid; pm uuid;
begin
  a := private.tugas_wajib('atur');
  select * into t from public.tugas where id = p_id and company_id = a.cid for update;
  if t.id is null then raise exception 'Tugas tidak ditemukan.'; end if;
  if t.status in ('SELESAI','BATAL') then raise exception 'Tugas ini sudah ditutup.'; end if;
  d := coalesce((p->>'deadline')::timestamptz, t.deadline);
  if d is distinct from t.deadline and d < now() then raise exception 'Deadline baru sudah lewat.'; end if;
  o := coalesce(nullif(p->>'penerima', '')::uuid, t.penerima);
  if o <> t.penerima and (t.status <> 'BARU' or not exists (select 1 from public.memberships where company_id = a.cid and user_id = o and status = 'active')) then
    raise exception 'Pelaksana hanya bisa diganti sebelum tugas mulai dikerjakan.'; end if;
  pm := case when p ? 'pemeriksa' then nullif(p->>'pemeriksa', '')::uuid else t.pemeriksa end;
  if pm is not null and pm is distinct from t.pemeriksa and not private.tugas_boleh_periksa(a.cid, pm) then raise exception 'Pemeriksa yang dipilih tidak punya hak memeriksa.'; end if;
  update public.tugas set judul = coalesce(nullif(left(trim(p->>'judul'), 160), ''), judul), instruksi = case when p ? 'instruksi' then nullif(left(trim(p->>'instruksi'), 4000), '') else instruksi end,
    deadline = d, prioritas = coalesce(p->>'prioritas', prioritas), target = case when p ? 'target' then nullif(p->>'target', '')::int else target end,
    penerima = o, penerima_nama = private.tugas_nama(o), pemeriksa = pm, pemeriksa_nama = case when pm is not null then private.tugas_nama(pm) end,
    ingat = case when d is distinct from deadline then '{}'::jsonb else ingat end, diubah = now()
   where id = t.id returning * into n;
  if n.deadline <> t.deadline then beda := beda || ('deadline ' || private.tugas_wib(t.deadline) || ' menjadi ' || private.tugas_wib(n.deadline)); end if;
  if n.judul <> t.judul then beda := beda || 'nama tugas'::text; end if;
  if n.instruksi is distinct from t.instruksi then beda := beda || 'instruksi'::text; end if;
  if n.target is distinct from t.target then beda := beda || ('target menjadi ' || coalesce(n.target::text, 'kosong')); end if;
  if n.prioritas <> t.prioritas then beda := beda || ('prioritas ' || lower(n.prioritas)); end if;
  if n.penerima <> t.penerima then beda := beda || ('pelaksana menjadi ' || n.penerima_nama); end if;
  if n.pemeriksa is distinct from t.pemeriksa then beda := beda || ('pemeriksa menjadi ' || coalesce(n.pemeriksa_nama, 'pembuat tugas')); end if;
  if cardinality(beda) = 0 then return; end if;
  perform private.tugas_catat(n, a.uid, 'Mengubah tugas', array_to_string(beda, ', '));
  if n.penerima <> a.uid then
    perform private.tugas_beritahu(a.cid, n.penerima, 'INFO', case when n.penerima <> t.penerima then 'Tugas baru: ' else 'Tugas diubah: ' end || n.judul, 'Perubahan: ' || array_to_string(beda, ', '), n.id);
  end if;
end $$;

create function public.tugas_batal(p_id uuid, p_alasan text) returns void language plpgsql security definer set search_path to '' as $$
declare a record; t public.tugas;
begin
  a := private.tugas_wajib('atur');
  update public.tugas set status = 'BATAL', diubah = now() where id = p_id and company_id = a.cid and status not in ('SELESAI','BATAL') returning * into t;
  if t.id is null then raise exception 'Tugas ini sudah ditutup.'; end if;
  perform private.tugas_catat(t, a.uid, 'Membatalkan tugas', nullif(left(trim(p_alasan), 500), ''));
  if t.penerima <> a.uid then perform private.tugas_beritahu(a.cid, t.penerima, 'INFO', 'Tugas dibatalkan: ' || t.judul, coalesce(nullif(trim(p_alasan), ''), 'Tidak perlu dikerjakan lagi.'), t.id); end if;
end $$;

-- ------------------------------------------------------------------ mengerjakan
create function private.tugas_kerja(p_id uuid) returns public.tugas language plpgsql security definer set search_path to '' as $$
declare a record; t public.tugas;
begin
  a := private.tugas_wajib();
  select * into t from public.tugas where id = p_id and company_id = a.cid and penerima = a.uid for update;
  if t.id is null then raise exception 'Tugas ini bukan milik Anda.' using errcode = '42501'; end if;
  if t.status = 'PERIKSA' then raise exception 'Hasil sedang diperiksa, jadi terkunci sampai dinilai.'; end if;
  if t.status in ('SELESAI','BATAL') then raise exception 'Tugas ini sudah ditutup.'; end if;
  if t.status = 'BARU' then
    update public.tugas set status = 'JALAN', mulai = now(), diubah = now() where id = t.id returning * into t;
    perform private.tugas_catat(t, a.uid, 'Mulai mengerjakan');
  end if;
  return t;
end $$;

create function public.tugas_progres(p_id uuid, p_n int, p_catatan text) returns void language plpgsql security definer set search_path to '' as $$
declare t public.tugas; n int;
begin
  t := private.tugas_kerja(p_id);
  n := least(greatest(coalesce(p_n, t.progres), 0), coalesce(t.target, 0));
  update public.tugas set progres = n, catatan = nullif(left(trim(coalesce(p_catatan, catatan, '')), 2000), ''), diubah = now() where id = t.id;
  if n <> t.progres then perform private.tugas_catat(t, auth.uid(), 'Memperbarui progres', n || ' dari ' || t.target); end if;
end $$;

create function public.tugas_tautan(p_id uuid, p_url text) returns void language plpgsql security definer set search_path to '' as $$
declare t public.tugas; u text := trim(coalesce(p_url, ''));
begin
  t := private.tugas_kerja(p_id);
  if u !~* '^https?://[^\s<>"]+$' or char_length(u) not between 12 and 1500 then raise exception 'Tautan harus diawali https://'; end if;
  if (select count(*) from public.tugas_file where tugas_id = t.id and bentuk = 'TAUTAN' and status = 'AKTIF') >= 100 then raise exception 'Maksimal 100 tautan per tugas.'; end if;
  insert into public.tugas_file(company_id, grup_id, tugas_id, peran, bentuk, status, tautan, nama, oleh, oleh_nama)
  values (t.company_id, t.grup_id, t.id, 'HASIL', 'TAUTAN', 'AKTIF', u, left(regexp_replace(u, '^https?://(www\.)?', '', 'i'), 120), auth.uid(), private.tugas_nama(auth.uid()));
end $$;

create function public.tugas_file_hapus(p_file uuid) returns void language plpgsql security definer set search_path to '' as $$
declare f public.tugas_file; a record;
begin
  a := private.tugas_wajib();
  select * into f from public.tugas_file where id = p_file and company_id = a.cid and status in ('AKTIF','ULANG','MENGUNGGAH');
  if f.id is null then raise exception 'File tidak ditemukan.'; end if;
  if f.peran = 'PANDUAN' then if a.atur is not true then raise exception 'Hanya pembuat tugas yang bisa menghapus file panduan.' using errcode = '42501'; end if;
  else perform private.tugas_kerja(f.tugas_id); end if;
  update public.tugas_file set status = 'DIHAPUS' where id = f.id;
end $$;

create function public.tugas_kirim(p_id uuid, p_catatan text) returns void language plpgsql security definer set search_path to '' as $$
declare t public.tugas; ds text; nf int; nt int; c text := nullif(left(trim(coalesce(p_catatan, '')), 2000), ''); siapa uuid;
begin
  t := private.tugas_kerja(p_id);
  select coalesce((select drive_status from public.tugas_pengaturan where company_id = t.company_id), 'belum') into ds;
  if t.target is not null and t.progres < t.target then raise exception 'Progres baru % dari %. Lengkapi dulu, atau minta pembuat tugas mengubah targetnya.', t.progres, t.target; end if;
  if exists (select 1 from public.tugas_file where tugas_id = t.id and status = 'ULANG') then
    raise exception 'Masih ada % file yang harus diulang.', (select count(*) from public.tugas_file where tugas_id = t.id and status = 'ULANG'); end if;
  select count(*) filter (where bentuk = 'FILE'), count(*) filter (where bentuk = 'TAUTAN') into nf, nt from public.tugas_file where tugas_id = t.id and peran = 'HASIL' and status = 'AKTIF';
  if 'FILE' = any(t.bukti) and nf = 0 then
    if ds = 'aktif' then raise exception 'Lampirkan foto atau file hasilnya dulu.';
    elsif nt = 0 then raise exception 'Google Drive belum dihubungkan. Untuk sementara, tempel tautan hasilnya.'; end if;
  end if;
  if 'TAUTAN' = any(t.bukti) and nt = 0 then raise exception 'Tempel tautan hasilnya dulu.'; end if;
  if 'CATATAN' = any(t.bukti) and c is null then raise exception 'Isi catatan hasilnya dulu.'; end if;
  update public.tugas set status = 'PERIKSA', catatan = c, dikirim = now(), pertama_dikirim = coalesce(pertama_dikirim, now()), ingat = ingat - 'CEK', diubah = now() where id = t.id returning * into t;
  perform private.tugas_catat(t, auth.uid(), 'Mengirim hasil', c);
  siapa := private.tugas_pemeriksa(t);
  if siapa <> t.penerima then perform private.tugas_beritahu(t.company_id, siapa, 'PERIKSA', 'Harus Anda periksa: ' || t.judul, t.penerima_nama || ' sudah mengirim hasilnya.', t.id); end if;
end $$;

-- ------------------------------------------------------------------ memeriksa
create function public.tugas_periksa(p_id uuid, p_setuju boolean, p_ulang uuid[], p_catatan text) returns void language plpgsql security definer set search_path to '' as $$
declare a record; t public.tugas; c text := nullif(left(trim(coalesce(p_catatan, '')), 2000), ''); n int := 0;
begin
  a := private.tugas_wajib('periksa');
  select * into t from public.tugas where id = p_id and company_id = a.cid for update;
  if t.id is null or private.tugas_bisa_nilai(t, a.uid, a.atur, a.periksa) is not true then raise exception 'Anda tidak bisa menilai tugas ini.' using errcode = '42501'; end if;
  if t.status <> 'PERIKSA' then raise exception 'Tugas ini sudah dinilai atau belum dikirim.'; end if;
  if p_setuju then
    update public.tugas set status = 'SELESAI', selesai = now(), selesai_oleh = a.uid, selesai_nama = private.tugas_nama(a.uid), catatan_revisi = null, diubah = now() where id = t.id returning * into t;
    perform private.tugas_catat(t, a.uid, 'Menyetujui hasil', c);
    if t.penerima <> a.uid then perform private.tugas_beritahu(a.cid, t.penerima, 'INFO', 'Disetujui: ' || t.judul, coalesce(c, 'Hasil Anda sudah disetujui.'), t.id); end if;
  else
    update public.tugas_file set status = 'ULANG' where tugas_id = t.id and peran = 'HASIL' and status = 'AKTIF' and id = any(coalesce(p_ulang, '{}'));
    get diagnostics n = row_count;
    if n = 0 and c is null then raise exception 'Tandai file yang harus diulang, atau tulis catatannya.'; end if;
    update public.tugas set status = 'REVISI', revisi = revisi + 1, catatan_revisi = c, diubah = now() where id = t.id returning * into t;
    perform private.tugas_catat(t, a.uid, 'Mengembalikan untuk revisi', concat_ws('. ', case when n > 0 then n || ' file harus diulang' end, c));
    perform private.tugas_beritahu(a.cid, t.penerima, 'REVISI', 'Perlu revisi: ' || t.judul, concat_ws('. ', case when n > 0 then n || ' file harus diulang' end, c), t.id);
  end if;
end $$;

-- ------------------------------------------------------------------ notifikasi
create function public.tugas_notif_daftar() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.tugas_wajib();
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (select n.id, n.tingkat, n.judul, n.isi, n.tugas_id, n.dibaca, n.waktu, t.status from public.tugas_notif n left join public.tugas t on t.id = n.tugas_id where n.user_id = a.uid and n.company_id = a.cid order by n.id desc limit 80) x), '[]');
end $$;
create function public.tugas_notif_baca() returns void language sql security definer set search_path to '' as $$ update public.tugas_notif set dibaca = now() where user_id = auth.uid() and dibaca is null $$;
create function public.tugas_push_simpan(p_endpoint text, p_p256dh text, p_auth text, p_perangkat text) returns void language plpgsql security definer set search_path to '' as $$
begin
  perform private.tugas_wajib();
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then raise exception 'Alamat notifikasi tidak sah.'; end if;
  insert into public.tugas_push(endpoint, user_id, p256dh, auth, perangkat) values (p_endpoint, auth.uid(), p_p256dh, p_auth, left(p_perangkat, 80))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, perangkat = excluded.perangkat, dibuat = now();
end $$;
create function public.tugas_push_hapus(p_endpoint text) returns void language sql security definer set search_path to '' as $$ delete from public.tugas_push where endpoint = p_endpoint and user_id = auth.uid() $$;

-- ------------------------------------------------------------------ SKU, rutin, rekap, pengaturan
create function public.tugas_cari_sku(p_q text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record; q text := upper(trim(coalesce(p_q, ''))); kata text[];
begin
  a := private.tugas_wajib();
  if char_length(q) < 2 then return '[]'; end if;
  kata := regexp_split_to_array(replace(replace(q, '%', ''), '_', '\_'), '\s+');
  return coalesce((select jsonb_agg(jsonb_build_object('kode', x.kode, 'nama', x.nama)) from (select k.kode, k.nama from public.kat_sku k where k.company_id = a.cid and k.aktif and k.jenis <> 'gudang_besar'
     and (select bool_and(upper(k.kode || ' ' || coalesce(k.nama, '')) like '%' || w || '%') from unnest(kata) w)
     order by (upper(k.kode) = q) desc, (upper(k.kode) like kata[1] || '%') desc, k.kode limit 25) x), '[]');
end $$;

create function public.tugas_rutin_daftar() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.tugas_wajib('atur');
  return coalesce((select jsonb_agg(to_jsonb(r) - 'company_id' || jsonb_build_object('penerima_nama', (select string_agg(private.tugas_nama(x::uuid), ', ') from jsonb_array_elements_text(r.isi->'penerima') x)) order by r.aktif desc, r.dibuat desc) from public.tugas_rutin r where r.company_id = a.cid), '[]');
end $$;
create function public.tugas_rutin_simpan(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare a record; i uuid := nullif(p->>'id', '')::uuid; h int[]; u text := p->>'ulang';
begin
  a := private.tugas_wajib('atur');
  if i is not null and p ? 'aktif' and not p ? 'isi' then
    update public.tugas_rutin set aktif = (p->>'aktif')::boolean where id = i and company_id = a.cid; return i; end if;
  select coalesce(array_agg(distinct x::int), '{}') into h from jsonb_array_elements_text(coalesce(p->'hari', '[]')) x;
  if u = 'MINGGUAN' and (cardinality(h) = 0 or not h <@ array[1,2,3,4,5,6,7]) then raise exception 'Pilih harinya.'; end if;
  if u = 'BULANAN' and (cardinality(h) <> 1 or h[1] not between 1 and 31) then raise exception 'Pilih tanggalnya.'; end if;
  if char_length(trim(coalesce(p->'isi'->>'judul', ''))) < 3 then raise exception 'Nama tugas minimal 3 huruf.'; end if;
  if jsonb_array_length(coalesce(p->'isi'->'penerima', '[]')) = 0 then raise exception 'Pilih minimal satu orang yang mengerjakan.'; end if;
  if i is null then
    insert into public.tugas_rutin(company_id, isi, ulang, hari, tenggat_hari, tenggat_jam, dibuat_oleh, dibuat_nama)
    values (a.cid, p->'isi', u, h, coalesce((p->>'tenggat_hari')::int, 0), coalesce((p->>'tenggat_jam')::time, '17:00'), a.uid, private.tugas_nama(a.uid)) returning id into i;
  else
    update public.tugas_rutin set isi = p->'isi', ulang = u, hari = h, tenggat_hari = coalesce((p->>'tenggat_hari')::int, 0), tenggat_jam = coalesce((p->>'tenggat_jam')::time, '17:00') where id = i and company_id = a.cid;
  end if;
  return i;
end $$;

create function public.tugas_rekap(p_dari date, p_sampai date) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record; d timestamptz; s timestamptz;
begin
  a := private.tugas_wajib('atur');
  if p_sampai < p_dari or p_sampai - p_dari > 400 then raise exception 'Rentang tanggal tidak sah.'; end if;
  d := p_dari::timestamp at time zone 'Asia/Jakarta'; s := (p_sampai + 1)::timestamp at time zone 'Asia/Jakarta';
  return jsonb_build_object(
    'orang', coalesce((select jsonb_agg(to_jsonb(x) order by x.nama) from (select t.penerima id, max(t.penerima_nama) nama, count(*) jumlah,
        count(*) filter (where t.status = 'SELESAI') selesai,
        count(*) filter (where t.status = 'SELESAI' and t.pertama_dikirim <= t.deadline) tepat,
        count(*) filter (where coalesce(t.pertama_dikirim, now()) > t.deadline) terlambat,
        count(*) filter (where t.status in ('BARU','JALAN','REVISI','PERIKSA')) berjalan,
        coalesce(sum(t.revisi), 0) revisi
      from public.tugas t where t.company_id = a.cid and t.status <> 'BATAL' and t.deadline >= d and t.deadline < s group by t.penerima) x), '[]'),
    'tugas', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nomor', t.nomor, 'judul', t.judul, 'jenis', t.jenis, 'toko', t.toko, 'nama', t.penerima_nama, 'penerima', t.penerima, 'deadline', t.deadline, 'dikirim', t.pertama_dikirim, 'selesai', t.selesai, 'status', t.status, 'revisi', t.revisi, 'target', t.target, 'progres', t.progres) order by t.deadline desc)
      from (select * from public.tugas where company_id = a.cid and deadline >= d and deadline < s order by deadline desc limit 2000) t), '[]'));
end $$;

create function public.tugas_setelan_simpan(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare a record; j int[];
begin
  a := private.tugas_wajib('setelan');
  select array_agg(distinct x::int order by x::int desc) into j from jsonb_array_elements_text(coalesce(p->'ingat_jam', '[24,3]')) x where x::int between 1 and 168;
  insert into public.tugas_pengaturan(company_id, susunan, ingat_jam, periksa_jam) values (a.cid, coalesce(p->>'susunan', 'bulan'), coalesce(j, '{}'), coalesce((p->>'periksa_jam')::int, 24))
  on conflict (company_id) do update set susunan = excluded.susunan, ingat_jam = excluded.ingat_jam, periksa_jam = excluded.periksa_jam, diubah = now();
end $$;

-- ------------------------------------------------------------------ pengingat & tugas rutin (pg_cron tiap 15 menit)
create function private.tugas_ingat() returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.tugas; s record; j int; hari text := to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM-DD'); jam int := extract(hour from now() at time zone 'Asia/Jakarta'); r public.tugas_rutin; tgl date := (now() at time zone 'Asia/Jakarta')::date; n1 int := 0; n2 int := 0; n3 int := 0; n4 int := 0; pm uuid; sisa interval; cocok boolean;
begin
  if not pg_try_advisory_xact_lock(822331) then return '{"sibuk":true}'; end if;
  for t in select * from public.tugas where status in ('BARU','JALAN','REVISI') for update skip locked loop
    select coalesce(p.ingat_jam, '{24,3}') ij into s from (select 1) o left join public.tugas_pengaturan p on p.company_id = t.company_id;
    pm := private.tugas_pemeriksa(t); sisa := t.deadline - now();
    if sisa > interval '0' then
      -- hanya pengingat terdekat yang terlewati, dan hanya bila tugas sudah ada sebelum waktunya
      select min(x) into j from unnest(s.ij) x where sisa <= make_interval(hours => x) and not t.ingat ? ('H' || x) and t.dibuat < t.deadline - make_interval(hours => x);
      if j is not null then
        update public.tugas set ingat = ingat || (select jsonb_object_agg('H' || x, now()) from unnest(s.ij) x where x >= j) where id = t.id;
        perform private.tugas_beritahu(t.company_id, t.penerima, 'DEKAT', 'Deadline ' || case when j >= 24 then 'tinggal ' || round(j / 24.0) || ' hari' else 'tinggal ' || j || ' jam' end || ': ' || t.judul,
          private.tugas_wib(t.deadline) || ' WIB' || case when t.target is not null then '. Baru ' || t.progres || ' dari ' || t.target else '' end, t.id);
        n1 := n1 + 1;
      end if;
    elsif not t.ingat ? 'TELAT' or (t.ingat->>'TELAT' <> hari and jam between 8 and 20) then
      update public.tugas set ingat = ingat || jsonb_build_object('TELAT', hari) where id = t.id;
      perform private.tugas_beritahu(t.company_id, t.penerima, 'TELAT', 'Terlambat: ' || t.judul, 'Deadline-nya ' || private.tugas_wib(t.deadline) || ' WIB. Selesaikan atau kabari atasan.', t.id);
      if pm <> t.penerima then perform private.tugas_beritahu(t.company_id, pm, 'TELAT', t.penerima_nama || ' terlambat: ' || t.judul, 'Deadline-nya ' || private.tugas_wib(t.deadline) || ' WIB' || case when t.target is not null then '. Baru ' || t.progres || ' dari ' || t.target else '' end, t.id); end if;
      n2 := n2 + 1;
    end if;
  end loop;
  for t in select x.* from public.tugas x where x.status = 'PERIKSA' and x.dikirim < now() - make_interval(hours => coalesce((select p.periksa_jam from public.tugas_pengaturan p where p.company_id = x.company_id), 24)) for update skip locked loop
    if not t.ingat ? 'CEK' or (t.ingat->>'CEK' <> hari and jam between 8 and 20) then
      update public.tugas set ingat = ingat || jsonb_build_object('CEK', hari) where id = t.id;
      perform private.tugas_beritahu(t.company_id, private.tugas_pemeriksa(t), 'PERIKSA', 'Belum diperiksa: ' || t.judul, t.penerima_nama || ' mengirim hasilnya ' || private.tugas_wib(t.dikirim) || ' WIB.', t.id);
      n3 := n3 + 1;
    end if;
  end loop;
  if jam >= 6 then
    for r in select * from public.tugas_rutin where aktif and terakhir is distinct from tgl for update skip locked loop
      cocok := r.ulang = 'HARIAN' or (r.ulang = 'MINGGUAN' and extract(isodow from tgl)::int = any(r.hari))
        or (r.ulang = 'BULANAN' and extract(day from tgl)::int = least(r.hari[1], extract(day from (date_trunc('month', tgl) + interval '1 month - 1 day'))::int));
      if cocok then
        begin
          perform private.tugas_buat_dari(r.company_id, r.isi, ((tgl + r.tenggat_hari) + r.tenggat_jam) at time zone 'Asia/Jakarta', r.dibuat_oleh, r.id); n4 := n4 + 1;
        exception when others then
          perform private.tugas_beritahu(r.company_id, r.dibuat_oleh, 'INFO', 'Tugas rutin gagal dibuat: ' || coalesce(r.isi->>'judul', ''), sqlerrm, null);
        end;
      end if;
      update public.tugas_rutin set terakhir = tgl where id = r.id;
    end loop;
  end if;
  delete from public.tugas_notif where waktu < now() - interval '90 days' and dibaca is not null;
  return jsonb_build_object('dekat', n1, 'telat', n2, 'belum_diperiksa', n3, 'rutin', n4);
end $$;

-- ------------------------------------------------------------------ Google Drive (dipakai Edge Function tugas-drive)
create function public.tugas_drive_mulai() returns uuid language plpgsql security definer set search_path to '' as $$
declare a record; s uuid;
begin
  a := private.tugas_wajib('setelan');
  if private.usaha_demo(a.cid) then raise exception 'Akun demo tidak bisa dihubungkan ke Google Drive.'; end if;
  delete from private.tugas_oauth_state where dibuat < now() - interval '1 day';
  insert into private.tugas_oauth_state(company_id, user_id) values (a.cid, a.uid) returning state into s;
  return s;
end $$;
create function public.tugas_drive_putus() returns void language plpgsql security definer set search_path to '' as $$
declare a record;
begin
  a := private.tugas_wajib('setelan');
  delete from private.tugas_drive_token where company_id = a.cid;
  update public.tugas_pengaturan set drive_status = 'putus', drive_galat = null, diubah = now() where company_id = a.cid;
end $$;
-- pengguna: siapkan satu unggahan (cek hak + nama otomatis). Mengembalikan data untuk Edge Function.
create function public.tugas_unggah_siap(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare a record; t public.tugas; f public.tugas_file; g uuid := nullif(p->>'grup_id', '')::uuid; v_peran text := p->>'peran'; asli text := left(coalesce(nullif(trim(p->>'nama_asli'), ''), 'file'), 200); ext text; dasar text; k text; gt public.tugas_file; u int; rv int := 1; s public.tugas_pengaturan; bersih text := '[\\/:*?"<>|[:cntrl:]]+';
begin
  a := private.tugas_wajib();
  select * into s from public.tugas_pengaturan where company_id = a.cid;
  if coalesce(s.drive_status, 'belum') <> 'aktif' then raise exception 'Google Drive belum dihubungkan. Minta Pemilik menghubungkannya di Tugas, Pengaturan.'; end if;
  if coalesce((p->>'ukuran')::bigint, 0) not between 1 and 2147483648 then raise exception 'Ukuran file maksimal 2 GB.'; end if;
  ext := lower(substring(asli from '\.([A-Za-z0-9]{1,8})$'));
  if ext in ('exe','bat','cmd','com','scr','msi','js','vbs','ps1','jar','apk','html','htm','svg') then raise exception 'Jenis file .% tidak diizinkan.', ext; end if;
  if v_peran = 'PANDUAN' then
    if a.atur is not true then raise exception 'Hanya pembuat tugas yang bisa menambah file panduan.' using errcode = '42501'; end if;
    select * into t from public.tugas where grup_id = g and company_id = a.cid order by nomor limit 1;
    if t.id is null then raise exception 'Tugas tidak ditemukan.'; end if;
    if (select count(*) from public.tugas_file x where x.grup_id = g and x.peran = 'PANDUAN' and x.status = 'AKTIF') >= 30 then raise exception 'Maksimal 30 file panduan.'; end if;
    insert into public.tugas_file(company_id, grup_id, tugas_id, peran, nama, nama_asli, mime, ukuran, oleh, oleh_nama)
    values (a.cid, g, null, 'PANDUAN', regexp_replace(asli, bersih, '-', 'g'), asli, left(p->>'mime', 120), (p->>'ukuran')::bigint, a.uid, private.tugas_nama(a.uid)) returning * into f;
  else
    t := private.tugas_kerja((p->>'tugas_id')::uuid);
    if (select count(*) from public.tugas_file where tugas_id = t.id and status in ('AKTIF','ULANG')) >= 500 then raise exception 'Maksimal 500 file per tugas.'; end if;
    k := nullif(trim(p->>'sku'), '');
    if nullif(p->>'ganti', '') is not null then
      select * into gt from public.tugas_file where id = (p->>'ganti')::uuid and tugas_id = t.id and status = 'ULANG';
      if gt.id is null then raise exception 'File yang diganti tidak ditemukan.'; end if;
      k := gt.sku; u := gt.urut; rv := gt.revisi + 1;
    else
      if k is not null and not exists (select 1 from public.kat_sku where company_id = a.cid and kode = k) then raise exception 'SKU % tidak ada di Katalog.', k; end if;
      select coalesce(max(urut), 0) + 1 into u from public.tugas_file where tugas_id = t.id and peran = 'HASIL' and bentuk = 'FILE' and sku is not distinct from k;
    end if;
    dasar := case when k is not null then k else left(t.judul, 70) || '_' || t.penerima_nama || '_' || to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM-DD') end;
    insert into public.tugas_file(company_id, grup_id, tugas_id, peran, nama, nama_asli, mime, ukuran, sku, urut, revisi, ganti, oleh, oleh_nama)
    values (a.cid, t.grup_id, t.id, 'HASIL', trim(regexp_replace(dasar, bersih, '-', 'g')) || '_' || lpad(u::text, greatest(2, length(u::text)), '0') || case when rv > 1 then '_rev' || rv else '' end || coalesce('.' || ext, ''),
      asli, left(p->>'mime', 120), (p->>'ukuran')::bigint, k, u, rv, gt.id, a.uid, private.tugas_nama(a.uid)) returning * into f;
  end if;
  return jsonb_build_object('id', f.id, 'nama', f.nama, 'company_id', a.cid);
end $$;
-- pengguna: file mana saja yang boleh dibuka
create function public.tugas_file_boleh(p_ids uuid[]) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.tugas_wajib();
  return coalesce((select jsonb_agg(f.id) from public.tugas_file f where f.company_id = a.cid and f.id = any(p_ids[1:600]) and f.status in ('AKTIF','ULANG') and f.bentuk = 'FILE'
    and (a.atur or exists (select 1 from public.tugas t where t.grup_id = f.grup_id and (f.tugas_id is null or f.tugas_id = t.id) and (t.penerima = a.uid or t.pemeriksa = a.uid or t.dibuat_oleh = a.uid)))), '[]');
end $$;

-- khusus service_role
create function public.tugas_svc(p_aksi text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path to '' as $$
declare st private.tugas_oauth_state; f public.tugas_file; t public.tugas; s public.tugas_pengaturan; c uuid := nullif(p->>'company_id', '')::uuid; jl text;
begin
  if p_aksi = 'kunci' then return to_jsonb((select kunci from private.tugas_kunci));
  elsif p_aksi = 'state' then
    delete from private.tugas_oauth_state where state = (p->>'state')::uuid and dibuat > now() - interval '15 minutes' returning * into st;
    return case when st.state is null then null else to_jsonb(st) end;
  elsif p_aksi = 'sambung' then
    insert into private.tugas_drive_token(company_id, refresh_token) values (c, p->>'refresh_token') on conflict (company_id) do update set refresh_token = excluded.refresh_token, diubah = now();
    -- akun Google berbeda: folder lama tidak bisa dipakai lagi
    if (select drive_email from public.tugas_pengaturan where company_id = c) is distinct from (p->>'email') then delete from private.tugas_folder where company_id = c; end if;
    insert into public.tugas_pengaturan(company_id, drive_status, drive_email, drive_sejak) values (c, 'aktif', p->>'email', now())
    on conflict (company_id) do update set drive_status = 'aktif', drive_email = excluded.drive_email, drive_sejak = now(), drive_galat = null, diubah = now();
    return 'true';
  elsif p_aksi = 'token' then return to_jsonb((select refresh_token from private.tugas_drive_token where company_id = c));
  elsif p_aksi = 'galat' then
    update public.tugas_pengaturan set drive_galat = left(p->>'galat', 300), drive_status = case when coalesce((p->>'putus')::boolean, false) then 'putus' else drive_status end, diubah = now() where company_id = c;
    if coalesce((p->>'putus')::boolean, false) then
      perform private.tugas_beritahu(c, m.user_id, 'TELAT', 'Google Drive terputus', 'Unggahan file berhenti. Buka Tugas, Pengaturan, lalu hubungkan lagi.', null) from public.memberships m where m.company_id = c and m.role = 'owner' and m.status = 'active'
        and not exists (select 1 from public.tugas_notif n where n.user_id = m.user_id and n.judul = 'Google Drive terputus' and n.waktu > now() - interval '12 hours');
    end if;
    return 'true';
  elsif p_aksi = 'file' then
    select * into f from public.tugas_file where id = (p->>'id')::uuid;
    if f.id is null then return null; end if;
    select * into t from public.tugas where (f.tugas_id is not null and id = f.tugas_id) or (f.tugas_id is null and grup_id = f.grup_id) order by nomor limit 1;
    select * into s from public.tugas_pengaturan where company_id = f.company_id;
    return to_jsonb(f) || jsonb_build_object('judul', t.judul, 'nomor', t.nomor, 'tid', t.id, 'orang', t.penerima_nama, 'banyak', (select count(*) from public.tugas where grup_id = f.grup_id) > 1,
      'toko', coalesce(t.toko, 'Tidak terkait toko'), 'jenis', t.jenis, 'bulan', to_char(t.dibuat at time zone 'Asia/Jakarta', 'YYYY-MM'), 'susunan', coalesce(s.susunan, 'bulan'));
  elsif p_aksi = 'folder' then
    return to_jsonb((select x from private.tugas_folder x where company_id = c and jalur = p->>'jalur'));
  elsif p_aksi = 'folder_simpan' then
    insert into private.tugas_folder(company_id, jalur, drive_id, nama) values (c, p->>'jalur', p->>'drive_id', p->>'nama')
    on conflict (company_id, jalur) do update set nama = tugas_folder.nama returning drive_id into jl;
    if p->>'jalur' = '/' then update public.tugas_pengaturan set drive_root = jl where company_id = c; end if;
    return to_jsonb(jl);
  elsif p_aksi = 'folder_hapus' then
    delete from private.tugas_folder where company_id = c and (jalur = p->>'jalur' or (p->>'jalur' = '/' ) or left(jalur, char_length(p->>'jalur') + 1) = (p->>'jalur') || '/'); return 'true';
  elsif p_aksi = 'file_selesai' then
    update public.tugas_file set status = 'AKTIF', drive_id = p->>'drive_id', folder_id = p->>'folder_id', ukuran = coalesce((p->>'ukuran')::bigint, ukuran), mime = coalesce(p->>'mime', mime) where id = (p->>'id')::uuid and status = 'MENGUNGGAH' returning * into f;
    if f.id is null then return 'false'; end if;
    if f.ganti is not null then update public.tugas_file set status = 'DIGANTI' where id = f.ganti and status = 'ULANG'; end if;
    return 'true';
  end if;
  raise exception 'aksi tidak dikenal';
end $$;

-- ------------------------------------------------------------------ hak menjalankan fungsi
do $$ declare r record; begin
  for r in select p.oid::regprocedure f, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where (n.nspname = 'public' and p.proname like 'tugas\_%') or (n.nspname = 'private' and p.proname like 'tugas\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' and r.proname <> 'tugas_svc' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;
grant execute on function public.tugas_svc(text, jsonb) to service_role;
update public.company_roles set permissions = (select array_agg(distinct x) from unnest(permissions || array['bm.tugas.atur','bm.tugas.periksa','bm.tugas.pengaturan']) x) where id = '04579653-358b-46ee-8163-4474285836d5';
select cron.schedule('tugas-ingat-15-menit', '*/15 * * * *', 'select private.tugas_ingat()');
