-- Tugas: pemeriksa boleh lebih dari satu atau siapa saja (cukup salah satu yang memeriksa), tanda SKU baru, pencarian SKU lebih banyak.
alter table public.tugas add column pemeriksa_ids uuid[] not null default '{}', add column periksa_bebas boolean not null default false;
update public.tugas set pemeriksa_ids = array[pemeriksa] where pemeriksa is not null;

-- ditunjuk memeriksa tugas ini?
create function private.tugas_ditunjuk(t public.tugas, p_uid uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(p_uid = any(t.pemeriksa_ids) or (t.periksa_bebas and private.tugas_boleh_periksa(t.company_id, p_uid)), false) $$;
-- semua yang diberi tahu bila ada hasil: yang ditunjuk, semua pemeriksa (bebas), atau pembuat tugas
create function private.tugas_para_pemeriksa(t public.tugas) returns uuid[] language sql stable security definer set search_path to '' as $$
  select case when t.periksa_bebas then (select coalesce(array_agg(m.user_id), array[t.dibuat_oleh]) from public.memberships m where m.company_id = t.company_id and m.status = 'active' and private.tugas_boleh_periksa(t.company_id, m.user_id))
    when cardinality(t.pemeriksa_ids) > 0 then t.pemeriksa_ids else array[t.dibuat_oleh] end $$;
-- isian "pemeriksa": daftar id, satu id, 'BEBAS', atau kosong (pembuat tugas)
create function private.tugas_baca_pemeriksa(p_company uuid, p jsonb, out ids uuid[], out bebas boolean, out nama text) language plpgsql stable security definer set search_path to '' as $$
declare x uuid;
begin
  ids := '{}'; bebas := false;
  if jsonb_typeof(p) = 'array' then select coalesce(array_agg(distinct e::uuid), '{}') into ids from jsonb_array_elements_text(p) e;
  elsif jsonb_typeof(p) = 'string' and p #>> '{}' = 'BEBAS' then bebas := true; nama := 'Siapa saja yang boleh memeriksa'; return;
  elsif jsonb_typeof(p) = 'string' and p #>> '{}' <> '' then ids := array[(p #>> '{}')::uuid]; end if;
  if cardinality(ids) > 20 then raise exception 'Maksimal 20 pemeriksa.'; end if;
  foreach x in array ids loop
    if not private.tugas_boleh_periksa(p_company, x) then raise exception 'Pemeriksa yang dipilih tidak punya hak memeriksa.'; end if;
  end loop;
  select string_agg(private.tugas_nama(y), ', ' order by private.tugas_nama(y)) into nama from unnest(ids) y;
end $$;


create or replace function private.tugas_lihat(p_id uuid, a_cid uuid, a_uid uuid, a_atur boolean) returns public.tugas language plpgsql stable security definer set search_path to '' as $$
declare t public.tugas;
begin
  select * into t from public.tugas where id = p_id and company_id = a_cid and (a_atur or penerima = a_uid or dibuat_oleh = a_uid or private.tugas_ditunjuk(tugas, a_uid));
  if t.id is null then raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002'; end if;
  return t;
end $$;

create or replace function private.tugas_bisa_nilai(t public.tugas, a_uid uuid, a_atur boolean, a_periksa boolean) returns boolean language sql stable security definer set search_path to '' as $$
  select (coalesce(a_atur, false) or (coalesce(a_periksa, false) and private.tugas_ditunjuk(t, a_uid)))
     and (t.penerima <> a_uid or exists (select 1 from public.memberships m where m.company_id = t.company_id and m.user_id = a_uid and m.role = 'owner' and m.status = 'active')) $$;

create or replace function private.tugas_json(t public.tugas) returns jsonb language sql stable security definer set search_path to '' as $$
  select to_jsonb(t) - 'company_id' - 'ingat' || jsonb_build_object(
    'para', to_jsonb(private.tugas_para_pemeriksa(t)),
    'menunggu', case when t.status in ('BARU','JALAN','REVISI') then (select case when t.per_sku then count(distinct f.sku) else count(*) end from public.tugas_file f where f.tugas_id = t.id and f.nilai = 'KIRIM' and f.status = 'AKTIF') else 0 end,
    'panduan', (select count(*) from public.tugas_file f where f.grup_id = t.grup_id and f.peran = 'PANDUAN' and f.status = 'AKTIF'),
    'file', (select count(*) from public.tugas_file f where f.tugas_id = t.id and f.peran = 'HASIL' and f.status in ('AKTIF','ULANG')),
    'gambar', (select coalesce(jsonb_agg(x.id), '[]') from (select f.id from public.tugas_file f where f.tugas_id = t.id and f.peran = 'HASIL' and f.status = 'AKTIF' and f.bentuk = 'FILE' and f.mime like 'image/%' order by f.urut nulls last, f.dibuat limit 3) x)) $$;

create or replace function public.tugas_daftar() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.tugas_wajib();
  return jsonb_build_object('kini', now(), 'belum_dibaca', (select count(*) from public.tugas_notif where user_id = a.uid and company_id = a.cid and dibaca is null),
    'tugas', coalesce((select jsonb_agg(private.tugas_json(t) order by t.deadline, t.nomor) from public.tugas t
      where t.company_id = a.cid and (a.atur or t.penerima = a.uid or private.tugas_ditunjuk(t, a.uid) or t.dibuat_oleh = a.uid)
        and (t.status in ('BARU','JALAN','PERIKSA','REVISI') or (t.status = 'SELESAI' and t.selesai > now() - interval '21 days'))), '[]'));
end $$;

create or replace function public.tugas_file_boleh(p_ids uuid[]) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record;
begin
  a := private.tugas_wajib();
  return coalesce((select jsonb_agg(f.id) from public.tugas_file f where f.company_id = a.cid and f.id = any(p_ids[1:600]) and f.status in ('AKTIF','ULANG') and f.bentuk = 'FILE'
    and (a.atur or exists (select 1 from public.tugas t where t.grup_id = f.grup_id and (f.tugas_id is null or f.tugas_id = t.id) and (t.penerima = a.uid or private.tugas_ditunjuk(t, a.uid) or t.dibuat_oleh = a.uid)))), '[]');
end $$;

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
    'log', (select coalesce(jsonb_agg(jsonb_build_object('nama', l.nama, 'aksi', l.aksi, 'isi', l.isi, 'waktu', l.waktu) order by l.id desc), '[]') from public.tugas_log l where l.tugas_id = t.id),
    'teman', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nama', x.penerima_nama, 'status', x.status)), '[]') from public.tugas x where a.atur and x.grup_id = t.grup_id and x.id <> t.id));
end $$;

create or replace function public.tugas_cari_sku(p_q text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare a record; q text := upper(trim(coalesce(p_q, ''))); kata text[];
begin
  a := private.tugas_wajib();
  if char_length(q) < 2 then return '[]'; end if;
  kata := regexp_split_to_array(replace(replace(q, '%', ''), '_', '\_'), '\s+');
  return coalesce((select jsonb_agg(jsonb_build_object('kode', x.kode, 'nama', x.nama)) from (select k.kode, k.nama from public.kat_sku k where k.company_id = a.cid and k.aktif and k.jenis <> 'gudang_besar'
     and (select bool_and(upper(k.kode || ' ' || coalesce(k.nama, '')) like '%' || w || '%') from unnest(kata) w)
     order by (upper(k.kode) = q) desc, (upper(k.kode) like kata[1] || '%') desc, k.kode limit 200) x), '[]');
end $$;

create or replace function private.tugas_buat_dari(p_company uuid, p jsonb, p_deadline timestamptz, p_oleh uuid, p_rutin uuid default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare g uuid := gen_random_uuid(); o uuid; t public.tugas; ids jsonb := '[]'; pm record; b text[]; daftar uuid[]; ps boolean := coalesce((p->>'per_sku')::boolean, false); kd text[]; tg int := nullif(p->>'target', '')::int;
begin
  select array_agg(distinct x::uuid) into daftar from jsonb_array_elements_text(coalesce(p->'penerima', '[]')) x;
  if coalesce(cardinality(daftar), 0) = 0 then raise exception 'Pilih minimal satu orang yang mengerjakan.'; end if;
  if cardinality(daftar) > 30 then raise exception 'Maksimal 30 orang per tugas.'; end if;
  if char_length(trim(coalesce(p->>'judul', ''))) < 3 then raise exception 'Nama tugas minimal 3 huruf.'; end if;
  select * into pm from private.tugas_baca_pemeriksa(p_company, p->'pemeriksa');
  select coalesce(array_agg(distinct x), '{}') into b from jsonb_array_elements_text(coalesce(p->'bukti', '[]')) x;
  if ps then
    if not 'FILE' = any(b) then b := b || 'FILE'::text; end if;
    select array_agg(x) into kd from jsonb_array_elements_text(coalesce(p->'sku', '[]')) x;
  end if;
  foreach o in array daftar loop
    if not exists (select 1 from public.memberships where company_id = p_company and user_id = o and status = 'active') then raise exception 'Ada penerima yang akunnya tidak aktif.'; end if;
    insert into public.tugas(company_id, grup_id, rutin_id, judul, jenis, toko, instruksi, penerima, penerima_nama, pemeriksa, pemeriksa_nama, deadline, prioritas, target, bukti, dibuat_oleh, dibuat_nama, per_sku, foto_min, target_awal, pemeriksa_ids, periksa_bebas)
    values (p_company, g, p_rutin, left(trim(p->>'judul'), 160), coalesce(p->>'jenis', 'LAINNYA'), nullif(left(trim(p->>'toko'), 80), ''), nullif(left(trim(p->>'instruksi'), 4000), ''), o, private.tugas_nama(o),
      pm.ids[1], pm.nama, p_deadline, coalesce(p->>'prioritas', 'BIASA'), tg, b, p_oleh, private.tugas_nama(p_oleh), ps, case when ps then coalesce(nullif(p->>'foto_min', '')::int, 1) else 1 end, case when ps then tg end, pm.ids, pm.bebas)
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
declare a record; t public.tugas; n public.tugas; d timestamptz; beda text[] := '{}'; o uuid; pm record;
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
  if p ? 'pemeriksa' then select * into pm from private.tugas_baca_pemeriksa(a.cid, p->'pemeriksa'); else select t.pemeriksa_ids ids, t.periksa_bebas bebas, t.pemeriksa_nama nama into pm; end if;
  update public.tugas set judul = coalesce(nullif(left(trim(p->>'judul'), 160), ''), judul), instruksi = case when p ? 'instruksi' then nullif(left(trim(p->>'instruksi'), 4000), '') else instruksi end,
    deadline = d, prioritas = coalesce(p->>'prioritas', prioritas), target = case when p ? 'target' then nullif(p->>'target', '')::int else target end,
    penerima = o, penerima_nama = private.tugas_nama(o), pemeriksa = pm.ids[1], pemeriksa_nama = pm.nama, pemeriksa_ids = pm.ids, periksa_bebas = pm.bebas,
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
  if coalesce(n.pemeriksa_nama, n.dibuat_nama) is distinct from coalesce(t.pemeriksa_nama, t.dibuat_nama) then beda := beda || ('pemeriksa menjadi ' || coalesce(n.pemeriksa_nama, 'pembuat tugas')); end if;
  if cardinality(beda) = 0 then return; end if;
  perform private.tugas_catat(n, a.uid, 'Mengubah tugas', array_to_string(beda, ', '));
  if n.penerima <> a.uid then
    perform private.tugas_beritahu(a.cid, n.penerima, 'INFO', case when n.penerima <> t.penerima then 'Tugas baru: ' else 'Tugas diubah: ' end || n.judul, 'Perubahan: ' || array_to_string(beda, ', '), n.id);
  end if;
end $$;

create or replace function public.tugas_kirim(p_id uuid, p_catatan text) returns void language plpgsql security definer set search_path to '' as $$
declare t public.tugas; ds text; nf int; nt int; c text := nullif(left(trim(coalesce(p_catatan, '')), 2000), '');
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
  update public.tugas_file set nilai = 'KIRIM' where tugas_id = t.id and peran = 'HASIL' and status = 'AKTIF' and nilai is null;
  update public.tugas set status = 'PERIKSA', cek_sejak = null, catatan = c, dikirim = now(), pertama_dikirim = coalesce(pertama_dikirim, now()), ingat = ingat - 'CEK', diubah = now() where id = t.id returning * into t;
  perform private.tugas_catat(t, auth.uid(), 'Mengirim hasil', c);
  perform private.tugas_beritahu(t.company_id, x, 'PERIKSA', 'Harus Anda periksa: ' || t.judul, t.penerima_nama || ' sudah mengirim hasilnya.', t.id) from unnest(private.tugas_para_pemeriksa(t)) x where x <> t.penerima;
end $$;

create or replace function public.tugas_kirim_sebagian(p_id uuid) returns int language plpgsql security definer set search_path to '' as $$
declare t public.tugas; n int; s text;
begin
  t := private.tugas_kerja(p_id);
  if t.per_sku then
    with siap as (select k.kode from public.tugas_sku k join public.tugas_file f on f.tugas_id = k.tugas_id and f.sku = k.kode and f.peran = 'HASIL' and f.status in ('AKTIF','ULANG') where k.tugas_id = t.id
        group by k.kode having count(*) filter (where f.status = 'AKTIF') >= t.foto_min and not bool_or(f.status = 'ULANG') and bool_or(f.nilai is null)),
      u as (update public.tugas_file f set nilai = 'KIRIM' from siap where f.tugas_id = t.id and f.sku = siap.kode and f.peran = 'HASIL' and f.status = 'AKTIF' and f.nilai is null returning f.sku)
    select count(distinct sku) into n from u;
    if n = 0 then raise exception 'Belum ada SKU baru yang fotonya lengkap.'; end if;
  else
    with u as (update public.tugas_file set nilai = 'KIRIM' where tugas_id = t.id and peran = 'HASIL' and status = 'AKTIF' and nilai is null returning 1) select count(*) into n from u;
    if n = 0 then raise exception 'Belum ada hasil baru untuk dikirim.'; end if;
  end if;
  s := n || case when t.per_sku then ' SKU' else ' file' end;
  update public.tugas set cek_sejak = coalesce(cek_sejak, now()), ingat = ingat - 'CEK', diubah = now(),
    status = case when status = 'REVISI' and not exists (select 1 from public.tugas_file where tugas_id = t.id and status = 'ULANG') then 'JALAN' else status end,
    catatan_revisi = case when exists (select 1 from public.tugas_file where tugas_id = t.id and status = 'ULANG') then catatan_revisi end where id = t.id returning * into t;
  perform private.tugas_catat(t, auth.uid(), 'Mengirim sebagian', s);
  perform private.tugas_beritahu(t.company_id, x, 'PERIKSA', s || ' siap diperiksa: ' || t.judul, t.penerima_nama || ' mengirim yang sudah jadi. Sisanya masih dikerjakan.', t.id) from unnest(private.tugas_para_pemeriksa(t)) x where x <> t.penerima;
  return n;
end $$;

create or replace function private.tugas_ingat() returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.tugas; s record; j int; hari text := to_char(now() at time zone 'Asia/Jakarta', 'YYYY-MM-DD'); jam int := extract(hour from now() at time zone 'Asia/Jakarta'); r public.tugas_rutin; tgl date := (now() at time zone 'Asia/Jakarta')::date; n1 int := 0; n2 int := 0; n3 int := 0; n4 int := 0; sisa interval; cocok boolean;
begin
  if not pg_try_advisory_xact_lock(822331) then return '{"sibuk":true}'; end if;
  for t in select * from public.tugas where status in ('BARU','JALAN','REVISI') for update skip locked loop
    select coalesce(p.ingat_jam, '{24,3}') ij into s from (select 1) o left join public.tugas_pengaturan p on p.company_id = t.company_id;
    sisa := t.deadline - now();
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
      perform private.tugas_beritahu(t.company_id, x, 'TELAT', t.penerima_nama || ' terlambat: ' || t.judul, 'Deadline-nya ' || private.tugas_wib(t.deadline) || ' WIB' || case when t.target is not null then '. Baru ' || t.progres || ' dari ' || t.target else '' end, t.id) from unnest(private.tugas_para_pemeriksa(t)) x where x <> t.penerima;
      n2 := n2 + 1;
    end if;
  end loop;
  for t in select x.* from public.tugas x where case when x.status = 'PERIKSA' then x.dikirim when x.status in ('BARU','JALAN','REVISI') then x.cek_sejak end < now() - make_interval(hours => coalesce((select p.periksa_jam from public.tugas_pengaturan p where p.company_id = x.company_id), 24)) for update skip locked loop
    if not t.ingat ? 'CEK' or (t.ingat->>'CEK' <> hari and jam between 8 and 20) then
      update public.tugas set ingat = ingat || jsonb_build_object('CEK', hari) where id = t.id;
      perform private.tugas_beritahu(t.company_id, x, 'PERIKSA', 'Belum diperiksa: ' || t.judul, t.penerima_nama || ' mengirim hasilnya ' || private.tugas_wib(case when t.status = 'PERIKSA' then t.dikirim else t.cek_sejak end) || ' WIB.', t.id) from unnest(private.tugas_para_pemeriksa(t)) x where x <> t.penerima;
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

do $$ declare r record; begin
  for r in select p.oid::regprocedure f, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where (n.nspname = 'public' and p.proname like 'tugas\_%') or (n.nspname = 'private' and p.proname like 'tugas\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' and r.proname <> 'tugas_svc' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;
grant execute on function public.tugas_svc(text, jsonb) to service_role;
