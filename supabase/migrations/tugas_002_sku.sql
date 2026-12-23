-- Tugas: SKU per baris (hitungan otomatis dari foto yang diunggah, nama file mengikuti SKU).
alter table public.tugas add column per_sku boolean not null default false, add column foto_min int not null default 1 check (foto_min between 1 and 20), add column target_awal int check (target_awal between 1 and 100000);
create table public.tugas_sku (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  tugas_id uuid not null references public.tugas(id) on delete cascade,
  kode text not null check (char_length(kode) between 1 and 80), nama text, urut int not null,
  dari_atasan boolean not null default false, oleh uuid not null, dibuat timestamptz not null default now(),
  unique (tugas_id, kode)
);
alter table public.tugas_sku enable row level security;
revoke all on public.tugas_sku from anon, authenticated;
create index tugas_sku_company on public.tugas_sku(company_id);

-- progres = SKU yang fotonya sudah cukup; target = yang terbesar antara target atasan dan jumlah baris
create function private.tugas_hitung(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
declare t public.tugas; n int; s int;
begin
  select * into t from public.tugas where id = p_id for update;
  if t.id is null or not t.per_sku then return; end if;
  select count(*), count(*) filter (where (select count(*) from public.tugas_file f where f.tugas_id = t.id and f.sku = k.kode and f.peran = 'HASIL' and f.bentuk = 'FILE' and f.status = 'AKTIF') >= t.foto_min) into n, s from public.tugas_sku k where k.tugas_id = t.id;
  update public.tugas set progres = s, target = nullif(greatest(coalesce(t.target_awal, 0), n), 0), diubah = now() where id = t.id and (progres <> s or target is distinct from nullif(greatest(coalesce(t.target_awal, 0), n), 0));
end $$;
create function private.tugas_hitung_picu() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'DELETE' then perform private.tugas_hitung(old.tugas_id); else perform private.tugas_hitung(new.tugas_id); end if;
  return null;
end $$;
create trigger tugas_file_hitung after insert or update of status, sku on public.tugas_file for each row when (new.tugas_id is not null and new.sku is not null) execute function private.tugas_hitung_picu();
create trigger tugas_sku_hitung after insert or delete on public.tugas_sku for each row execute function private.tugas_hitung_picu();

-- rapikan kode: pakai penulisan Katalog bila ada, selain itu huruf besar
create function private.tugas_sku_rapi(p_company uuid, p_kode text) returns table(kode text, nama text) language sql stable security definer set search_path to '' as $$
  with x as (select upper(left(regexp_replace(trim(coalesce(p_kode, '')), '\s+', ' ', 'g'), 80)) k)
  select coalesce(s.kode, x.k), s.nama from x left join lateral (select c.kode, c.nama from public.kat_sku c where c.company_id = p_company and upper(c.kode) = x.k order by (c.kode = trim(p_kode)) desc, c.aktif desc limit 1) s on true where x.k <> '' $$;
create function private.tugas_sku_isi(p_id uuid, p_kode text[], p_atasan boolean, p_oleh uuid) returns int language plpgsql security definer set search_path to '' as $$
declare t public.tugas; n int; u int;
begin
  select * into t from public.tugas where id = p_id for update;
  select coalesce(max(urut), 0) into u from public.tugas_sku where tugas_id = t.id;
  insert into public.tugas_sku(company_id, tugas_id, kode, nama, urut, dari_atasan, oleh)
  select t.company_id, t.id, r.kode, r.nama, u + min(x.i)::int, p_atasan, p_oleh from unnest(p_kode) with ordinality x(k, i) cross join lateral private.tugas_sku_rapi(t.company_id, x.k) r group by r.kode, r.nama
  on conflict (tugas_id, kode) do nothing;
  get diagnostics n = row_count;
  if (select count(*) from public.tugas_sku where tugas_id = t.id) > 500 then raise exception 'Maksimal 500 SKU per tugas.'; end if;
  return n;
end $$;

-- siapa yang boleh mengubah daftar SKU: pelaksana selama mengerjakan, atau atasan selama belum ditutup/diperiksa
create function private.tugas_sku_tulis(p_id uuid, out t public.tugas, out atur boolean, out uid uuid) language plpgsql security definer set search_path to '' as $$
declare a record;
begin
  a := private.tugas_wajib(); atur := a.atur is true; uid := a.uid;
  select * into t from public.tugas x where x.id = p_id and x.company_id = a.cid for update;
  if t.id is null or (t.penerima <> a.uid and not atur) then raise exception 'Tugas tidak ditemukan.' using errcode = '42501'; end if;
  if not t.per_sku then raise exception 'Tugas ini tidak dihitung per SKU.'; end if;
  if t.penerima = a.uid then t := private.tugas_kerja(p_id);
  elsif t.status = 'PERIKSA' then raise exception 'Hasil sedang diperiksa. Nilai dulu hasilnya.';
  elsif t.status in ('SELESAI','BATAL') then raise exception 'Tugas ini sudah ditutup.'; end if;
end $$;
create function public.tugas_sku_tambah(p_id uuid, p_kode text[]) returns int language plpgsql security definer set search_path to '' as $$
declare w record; n int; t public.tugas;
begin
  select * into w from private.tugas_sku_tulis(p_id); t := w.t;
  if coalesce(cardinality(p_kode), 0) = 0 then return 0; end if;
  n := private.tugas_sku_isi(p_id, p_kode, w.atur, w.uid);
  if n > 0 then
    perform private.tugas_catat(t, w.uid, 'Menambah SKU', n || ' SKU');
    if t.penerima <> w.uid then perform private.tugas_beritahu(t.company_id, t.penerima, 'INFO', 'SKU ditambah: ' || t.judul, n || ' SKU baru di tugas Anda.', t.id); end if;
  end if;
  return n;
end $$;
create function public.tugas_sku_hapus(p_sku uuid) returns void language plpgsql security definer set search_path to '' as $$
declare w record; k public.tugas_sku; t public.tugas;
begin
  select * into k from public.tugas_sku where id = p_sku;
  if k.id is null then raise exception 'SKU tidak ditemukan.' using errcode = '42501'; end if;
  select * into w from private.tugas_sku_tulis(k.tugas_id); t := w.t;
  if k.dari_atasan and not w.atur then raise exception 'SKU ini dari atasan, jadi tidak bisa dihapus.'; end if;
  if exists (select 1 from public.tugas_file f where f.tugas_id = t.id and f.sku = k.kode and f.status in ('AKTIF','ULANG')) then raise exception 'Hapus dulu foto di SKU %.', k.kode; end if;
  delete from public.tugas_sku where id = k.id;
  perform private.tugas_catat(t, w.uid, 'Menghapus SKU', k.kode);
end $$;
-- ganti kode: nama semua filenya ikut berubah. Mengembalikan id file supaya nama di Google Drive ikut disesuaikan.
create function public.tugas_sku_ubah(p_sku uuid, p_kode text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare w record; k public.tugas_sku; t public.tugas; r record; ids jsonb; dasar text;
begin
  select * into k from public.tugas_sku where id = p_sku;
  if k.id is null then raise exception 'SKU tidak ditemukan.' using errcode = '42501'; end if;
  select * into w from private.tugas_sku_tulis(k.tugas_id); t := w.t;
  if k.dari_atasan and not w.atur then raise exception 'SKU ini dari atasan, jadi tidak bisa diganti.'; end if;
  select * into r from private.tugas_sku_rapi(t.company_id, p_kode);
  if r.kode is null then raise exception 'Isi kode SKU-nya.'; end if;
  -- kode sama: kembalikan filenya saja, supaya nama di Drive bisa dicoba lagi
  if r.kode = k.kode then return coalesce((select jsonb_agg(id) from public.tugas_file where tugas_id = t.id and sku = k.kode and bentuk = 'FILE' and status in ('AKTIF','ULANG')), '[]'); end if;
  if exists (select 1 from public.tugas_sku where tugas_id = t.id and kode = r.kode) then raise exception 'SKU % sudah ada di daftar.', r.kode; end if;
  if exists (select 1 from public.tugas_file where tugas_id = t.id and sku = k.kode and status = 'MENGUNGGAH' and dibuat > now() - interval '3 minutes') then raise exception 'Tunggu sampai fotonya selesai diunggah.'; end if;
  update public.tugas_sku set kode = r.kode, nama = r.nama where id = k.id;
  dasar := trim(regexp_replace(r.kode, '[\\/:*?"<>|[:cntrl:]]+', '-', 'g'));
  with u as (update public.tugas_file set sku = r.kode, nama = dasar || coalesce(substring(nama from '_[0-9]{2,}(?:_rev[0-9]+)?(?:[.][A-Za-z0-9]{1,8})?$'), '') where tugas_id = t.id and sku = k.kode returning id, status)
  select coalesce(jsonb_agg(id) filter (where status in ('AKTIF','ULANG')), '[]') into ids from u;
  perform private.tugas_catat(t, w.uid, 'Mengganti SKU', k.kode || ' menjadi ' || r.kode);
  return ids;
end $$;
create function public.tugas_cek_sku(p_kode text[]) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.tugas_wajib();
  return coalesce((select jsonb_agg(jsonb_build_object('kode', r.kode, 'nama', r.nama, 'katalog', exists (select 1 from public.kat_sku c where c.company_id = a.cid and c.kode = r.kode)) order by x.i)
    from unnest(p_kode[1:500]) with ordinality x(k, i) cross join lateral private.tugas_sku_rapi(a.cid, x.k) r), '[]');
end $$;

create or replace function private.tugas_buat_dari(p_company uuid, p jsonb, p_deadline timestamptz, p_oleh uuid, p_rutin uuid default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare g uuid := gen_random_uuid(); o uuid; t public.tugas; ids jsonb := '[]'; pm uuid := nullif(p->>'pemeriksa', '')::uuid; b text[]; daftar uuid[]; ps boolean := coalesce((p->>'per_sku')::boolean, false); kd text[]; tg int := nullif(p->>'target', '')::int;
begin
  select array_agg(distinct x::uuid) into daftar from jsonb_array_elements_text(coalesce(p->'penerima', '[]')) x;
  if coalesce(cardinality(daftar), 0) = 0 then raise exception 'Pilih minimal satu orang yang mengerjakan.'; end if;
  if cardinality(daftar) > 30 then raise exception 'Maksimal 30 orang per tugas.'; end if;
  if char_length(trim(coalesce(p->>'judul', ''))) < 3 then raise exception 'Nama tugas minimal 3 huruf.'; end if;
  if pm is not null and not private.tugas_boleh_periksa(p_company, pm) then raise exception 'Pemeriksa yang dipilih tidak punya hak memeriksa.'; end if;
  select coalesce(array_agg(distinct x), '{}') into b from jsonb_array_elements_text(coalesce(p->'bukti', '[]')) x;
  if ps then
    if not 'FILE' = any(b) then b := b || 'FILE'::text; end if;
    select array_agg(x) into kd from jsonb_array_elements_text(coalesce(p->'sku', '[]')) x;
  end if;
  foreach o in array daftar loop
    if not exists (select 1 from public.memberships where company_id = p_company and user_id = o and status = 'active') then raise exception 'Ada penerima yang akunnya tidak aktif.'; end if;
    insert into public.tugas(company_id, grup_id, rutin_id, judul, jenis, toko, instruksi, penerima, penerima_nama, pemeriksa, pemeriksa_nama, deadline, prioritas, target, bukti, dibuat_oleh, dibuat_nama, per_sku, foto_min, target_awal)
    values (p_company, g, p_rutin, left(trim(p->>'judul'), 160), coalesce(p->>'jenis', 'LAINNYA'), nullif(left(trim(p->>'toko'), 80), ''), nullif(left(trim(p->>'instruksi'), 4000), ''), o, private.tugas_nama(o),
      pm, case when pm is not null then private.tugas_nama(pm) end, p_deadline, coalesce(p->>'prioritas', 'BIASA'), tg, b, p_oleh, private.tugas_nama(p_oleh), ps, case when ps then coalesce(nullif(p->>'foto_min', '')::int, 1) else 1 end, case when ps then tg end)
    returning * into t;
    if ps and coalesce(cardinality(kd), 0) > 0 then perform private.tugas_sku_isi(t.id, kd, true, p_oleh); end if;
    perform private.tugas_catat(t, case when p_rutin is null then p_oleh end, case when p_rutin is null then 'Membuat tugas' else 'Tugas rutin dibuat otomatis' end, null);
    if o <> p_oleh or p_rutin is not null then
      perform private.tugas_beritahu(p_company, o, 'INFO', 'Tugas baru: ' || t.judul, 'Deadline ' || private.tugas_wib(t.deadline) || ' WIB', t.id);
    end if;
    ids := ids || to_jsonb(t.id);
  end loop;
  return jsonb_build_object('grup', g, 'ids', ids);
end $$;

create or replace function public.tugas_ubah(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path to '' as $$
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
  if p ? 'per_sku' and (p->>'per_sku')::boolean is distinct from t.per_sku then
    if exists (select 1 from public.tugas_file where tugas_id = t.id and peran = 'HASIL' and status in ('AKTIF','ULANG')) then raise exception 'Cara menghitung tidak bisa diganti karena sudah ada hasil yang diunggah.'; end if;
    update public.tugas set per_sku = (p->>'per_sku')::boolean, progres = 0, bukti = case when (p->>'per_sku')::boolean and not 'FILE' = any(bukti) then bukti || 'FILE'::text else bukti end where id = t.id returning * into n;
  end if;
  if n.per_sku then
    update public.tugas set target_awal = case when p ? 'target' then nullif(p->>'target', '')::int else target_awal end, foto_min = coalesce(nullif(p->>'foto_min', '')::int, foto_min) where id = t.id;
    perform private.tugas_hitung(t.id);
    select * into n from public.tugas where id = t.id;
  end if;
  if n.per_sku is distinct from t.per_sku then beda := beda || case when n.per_sku then 'dihitung per SKU'::text else 'dihitung per jumlah'::text end; end if;
  if n.foto_min <> t.foto_min then beda := beda || ('minimal ' || n.foto_min || ' foto per SKU'); end if;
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

create or replace function public.tugas_progres(p_id uuid, p_n int, p_catatan text) returns void language plpgsql security definer set search_path to '' as $$
declare t public.tugas; n int;
begin
  t := private.tugas_kerja(p_id);
  n := case when t.per_sku then t.progres else least(greatest(coalesce(p_n, t.progres), 0), coalesce(t.target, 0)) end;
  update public.tugas set progres = n, catatan = nullif(left(trim(coalesce(p_catatan, catatan, '')), 2000), ''), diubah = now() where id = t.id;
  if n <> t.progres then perform private.tugas_catat(t, auth.uid(), 'Memperbarui progres', n || ' dari ' || t.target); end if;
end $$;

create or replace function public.tugas_kirim(p_id uuid, p_catatan text) returns void language plpgsql security definer set search_path to '' as $$
declare t public.tugas; ds text; nf int; nt int; c text := nullif(left(trim(coalesce(p_catatan, '')), 2000), ''); siapa uuid;
begin
  t := private.tugas_kerja(p_id);
  select coalesce((select drive_status from public.tugas_pengaturan where company_id = t.company_id), 'belum') into ds;
  if t.per_sku then
    perform private.tugas_hitung(t.id); select * into t from public.tugas where id = t.id;
    if exists (select 1 from public.tugas_file where tugas_id = t.id and status = 'ULANG') then
      raise exception 'Masih ada % file yang harus diulang.', (select count(*) from public.tugas_file where tugas_id = t.id and status = 'ULANG'); end if;
    select count(*) into nf from public.tugas_sku where tugas_id = t.id;
    if nf = 0 then raise exception 'Tambahkan SKU dan fotonya dulu.'; end if;
    if t.progres < nf then raise exception '% SKU belum lengkap fotonya (minimal % per SKU).', nf - t.progres, t.foto_min; end if;
    if t.progres < t.target then raise exception 'Baru % dari % SKU. Tambahkan SKU berikutnya, atau minta pembuat tugas mengubah targetnya.', t.progres, t.target; end if;
  end if;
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

create or replace function public.tugas_detail(p_id uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record; t public.tugas;
begin
  a := private.tugas_wajib();
  t := private.tugas_lihat(p_id, a.cid, a.uid, a.atur);
  return private.tugas_json(t) || jsonb_build_object('bisa_nilai', private.tugas_bisa_nilai(t, a.uid, a.atur, a.periksa), 'milik_saya', t.penerima = a.uid, 'atur', a.atur or t.dibuat_oleh = a.uid,
    'berkas', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'peran', f.peran, 'bentuk', f.bentuk, 'status', f.status, 'nama', f.nama, 'nama_asli', f.nama_asli, 'mime', f.mime, 'ukuran', f.ukuran, 'tautan', f.tautan, 'sku', f.sku, 'urut', f.urut, 'revisi', f.revisi, 'oleh', f.oleh_nama, 'dibuat', f.dibuat) order by f.peran desc, f.sku nulls last, f.urut nulls last, f.dibuat), '[]')
       from public.tugas_file f where f.grup_id = t.grup_id and (f.tugas_id = t.id or f.peran = 'PANDUAN') and f.status in ('AKTIF','ULANG')),
    'sku', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'kode', k.kode, 'nama', k.nama, 'dari_atasan', k.dari_atasan) order by k.urut, k.dibuat), '[]') from public.tugas_sku k where k.tugas_id = t.id),
    'log', (select coalesce(jsonb_agg(jsonb_build_object('nama', l.nama, 'aksi', l.aksi, 'isi', l.isi, 'waktu', l.waktu) order by l.id desc), '[]') from public.tugas_log l where l.tugas_id = t.id),
    'teman', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nama', x.penerima_nama, 'status', x.status)), '[]') from public.tugas x where a.atur and x.grup_id = t.grup_id and x.id <> t.id));
end $$;

create or replace function public.tugas_unggah_siap(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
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
    if (select count(*) from public.tugas_file where tugas_id = t.id and status in ('AKTIF','ULANG')) >= 2500 then raise exception 'Maksimal 2.500 file per tugas.'; end if;
    k := nullif(trim(p->>'sku'), '');
    if nullif(p->>'ganti', '') is not null then
      select * into gt from public.tugas_file where id = (p->>'ganti')::uuid and tugas_id = t.id and status = 'ULANG';
      if gt.id is null then raise exception 'File yang diganti tidak ditemukan.'; end if;
      k := gt.sku; u := gt.urut; rv := gt.revisi + 1;
    else
      if k is not null and t.per_sku then
        if not exists (select 1 from public.tugas_sku where tugas_id = t.id and kode = k) then raise exception 'SKU % belum ada di daftar tugas ini. Muat ulang halaman.', k; end if;
      elsif k is not null and not exists (select 1 from public.kat_sku where company_id = a.cid and kode = k) then raise exception 'SKU % tidak ada di Katalog.', k; end if;
      select coalesce(max(urut), 0) + 1 into u from public.tugas_file where tugas_id = t.id and peran = 'HASIL' and bentuk = 'FILE' and sku is not distinct from k;
    end if;
    dasar := case when k is not null then k else left(t.judul, 70) || '_' || t.penerima_nama || '_' || to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM-DD') end;
    insert into public.tugas_file(company_id, grup_id, tugas_id, peran, nama, nama_asli, mime, ukuran, sku, urut, revisi, ganti, oleh, oleh_nama)
    values (a.cid, t.grup_id, t.id, 'HASIL', trim(regexp_replace(dasar, bersih, '-', 'g')) || '_' || lpad(u::text, greatest(2, length(u::text)), '0') || case when rv > 1 then '_rev' || rv else '' end || coalesce('.' || ext, ''),
      asli, left(p->>'mime', 120), (p->>'ukuran')::bigint, k, u, rv, gt.id, a.uid, private.tugas_nama(a.uid)) returning * into f;
  end if;
  return jsonb_build_object('id', f.id, 'nama', f.nama, 'company_id', a.cid);
end $$;

do $$ declare r record; begin
  for r in select p.oid::regprocedure f, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where (n.nspname = 'public' and p.proname like 'tugas\_%') or (n.nspname = 'private' and p.proname like 'tugas\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' and r.proname <> 'tugas_svc' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;
grant execute on function public.tugas_svc(text, jsonb) to service_role;
